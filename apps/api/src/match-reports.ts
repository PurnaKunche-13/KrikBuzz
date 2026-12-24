// Official event normalization. Provider runs are batter runs, not necessarily team runs.
import type {
  OverReport,
  OverDelivery,
  PartnershipReport,
  PowerplayReport,
} from '@krikbuzz/contracts';
type Obj = Record<string, any>;
export const num = (x: any): number | null =>
  x !== null && x !== undefined && x !== '' && Number.isFinite(Number(x))
    ? Number(x)
    : null;
const flag = (x: any) => x === true || x === 1 || x === '1' || x === 'true';
const obj = (x: any): Obj => (x?.data && !Array.isArray(x.data) ? x.data : x || {});
const id = (x: any) => (x == null ? '' : String(x));
const oversBalls = (x: any) => {
  if (num(x) === null) return null;
  const [o, b = '0'] = String(x).split('.');
  return Number(b) <= 5 ? Number(o) * 6 + Number(b) : null;
};
export function classifyDelivery(b: Obj) {
  const s = obj(b.score),
    label = String(s.name || '').trim(),
    lower = label.toLowerCase(),
    batRuns = num(s.runs);
  const wide = /wide/i.test(label),
    nb = /no[ -]?ball/i.test(label),
    bye = /\bbye/i.test(label),
    leg = /leg[ -]?bye/i.test(label);
  const nonDelivery = /retired|absent|penalty/i.test(label);
  const illegal = wide || nb || s.ball === false || s.ball === 0 || s.ball === 'false';
  const legal = !!label && batRuns !== null && !illegal && !nonDelivery;
  const wicket =
    flag(s.is_wicket) ||
    flag(s.out) ||
    (s.is_wicket == null &&
      /bowled|lbw|catch out|stump out|run out|hit wicket|obstruct/i.test(label));
  const four = flag(s.four) || flag(s.is_four) || lower === 'four',
    six = flag(s.six) || flag(s.is_six) || lower === 'six';
  const leading = num(label.match(/^\s*(\d+)/)?.[1]);
  // Wide descriptions contain the total wide runs. Byes and leg byes are separate score fields.
  let teamRuns: number | null = batRuns;
  if (wide) teamRuns = num(s.wide ?? s.wides) ?? leading;
  else if (nb) {
    const extra = num(s.noball_runs);
    teamRuns =
      batRuns === null ? null : extra !== null && extra > 0 ? batRuns + extra : null;
  } else if (leg || bye) {
    const extra = num(leg ? s.leg_bye : s.bye) ?? leading;
    teamRuns = batRuns !== null && extra !== null ? batRuns + extra : null;
  } else if (batRuns !== null)
    teamRuns = batRuns + (num(s.bye) ?? 0) + (num(s.leg_bye) ?? 0);
  if (nonDelivery) teamRuns = null;
  const known = !!label && teamRuns !== null && !nonDelivery && (legal || wide || nb);
  const dot = legal && teamRuns === 0;
  const kind: OverDelivery['kind'] = wicket
    ? 'wicket'
    : four
      ? 'four'
      : six
        ? 'six'
        : wide || nb || bye || leg
          ? 'extra'
          : dot
            ? 'dot'
            : known
              ? 'run'
              : 'unknown';
  const chip = wicket
    ? teamRuns && teamRuns > 0
      ? 'W+' + teamRuns
      : 'W'
    : four && !nb
      ? '4'
      : six && !nb
        ? '6'
        : wide
          ? 'Wd' + (teamRuns ?? '')
          : nb
            ? 'Nb' + (teamRuns ?? '')
            : leg
              ? 'Lb' + (teamRuns ?? '')
              : bye
                ? 'B' + (teamRuns ?? '')
                : dot
                  ? '•'
                  : teamRuns === null
                    ? '?'
                    : String(teamRuns);
  return {
    b,
    label,
    legal,
    wicket,
    four,
    six,
    known,
    dot,
    teamRuns,
    batRuns,
    wide,
    nb,
    kind,
    chip,
  };
}
export function buildReports(
  deliveries: Obj[],
  inningsRow: Obj,
  name: (p: Obj) => string,
) {
  const events = deliveries
    .map(classifyDelivery)
    .sort(
      (a, b) =>
        (num(a.b.ball) ?? Infinity) - (num(b.b.ball) ?? Infinity) ||
        (num(a.b.id) ?? 0) - (num(b.b.id) ?? 0),
    );
  const grouped = new Map<number, typeof events>();
  for (const e of events) {
    const ball = num(e.b.ball);
    if (ball === null || ball < 0) continue;
    const ov = Math.max(1, Math.ceil(ball));
    const g = grouped.get(ov) || [];
    g.push(e);
    grouped.set(ov, g);
  }
  const legal = events.filter((e) => e.legal).length,
    expected = oversBalls(inningsRow.overs);
  const total = events.reduce((a, b) => a + (b.teamRuns ?? 0), 0),
    wickets = events.filter((e) => e.wicket).length;
  const groups = [...grouped.entries()].sort(([a], [b]) => a - b);
  const contiguous =
    expected !== null &&
    groups.length === Math.ceil(expected / 6) &&
    groups.every(
      ([ov, g], i) =>
        ov === i + 1 && g.filter((e) => e.legal).length === Math.min(6, expected - i * 6),
    );
  const reconciled =
    events.length > 0 &&
    contiguous &&
    events.every((e) => e.known && num(e.b.ball) !== null) &&
    expected === legal &&
    total === num(inningsRow.score) &&
    wickets === num(inningsRow.wickets);
  let running = 0,
    runningW = 0;
  const overReports: OverReport[] = Array.from(grouped.entries())
    .sort(([a], [b]) => a - b)
    .map(([over, g]) => {
      const complete = g.every((e) => e.known) && g.filter((e) => e.legal).length === 6;
      const runs = g.every((e) => e.known)
          ? g.reduce((n, e) => n + (e.teamRuns ?? 0), 0)
          : null,
        w = g.every((e) => e.known) ? g.filter((e) => e.wicket).length : null;
      running += runs ?? 0;
      runningW += w ?? 0;
      return {
        over,
        deliveries: g.map((e) => ({
          id: id(e.b.id),
          label: e.chip,
          outcome: e.label || 'Unknown',
          kind: e.kind,
          runs: e.teamRuns,
          batter: name({ player_id: e.b.batsman_id }),
          bowler: name({ player_id: e.b.bowler_id }),
        })),
        bowlers: [...new Set(g.map((e) => name({ player_id: e.b.bowler_id })))],
        batters: [...new Set(g.map((e) => name({ player_id: e.b.batsman_id })))],
        runs: complete || reconciled ? runs : null,
        wickets: complete || reconciled ? w : null,
        fours: g.filter((e) => e.four).length,
        sixes: g.filter((e) => e.six).length,
        dots: g.filter((e) => e.dot).length,
        legalBalls: g.filter((e) => e.legal).length,
        score: reconciled ? running : null,
        scoreWickets: reconciled ? runningW : null,
        complete,
      };
    })
    .reverse();
  // Only publish partnerships when the feed provides both batter identities and reconciles.
  const partnerships: PartnershipReport[] = [];
  if (
    reconciled &&
    events.every(
      (e) =>
        id(e.b.batsman_id) &&
        id(
          e.b.non_striker_id ??
            e.b.non_striker_batsman_id ??
            e.b.batsman2_id ??
            e.b.batsman_2_id,
        ),
    )
  ) {
    let active: PartnershipReport | undefined,
      key = '';
    for (const e of events) {
      const a = id(e.b.batsman_id),
        b = id(
          e.b.non_striker_id ??
            e.b.non_striker_batsman_id ??
            e.b.batsman2_id ??
            e.b.batsman_2_id,
        ),
        pair = [a, b].sort().join(':');
      if (!active || pair !== key) {
        const players = [name({ player_id: a }), name({ player_id: b })];
        active = {
          players,
          runs: 0,
          balls: 0,
          contributions: players.map((n) => ({ name: n, runs: 0, balls: 0 })),
        };
        partnerships.push(active);
        key = pair;
      }
      active.runs += e.teamRuns ?? 0;
      active.balls += e.legal ? 1 : 0;
      const c = active.contributions.find((x) => x.name === name({ player_id: a }));
      if (c) {
        c.runs += e.wide ? 0 : (e.batRuns ?? 0);
        c.balls +=
          !e.wide && (e.legal || (e.nb && e.batRuns !== null && e.batRuns > 0)) ? 1 : 0;
      }
      if (e.wicket) active = undefined;
    }
  }
  const powerplays: PowerplayReport[] = ['pp1', 'pp2', 'pp3'].flatMap((k, i) => {
    const range = String(inningsRow[k] || '');
    const m = range.match(/^(\d+)-(\d+)$/);
    if (!m) return [];
    const first = Number(m[1]),
      last = Number(m[2]);
    const selected = overReports.filter((o) => o.over >= first && o.over <= last);
    return [
      {
        name: 'Powerplay ' + (i + 1),
        range,
        runs:
          reconciled &&
          selected.length === last - first + 1 &&
          selected.every((o) => o.complete && o.runs !== null)
            ? selected.reduce((n, o) => n + (o.runs ?? 0), 0)
            : null,
      },
    ];
  });
  return {
    overReports,
    partnerships,
    powerplays,
    reportCoverage: (!events.length
      ? 'unavailable'
      : reconciled
        ? 'reconciled'
        : 'partial') as 'unavailable' | 'reconciled' | 'partial',
  };
}
