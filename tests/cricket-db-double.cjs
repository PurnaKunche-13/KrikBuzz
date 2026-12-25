// Deterministic relational double for controller-level tests when PostgreSQL is unavailable.
// The same HTTP suite can use a real, independently configured disposable PostgreSQL DB.
const { randomUUID } = require('node:crypto');
const names = [
  'cricketTournament',
  'cricketSeason',
  'cricketTeam',
  'cricketPlayer',
  'cricketSeasonTeam',
  'cricketSquadMember',
  'dreamEvent',
  'dreamEventTeam',
  'dreamEntry',
  'user',
  'audit',
  'ledger',
  'practicePrediction',
  'dreamRoster',
  'communityItem',
];
function databaseDouble() {
  let state = Object.fromEntries(names.map((name) => [name, []]));
  const relations = {
    cricketTournament: { seasons: ['cricketSeason', 'tournamentId', 'id', true] },
    cricketSeason: {
      tournament: ['cricketTournament', 'id', 'tournamentId'],
      teams: ['cricketSeasonTeam', 'seasonId', 'id', true],
      events: ['dreamEvent', 'seasonId', 'id', true],
    },
    cricketTeam: { seasons: ['cricketSeasonTeam', 'teamId', 'id', true] },
    cricketPlayer: { memberships: ['cricketSquadMember', 'playerId', 'id', true] },
    cricketSeasonTeam: {
      season: ['cricketSeason', 'id', 'seasonId'],
      team: ['cricketTeam', 'id', 'teamId'],
      squad: ['cricketSquadMember', 'participationId', 'id', true],
      events: ['dreamEventTeam', 'participationId', 'id', true],
    },
    cricketSquadMember: {
      participation: ['cricketSeasonTeam', 'id', 'participationId'],
      player: ['cricketPlayer', 'id', 'playerId'],
    },
    dreamEvent: {
      season: ['cricketSeason', 'id', 'seasonId'],
      teams: ['dreamEventTeam', 'eventId', 'id', true],
      entries: ['dreamEntry', 'eventId', 'id', true],
    },
    dreamEventTeam: {
      event: ['dreamEvent', 'id', 'eventId'],
      participation: ['cricketSeasonTeam', 'id', 'participationId'],
    },
    dreamEntry: {
      event: ['dreamEvent', 'id', 'eventId'],
      user: ['user', 'id', 'userId'],
    },
  };
  function related(model, row, key) {
    const relation = relations[model]?.[key];
    if (!relation) return undefined;
    const [type, foreign, local, many] = relation;
    const matches = state[type].filter((item) => item[foreign] === row[local]);
    return { type, value: many ? matches : (matches[0] ?? null), many };
  }
  function scalar(value, condition) {
    if (condition === null || typeof condition !== 'object' || condition instanceof Date)
      return value instanceof Date && condition instanceof Date
        ? +value === +condition
        : value === condition;
    if ('in' in condition && !condition.in.includes(value)) return false;
    if ('not' in condition && scalar(value, condition.not)) return false;
    if ('gt' in condition && !(value > condition.gt)) return false;
    if ('gte' in condition && !(value >= condition.gte)) return false;
    if ('lt' in condition && !(value < condition.lt)) return false;
    if ('lte' in condition && !(value <= condition.lte)) return false;
    if (
      'contains' in condition &&
      !String(value ?? '')
        .toLowerCase()
        .includes(condition.contains.toLowerCase())
    )
      return false;
    if (
      'equals' in condition &&
      (condition.mode === 'insensitive'
        ? String(value).toLowerCase() !== String(condition.equals).toLowerCase()
        : value !== condition.equals)
    )
      return false;
    return true;
  }
  function matches(model, row, where = {}) {
    if (!row) return false;
    return Object.entries(where).every(([key, condition]) => {
      if (condition === undefined) return true;
      if (key === 'OR') return condition.some((part) => matches(model, row, part));
      if (key === 'AND') return condition.every((part) => matches(model, row, part));
      const relation = related(model, row, key);
      if (relation) {
        if (!relation.many) return matches(relation.type, relation.value, condition);
        if (
          condition.some &&
          !relation.value.some((item) => matches(relation.type, item, condition.some))
        )
          return false;
        if (
          condition.every &&
          !relation.value.every((item) => matches(relation.type, item, condition.every))
        )
          return false;
        return true;
      }
      if (
        !(key in row) &&
        key.includes('_') &&
        condition &&
        typeof condition === 'object'
      )
        return matches(model, row, condition);
      return scalar(row[key], condition);
    });
  }
  function shaping(model, row, args = {}) {
    if (!row) return null;
    const output = args.select ? {} : structuredClone(row);
    for (const [key, spec] of Object.entries(args.select || args.include || {})) {
      if (!spec) continue;
      if (key === '_count') {
        output._count = Object.fromEntries(
          Object.entries(spec.select).map(([field, config]) => {
            const rel = related(model, row, field);
            return [
              field,
              rel.value.filter((item) => matches(rel.type, item, config?.where)).length,
            ];
          }),
        );
        continue;
      }
      const rel = related(model, row, key);
      output[key] = rel
        ? rel.many
          ? rel.value.map((item) => shaping(rel.type, item, spec))
          : shaping(rel.type, rel.value, spec)
        : structuredClone(row[key]);
    }
    return output;
  }
  function sortValue(model, row, key, spec) {
    const rel = related(model, row, key);
    if (!rel) return [row[key], spec];
    const [nestedKey, nestedSpec] = Object.entries(spec)[0];
    return sortValue(rel.type, rel.value, nestedKey, nestedSpec);
  }
  function found(model, args = {}) {
    const rows = state[model].filter((row) => matches(model, row, args.where));
    const order = args.orderBy
      ? Array.isArray(args.orderBy)
        ? args.orderBy
        : [args.orderBy]
      : [];
    if (order.length)
      rows.sort((a, b) => {
        for (const condition of order) {
          const [key, spec] = Object.entries(condition)[0];
          const [x, direction] = sortValue(model, a, key, spec);
          const [y] = sortValue(model, b, key, spec);
          if (x !== y) return (x > y ? 1 : -1) * (direction === 'asc' ? 1 : -1);
        }
        return 0;
      });
    return rows.slice(
      args.skip || 0,
      args.take === undefined ? undefined : (args.skip || 0) + args.take,
    );
  }
  const defaults = {
    cricketTournament: {
      archivedAt: null,
      active: true,
      logoUrl: '',
      startDate: null,
      endDate: null,
    },
    cricketTeam: { archivedAt: null, logoUrl: '' },
    cricketPlayer: { archivedAt: null, photoUrl: '', availability: 'AVAILABLE' },
    cricketSeasonTeam: { removedAt: null, joinedAt: () => new Date() },
    cricketSquadMember: { removedAt: null, joinedAt: () => new Date() },
    dreamEvent: { status: 'DRAFT', publishedAt: null, resultsAt: null },
    dreamEntry: { awardPoints: null, points: null },
  };
  function values(model, data) {
    const result = {
      ...Object.fromEntries(
        Object.entries(defaults[model] || {}).map(([key, value]) => [
          key,
          typeof value === 'function' ? value() : value,
        ]),
      ),
      id: randomUUID(),
      createdAt: new Date(),
      updatedAt: new Date(),
      ...structuredClone(data),
    };
    if (model === 'dreamEvent') delete result.teams;
    return result;
  }
  const db = {};
  function change(model, row, data) {
    const nested = model === 'dreamEvent' ? data.teams?.create : undefined;
    const plain = { ...data };
    if (model === 'dreamEvent') delete plain.teams;
    Object.assign(row, structuredClone(plain), { updatedAt: new Date() });
    if (nested)
      for (const item of nested) state.dreamEventTeam.push({ eventId: row.id, ...item });
    return row;
  }
  for (const model of names) {
    db[model] = {
      findUnique: async (args) => shaping(model, found(model, args)[0], args),
      findFirst: async (args) => shaping(model, found(model, args)[0], args),
      findMany: async (args) =>
        found(model, args).map((row) => shaping(model, row, args)),
      count: async (args = {}) => found(model, args).length,
      create: async (args) => {
        if (
          model === 'ledger' &&
          state[model].some((row) => row.reference === args.data.reference)
        )
          throw Object.assign(Error('duplicate ledger'), { code: 'P2002' });
        const row = values(model, args.data);
        state[model].push(row);
        change(model, row, args.data);
        return shaping(model, row, args);
      },
      createMany: async ({ data }) => {
        for (const row of data) await db[model].create({ data: row });
        return { count: data.length };
      },
      update: async (args) => {
        const row = found(model, args)[0];
        if (!row) throw Object.assign(Error('missing'), { code: 'P2025' });
        return shaping(model, change(model, row, args.data), args);
      },
      updateMany: async (args) => {
        const rows = found(model, args);
        for (const row of rows) change(model, row, args.data);
        return { count: rows.length };
      },
      upsert: async (args) => {
        const row = found(model, args)[0];
        return row
          ? db[model].update({ ...args, data: args.update })
          : db[model].create({ ...args, data: args.create });
      },
      delete: async (args) => {
        const row = found(model, args)[0];
        if (!row) throw Object.assign(Error('missing'), { code: 'P2025' });
        state[model] = state[model].filter((item) => item !== row);
        return shaping(model, row, args);
      },
      deleteMany: async (args) => {
        const rows = found(model, args);
        state[model] = state[model].filter((row) => !rows.includes(row));
        return { count: rows.length };
      },
    };
  }
  db.$queryRaw = async () => [];
  db.$transaction = async (work) => {
    const before = structuredClone(state);
    try {
      return await work(db);
    } catch (error) {
      state = before;
      throw error;
    }
  };
  return db;
}
module.exports = { databaseDouble };
