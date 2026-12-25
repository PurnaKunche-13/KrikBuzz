import {
  BadRequestException,
  ConflictException,
  Controller,
  Delete,
  Get,
  Header,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  Req,
  Body,
  UseGuards,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { AuthGuard, AuthRequest, Roles } from './auth';
import { Db, lockUser } from './db';
import { parse } from './security';
import {
  identifier,
  tournamentInput,
  seasonInput,
  teamInput,
  playerInput,
  eventInput,
  entryInput,
  listInput,
  seasonStatuses,
  eventStatuses,
  availability,
  validateEntry,
  eventIsOpen,
  eventCanScore,
  type ListInput,
  type EligiblePlayer,
} from './cricket-rules';

type Tx = Prisma.TransactionClient;
const noTournament = 'Tournament not found or archived';
const noSeason = 'Season not found';
const noTeam = 'Team participation is unavailable';
const noEvent = 'Dream XI event not found';
const notFound = (message: string): never => {
  throw new NotFoundException(message);
};
const invalid = (message: string): never => {
  throw new BadRequestException(message);
};
const conflict = (message: string): never => {
  throw new ConflictException(message);
};
const term = (q: string) => ({ contains: q, mode: 'insensitive' as const });
const pageArgs = (v: ListInput) => ({ skip: (v.page - 1) * v.size, take: v.size });
async function page<T>(v: ListInput, items: Promise<T[]>, count: Promise<number>) {
  const [rows, total] = await Promise.all([items, count]);
  return { items: rows, total, page: v.page, size: v.size };
}
const tournamentVisible = { active: true, archivedAt: null };
const teamVisible = { archivedAt: null };
const participationVisible = { removedAt: null, team: teamVisible };
const seasonVisible = { tournament: tournamentVisible };
const eventInclude = {
  season: { include: { tournament: true } },
  teams: { include: { participation: { include: { team: true } } } },
  _count: { select: { entries: true } },
} satisfies Prisma.DreamEventInclude;
const entryInclude = {
  event: {
    select: { id: true, name: true, status: true, deadline: true, resultsAt: true },
  },
} satisfies Prisma.DreamEntryInclude;
const publicEntrySelect = {
  id: true,
  eventId: true,
  snapshot: true,
  points: true,
  createdAt: true,
  updatedAt: true,
  ...entryInclude,
} satisfies Prisma.DreamEntrySelect;

// Serialize catalogue mutations with submissions/results. The lock also works across API instances.
async function change<T>(
  db: Db,
  actor: string,
  action: string,
  target: string,
  work: (tx: Tx) => Promise<T>,
) {
  try {
    return await db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(182604)::text AS locked`;
        const result = await work(tx);
        await tx.audit.create({
          data: { actorId: actor, action: 'CRICKET_' + action, target },
        });
        return result;
      },
      { timeout: 30000, maxWait: 10000 },
    );
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (code === 'P2002') conflict('A record with these details already exists');
    if (code === 'P2003')
      conflict('This record has historical references; archive it instead');
    if (code === 'P2025') notFound('Record not found');
    throw e;
  }
}
async function season(tx: Tx, id: string) {
  const row = await tx.cricketSeason.findUnique({
    where: { id },
    include: { tournament: true },
  });
  if (!row) return notFound(noSeason);
  return row;
}
async function editableSeason(tx: Tx, id: string) {
  const row = await season(tx, id);
  if (row.status === 'COMPLETED' || row.tournament.archivedAt)
    invalid('Completed seasons and archived tournaments are read-only for squad changes');
  return row;
}
async function participation(tx: Tx, id: string) {
  const row = await tx.cricketSeasonTeam.findUnique({
    where: { id },
    include: { team: true },
  });
  if (!row || row.removedAt || row.team.archivedAt) return notFound(noTeam);
  await editableSeason(tx, row.seasonId);
  return row;
}
async function event(tx: Tx, id: string) {
  const row = await tx.dreamEvent.findUnique({ where: { id }, include: eventInclude });
  if (!row) return notFound(noEvent);
  return row;
}
async function eventEligible(tx: Tx, current: Awaited<ReturnType<typeof event>>) {
  const rows = await tx.cricketSquadMember.findMany({
    where: {
      participationId: { in: current.teams.map((row) => row.participationId) },
      removedAt: null,
      participation: participationVisible,
      player: { archivedAt: null, availability: 'AVAILABLE' },
    },
    include: { player: true, participation: { include: { team: true } } },
  });
  return rows.map(
    (row): EligiblePlayer => ({
      playerId: row.playerId,
      participationId: row.participationId,
      teamId: row.participation.teamId,
      teamName: row.participation.team.name,
      name: row.player.name,
      role: row.player.role,
      nationality: row.player.nationality,
      photoUrl: row.player.photoUrl,
    }),
  );
}
async function verifyEventTeams(tx: Tx, seasonId: string, ids: string[]) {
  const count = await tx.cricketSeasonTeam.count({
    where: { id: { in: ids }, seasonId, ...participationVisible },
  });
  if (count !== ids.length)
    invalid('Every event team must be an active participant in the selected season');
}
function eventAvailable(current: Awaited<ReturnType<typeof event>>) {
  return (
    current.teams.length > 0 &&
    current.season.status !== 'COMPLETED' &&
    current.season.tournament.active &&
    !current.season.tournament.archivedAt &&
    current.teams.every(
      (row) => !row.participation.removedAt && !row.participation.team.archivedAt,
    )
  );
}
function eventDeadline(current: { deadline: Date }, seasonEnd: Date) {
  if (current.deadline <= new Date())
    invalid('Submission deadline must be in the future');
  if (+current.deadline >= +seasonEnd + 86400000)
    invalid('Deadline cannot follow the end of the season');
}
function eligibleCapacity(
  current: Awaited<ReturnType<typeof event>>,
  eligible: EligiblePlayer[],
) {
  const counts = new Map<string, number>();
  for (const row of eligible)
    counts.set(row.participationId, (counts.get(row.participationId) || 0) + 1);
  const possible = [...counts.values()].reduce(
    (sum, count) => sum + Math.min(count, current.maxPerTeam),
    0,
  );
  if (possible < current.minPlayers)
    invalid('The event squads cannot currently satisfy the required player count');
}

async function tournaments(db: Db, v: ListInput, publicOnly: boolean) {
  const where: Prisma.CricketTournamentWhereInput = {
    ...(publicOnly
      ? tournamentVisible
      : v.status === 'ARCHIVED'
        ? { archivedAt: { not: null } }
        : v.status === 'ACTIVE'
          ? tournamentVisible
          : v.status === 'INACTIVE'
            ? { active: false, archivedAt: null }
            : {}),
    ...(v.category ? { category: v.category } : {}),
    ...(v.q ? { OR: [{ name: term(v.q) }, { shortName: term(v.q) }] } : {}),
  };
  return page(
    v,
    db.cricketTournament.findMany({
      where,
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
      ...pageArgs(v),
    }),
    db.cricketTournament.count({ where }),
  );
}
async function seasons(db: Db, v: ListInput, publicOnly: boolean) {
  const where: Prisma.CricketSeasonWhereInput = {
    ...(v.tournamentId ? { tournamentId: v.tournamentId } : {}),
    ...(publicOnly ? seasonVisible : {}),
    ...(v.status ? { status: parse(z.enum(seasonStatuses), v.status) } : {}),
    ...(v.q ? { OR: [{ name: term(v.q) }, { tournament: { name: term(v.q) } }] } : {}),
  };
  return page(
    v,
    db.cricketSeason.findMany({
      where,
      include: { tournament: true, _count: { select: { teams: true } } },
      orderBy: [{ year: 'desc' }, { id: 'asc' }],
      ...pageArgs(v),
    }),
    db.cricketSeason.count({ where }),
  );
}
async function participations(db: Db, v: ListInput, publicOnly: boolean) {
  const where: Prisma.CricketSeasonTeamWhereInput = {
    ...(v.seasonId ? { seasonId: v.seasonId } : {}),
    ...(v.teamId ? { teamId: v.teamId } : {}),
    ...(publicOnly
      ? { ...participationVisible, season: seasonVisible }
      : v.history === 'true'
        ? {}
        : { removedAt: null }),
    ...(v.q
      ? {
          team: {
            ...(publicOnly ? teamVisible : {}),
            OR: [{ name: term(v.q) }, { shortName: term(v.q) }],
          },
        }
      : {}),
  };
  return page(
    v,
    db.cricketSeasonTeam.findMany({
      where,
      include: {
        team: true,
        season: { include: { tournament: true } },
        _count: { select: { squad: { where: { removedAt: null } } } },
      },
      orderBy: [{ team: { name: 'asc' } }, { id: 'asc' }],
      ...pageArgs(v),
    }),
    db.cricketSeasonTeam.count({ where }),
  );
}
async function squads(db: Db, v: ListInput, publicOnly: boolean) {
  if (!v.participationId) invalid('Select a season team');
  const where: Prisma.CricketSquadMemberWhereInput = {
    participationId: v.participationId,
    ...(publicOnly
      ? {
          removedAt: null,
          participation: { ...participationVisible, season: seasonVisible },
          player: { archivedAt: null },
        }
      : v.history === 'true'
        ? {}
        : { removedAt: null }),
    player: {
      ...(publicOnly ? { archivedAt: null } : {}),
      ...(v.q ? { name: term(v.q) } : {}),
      ...(v.nationality ? { nationality: { equals: v.nationality, mode: 'insensitive' } } : {}),
      ...(v.role ? { role: v.role } : {}),
    },
  };
  return page(
    v,
    db.cricketSquadMember.findMany({
      where,
      include: { player: true, participation: { include: { team: true } } },
      orderBy: [{ player: { name: 'asc' } }, { joinedAt: 'desc' }, { id: 'asc' }],
      ...pageArgs(v),
    }),
    db.cricketSquadMember.count({ where }),
  );
}
async function events(db: Db, v: ListInput, publicOnly: boolean) {
  const where: Prisma.DreamEventWhereInput = {
    ...(v.seasonId ? { seasonId: v.seasonId } : {}),
    ...(v.q ? { name: term(v.q) } : {}),
    ...(publicOnly
      ? {
          status: 'PUBLISHED',
          deadline: { gt: new Date() },
          season: { ...seasonVisible, status: { not: 'COMPLETED' } },
          teams: { every: { participation: participationVisible }, some: {} },
        }
      : v.status
        ? { status: parse(z.enum(eventStatuses), v.status) }
        : {}),
  };
  return page(
    v,
    db.dreamEvent.findMany({
      where,
      include: eventInclude,
      orderBy: [{ deadline: 'desc' }, { id: 'asc' }],
      ...pageArgs(v),
    }),
    db.dreamEvent.count({ where }),
  );
}

@Controller('cricket')
export class CricketController {
  constructor(private db: Db) {}
  @Get('tournaments') @Header('Cache-Control', 'no-store') tournaments(
    @Query() q: unknown,
  ) {
    return tournaments(this.db, parse(listInput, q), true);
  }
  @Get('seasons') @Header('Cache-Control', 'no-store') seasons(@Query() q: unknown) {
    const v = parse(listInput, q);
    if (!v.tournamentId) invalid('Select a tournament');
    return seasons(this.db, v, true);
  }
  @Get('participations') @Header('Cache-Control', 'no-store') teams(@Query() q: unknown) {
    const v = parse(listInput, q);
    if (!v.seasonId) invalid('Select a season');
    return participations(this.db, v, true);
  }
  @Get('squads') @Header('Cache-Control', 'no-store') squads(@Query() q: unknown) {
    return squads(this.db, parse(listInput, q), true);
  }
  @Get('events') @Header('Cache-Control', 'no-store') events(@Query() q: unknown) {
    const v = parse(listInput, q);
    if (!v.seasonId) invalid('Select a season');
    return events(this.db, v, true);
  }
  @Get('events/:id') @Header('Cache-Control', 'no-store') async eventDetails(
    @Param('id') id: string,
  ) {
    const current = await event(this.db, id);
    if (!eventAvailable(current) || !eventIsOpen(current))
      notFound('This event is not currently open');
    return current;
  }
  @Get('entries') @Header('Cache-Control', 'no-store') @UseGuards(AuthGuard) entries(
    @Req() req: AuthRequest,
    @Query() q: unknown,
  ) {
    const v = parse(listInput, q);
    const where = { userId: req.user.id, ...(v.eventId ? { eventId: v.eventId } : {}) };
    return page(
      v,
      this.db.dreamEntry.findMany({
        where,
        select: publicEntrySelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(v),
      }),
      this.db.dreamEntry.count({ where }),
    );
  }
  @Post('entries') @UseGuards(AuthGuard) submit(
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    const input = parse(entryInput, body);
    return change(this.db, req.user.id, 'DREAM_SUBMIT', input.eventId, async (tx) => {
      const current = await event(tx, input.eventId);
      if (!eventAvailable(current) || !eventIsOpen(current))
        conflict('This event is not open for submissions');
      const eligible = await eventEligible(tx, current);
      const players = validateEntry(current, input, eligible);
      if (!eventIsOpen(current)) conflict('Submission deadline has passed');
      const snapshot = {
        eventName: current.name,
        tournamentName: current.season.tournament.name,
        seasonName: current.season.name,
        seasonYear: current.season.year,
        players,
        captainId: input.captainId,
        viceCaptainId: input.viceCaptainId,
        rules: {
          minPlayers: current.minPlayers,
          maxPlayers: current.maxPlayers,
          maxPerTeam: current.maxPerTeam,
          requireCaptain: current.requireCaptain,
          requireVice: current.requireVice,
        },
      } satisfies Prisma.InputJsonObject;
      const key = { eventId: current.id, userId: req.user.id };
      return tx.dreamEntry.upsert({
        where: { eventId_userId: key },
        create: { ...key, snapshot },
        update: { snapshot },
        select: publicEntrySelect,
      });
    });
  }
}

@Controller('admin/cricket')
@UseGuards(AuthGuard)
@Roles('ADMIN')
export class CricketAdminController {
  constructor(private db: Db) {}
  @Get('overview') @Header('Cache-Control', 'no-store') async stats() {
    const [
      totalTournaments,
      activeTournaments,
      upcomingSeasons,
      teams,
      players,
      publishedEvents,
      submissions,
    ] = await Promise.all([
      this.db.cricketTournament.count(),
      this.db.cricketTournament.count({ where: tournamentVisible }),
      this.db.cricketSeason.count({
        where: { status: 'UPCOMING', tournament: tournamentVisible },
      }),
      this.db.cricketTeam.count({ where: teamVisible }),
      this.db.cricketPlayer.count({ where: { archivedAt: null } }),
      this.db.dreamEvent.count({
        where: { publishedAt: { not: null }, status: { not: 'CANCELLED' } },
      }),
      this.db.dreamEntry.count(),
    ]);
    return {
      totalTournaments,
      activeTournaments,
      upcomingSeasons,
      teams,
      players,
      publishedEvents,
      submissions,
    };
  }
  @Get('tournaments') @Header('Cache-Control', 'no-store') tournaments(
    @Query() q: unknown,
  ) {
    return tournaments(this.db, parse(listInput, q), false);
  }
  @Post('tournaments') createTournament(@Req() req: AuthRequest, @Body() body: unknown) {
    const data = parse(tournamentInput, body);
    return change(this.db, req.user.id, 'TOURNAMENT_CREATE', data.name, (tx) =>
      tx.cricketTournament.create({ data }),
    );
  }
  @Put('tournaments/:id') updateTournament(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const data = parse(tournamentInput, body);
    return change(this.db, req.user.id, 'TOURNAMENT_EDIT', id, async (tx) => {
      const current = await tx.cricketTournament.findUnique({ where: { id } });
      if (!current || (current.archivedAt && data.active)) notFound(noTournament);
      return tx.cricketTournament.update({ where: { id }, data });
    });
  }
  @Post('tournaments/:id/archive') archiveTournament(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const { archived } = parse(z.object({ archived: z.boolean() }), body);
    return change(
      this.db,
      req.user.id,
      archived ? 'TOURNAMENT_ARCHIVE' : 'TOURNAMENT_RESTORE',
      id,
      (tx) =>
        tx.cricketTournament.update({
          where: { id },
          data: { archivedAt: archived ? new Date() : null, active: false },
        }),
    );
  }
  @Delete('tournaments/:id') deleteTournament(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    return change(this.db, req.user.id, 'TOURNAMENT_DELETE', id, async (tx) => {
      if (await tx.cricketSeason.count({ where: { tournamentId: id } }))
        conflict('This tournament has seasons; archive it to preserve history');
      await tx.cricketTournament.delete({ where: { id } });
      return { ok: true };
    });
  }
  @Get('seasons') @Header('Cache-Control', 'no-store') seasons(@Query() q: unknown) {
    return seasons(this.db, parse(listInput, q), false);
  }
  @Post('seasons') createSeason(@Req() req: AuthRequest, @Body() body: unknown) {
    const data = parse(seasonInput, body);
    return change(
      this.db,
      req.user.id,
      'SEASON_CREATE',
      data.tournamentId,
      async (tx) => {
        const tournament = await tx.cricketTournament.findUnique({
          where: { id: data.tournamentId },
        });
        if (!tournament || tournament.archivedAt) notFound(noTournament);
        return tx.cricketSeason.create({ data });
      },
    );
  }
  @Put('seasons/:id') editSeason(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const data = parse(seasonInput, body);
    return change(this.db, req.user.id, 'SEASON_EDIT', id, async (tx) => {
      const current = await season(tx, id);
      if (current.tournamentId !== data.tournamentId)
        invalid('A season cannot move to another tournament');
      if (current.tournament.archivedAt)
        invalid('Restore the tournament before editing its seasons');
      if (current.status === 'COMPLETED' && data.status !== 'COMPLETED')
        invalid('Completed seasons cannot reopen');
      const following = await tx.dreamEvent.count({
        where: {
          seasonId: id,
          deadline: { gte: new Date(+data.endDate + 86400000) },
          status: { in: ['DRAFT', 'PUBLISHED', 'LOCKED'] },
        },
      });
      if (following)
        invalid('An existing event deadline is beyond the proposed end date');
      return tx.cricketSeason.update({ where: { id }, data });
    });
  }
  @Get('teams') @Header('Cache-Control', 'no-store') teams(@Query() q: unknown) {
    const v = parse(listInput, q);
    const where: Prisma.CricketTeamWhereInput = {
      ...(v.status === 'ARCHIVED'
        ? { archivedAt: { not: null } }
        : v.status === 'ALL'
          ? {}
          : teamVisible),
      ...(v.q
        ? { OR: [{ name: term(v.q) }, { country: term(v.q) }, { shortName: term(v.q) }] }
        : {}),
    };
    return page(
      v,
      this.db.cricketTeam.findMany({
        where,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        ...pageArgs(v),
      }),
      this.db.cricketTeam.count({ where }),
    );
  }
  @Post('teams') createTeam(@Req() req: AuthRequest, @Body() body: unknown) {
    const data = parse(teamInput, body);
    return change(this.db, req.user.id, 'TEAM_CREATE', data.name, (tx) =>
      tx.cricketTeam.create({ data }),
    );
  }
  @Put('teams/:id') editTeam(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const data = parse(teamInput, body);
    return change(this.db, req.user.id, 'TEAM_EDIT', id, (tx) =>
      tx.cricketTeam.update({ where: { id }, data }),
    );
  }
  @Post('teams/:id/archive') archiveTeam(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const { archived } = parse(z.object({ archived: z.boolean() }), body);
    return change(
      this.db,
      req.user.id,
      archived ? 'TEAM_ARCHIVE' : 'TEAM_RESTORE',
      id,
      async (tx) => {
        if (
          archived &&
          (await tx.cricketSeasonTeam.count({
            where: {
              teamId: id,
              removedAt: null,
              season: { status: { not: 'COMPLETED' } },
            },
          }))
        )
          conflict('Remove this team from its open seasons before archiving');
        return tx.cricketTeam.update({
          where: { id },
          data: { archivedAt: archived ? new Date() : null },
        });
      },
    );
  }
  @Get('players') @Header('Cache-Control', 'no-store') players(@Query() q: unknown) {
    const v = parse(listInput, q);
    const where: Prisma.CricketPlayerWhereInput = {
      ...(v.status === 'ARCHIVED'
        ? { archivedAt: { not: null } }
        : v.status === 'ALL'
          ? {}
          : {
              archivedAt: null,
              ...(v.status
                ? { availability: parse(z.enum(availability), v.status) }
                : {}),
            }),
      ...(v.q ? { OR: [{ name: term(v.q) }, { nationality: term(v.q) }] } : {}),
      ...(v.nationality ? { nationality: { equals: v.nationality, mode: 'insensitive' } } : {}),
      ...(v.role ? { role: v.role } : {}),
    };
    return page(
      v,
      this.db.cricketPlayer.findMany({
        where,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        ...pageArgs(v),
      }),
      this.db.cricketPlayer.count({ where }),
    );
  }
  @Post('players') createPlayer(@Req() req: AuthRequest, @Body() body: unknown) {
    const data = parse(playerInput, body);
    return change(this.db, req.user.id, 'PLAYER_CREATE', data.name, (tx) =>
      tx.cricketPlayer.create({ data }),
    );
  }
  @Post('players/import') importPlayers(@Req() req: AuthRequest, @Body() body: unknown) {
    const { rows } = parse(
      z.object({ rows: z.array(playerInput).min(1).max(500) }),
      body,
    );
    return change(
      this.db,
      req.user.id,
      'PLAYER_IMPORT',
      String(rows.length),
      async (tx) => {
        // Identical rows are rejected instead of silently merging people with the same name.
        const keys = rows.map((row) =>
          [row.name, row.nationality, row.role].join('|').toLowerCase(),
        );
        if (new Set(keys).size !== keys.length)
          invalid('CSV contains duplicate player rows');
        const existing = await tx.cricketPlayer.findMany({
          where: {
            OR: rows.map((row) => ({
              name: { equals: row.name, mode: 'insensitive' },
              nationality: { equals: row.nationality, mode: 'insensitive' },
              role: row.role,
            })),
          },
          select: { name: true },
        });
        if (existing.length)
          conflict(
            'CSV contains existing players: ' +
              existing
                .slice(0, 10)
                .map((row) => row.name)
                .join(', '),
          );
        return tx.cricketPlayer.createMany({ data: rows });
      },
    );
  }
  @Put('players/:id') editPlayer(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const data = parse(playerInput, body);
    return change(this.db, req.user.id, 'PLAYER_EDIT', id, (tx) =>
      tx.cricketPlayer.update({ where: { id }, data }),
    );
  }
  @Post('players/:id/archive') archivePlayer(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const { archived } = parse(z.object({ archived: z.boolean() }), body);
    return change(
      this.db,
      req.user.id,
      archived ? 'PLAYER_ARCHIVE' : 'PLAYER_RESTORE',
      id,
      async (tx) => {
        if (archived)
          await tx.cricketSquadMember.updateMany({
            where: {
              playerId: id,
              removedAt: null,
              participation: { season: { status: { not: 'COMPLETED' } } },
            },
            data: { removedAt: new Date() },
          });
        return tx.cricketPlayer.update({
          where: { id },
          data: { archivedAt: archived ? new Date() : null },
        });
      },
    );
  }
  @Delete('players/:id') deletePlayer(@Req() req: AuthRequest, @Param('id') id: string) {
    return change(this.db, req.user.id, 'PLAYER_DELETE', id, async (tx) => {
      if (await tx.cricketSquadMember.count({ where: { playerId: id } }))
        conflict('This player has squad history; archive instead');
      await tx.cricketPlayer.delete({ where: { id } });
      return { ok: true };
    });
  }
  @Get('participations') @Header('Cache-Control', 'no-store') participations(
    @Query() q: unknown,
  ) {
    return participations(this.db, parse(listInput, q), false);
  }
  @Post('participations') assignTeam(@Req() req: AuthRequest, @Body() body: unknown) {
    const data = parse(z.object({ seasonId: identifier, teamId: identifier }), body);
    return change(
      this.db,
      req.user.id,
      'SEASON_TEAM_ADD',
      data.seasonId + ':' + data.teamId,
      async (tx) => {
        await editableSeason(tx, data.seasonId);
        const team = await tx.cricketTeam.findUnique({ where: { id: data.teamId } });
        if (!team || team.archivedAt) notFound('Team not found or archived');
        return tx.cricketSeasonTeam.upsert({
          where: { seasonId_teamId: data },
          create: data,
          update: { removedAt: null },
        });
      },
    );
  }
  @Delete('participations/:id') removeTeam(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    return change(this.db, req.user.id, 'SEASON_TEAM_REMOVE', id, async (tx) => {
      await participation(tx, id);
      const activeEvents = await tx.dreamEventTeam.count({
        where: {
          participationId: id,
          event: { status: { in: ['PUBLISHED', 'LOCKED'] } },
        },
      });
      if (activeEvents)
        conflict('Lock and finish or cancel dependent events before removing this team');
      const removedAt = new Date();
      await tx.cricketSquadMember.updateMany({
        where: { participationId: id, removedAt: null },
        data: { removedAt },
      });
      return tx.cricketSeasonTeam.update({ where: { id }, data: { removedAt } });
    });
  }
  @Get('squads') @Header('Cache-Control', 'no-store') squads(@Query() q: unknown) {
    return squads(this.db, parse(listInput, q), false);
  }
  @Post('squads') addPlayers(@Req() req: AuthRequest, @Body() body: unknown) {
    const data = parse(
      z.object({
        participationId: identifier,
        playerIds: z
          .array(identifier)
          .min(1)
          .max(100)
          .refine((ids) => new Set(ids).size === ids.length, 'Duplicate players'),
        transfer: z.boolean().default(false),
      }),
      body,
    );
    return change(
      this.db,
      req.user.id,
      data.transfer ? 'SQUAD_TRANSFER' : 'SQUAD_ADD',
      data.participationId,
      async (tx) => {
        const target = await participation(tx, data.participationId);
        const players = await tx.cricketPlayer.count({
          where: { id: { in: data.playerIds }, archivedAt: null },
        });
        if (players !== data.playerIds.length)
          invalid('Some players no longer exist or are archived');
        const others = await tx.cricketSquadMember.findMany({
          where: {
            playerId: { in: data.playerIds },
            removedAt: null,
            participation: { seasonId: target.seasonId, id: { not: target.id } },
          },
          select: { id: true },
        });
        if (others.length && !data.transfer)
          conflict(
            'Players already belong to another team in this season; confirm a transfer',
          );
        if (others.length)
          await tx.cricketSquadMember.updateMany({
            where: { id: { in: others.map((row) => row.id) } },
            data: { removedAt: new Date() },
          });
        const existing = await tx.cricketSquadMember.findMany({
          where: {
            participationId: target.id,
            playerId: { in: data.playerIds },
            removedAt: null,
          },
          select: { playerId: true },
        });
        const currentIds = new Set(existing.map((row) => row.playerId));
        const missing = data.playerIds.filter((id) => !currentIds.has(id));
        if (missing.length)
          await tx.cricketSquadMember.createMany({
            data: missing.map((playerId) => ({ participationId: target.id, playerId })),
          });
        return { added: missing.length, transferred: others.length };
      },
    );
  }
  @Delete('squads/:id') removePlayer(@Req() req: AuthRequest, @Param('id') id: string) {
    return change(this.db, req.user.id, 'SQUAD_REMOVE', id, async (tx) => {
      const row = await tx.cricketSquadMember.findUnique({ where: { id } });
      if (!row) return notFound('Squad membership not found');
      await participation(tx, row.participationId);
      if (row.removedAt) return row;
      return tx.cricketSquadMember.update({
        where: { id },
        data: { removedAt: new Date() },
      });
    });
  }
  @Get('events') @Header('Cache-Control', 'no-store') events(@Query() q: unknown) {
    return events(this.db, parse(listInput, q), false);
  }
  @Get('events/:id') @Header('Cache-Control', 'no-store') eventDetails(
    @Param('id') id: string,
  ) {
    return event(this.db, id);
  }
  @Post('events') createEvent(@Req() req: AuthRequest, @Body() body: unknown) {
    const { participationIds, ...data } = parse(eventInput, body);
    return change(this.db, req.user.id, 'DREAM_EVENT_CREATE', data.name, async (tx) => {
      const current = await editableSeason(tx, data.seasonId);
      eventDeadline(data, current.endDate);
      await verifyEventTeams(tx, data.seasonId, participationIds);
      return tx.dreamEvent.create({
        data: {
          ...data,
          teams: {
            create: participationIds.map((participationId) => ({ participationId })),
          },
        },
        include: eventInclude,
      });
    });
  }
  @Put('events/:id') editEvent(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const { participationIds, ...data } = parse(eventInput, body);
    return change(this.db, req.user.id, 'DREAM_EVENT_EDIT', id, async (tx) => {
      const current = await event(tx, id);
      if (current.status !== 'DRAFT')
        conflict('Published event rules cannot change; create a new event instead');
      const s = await editableSeason(tx, data.seasonId);
      eventDeadline(data, s.endDate);
      await verifyEventTeams(tx, data.seasonId, participationIds);
      await tx.dreamEventTeam.deleteMany({ where: { eventId: id } });
      return tx.dreamEvent.update({
        where: { id },
        data: {
          ...data,
          teams: {
            create: participationIds.map((participationId) => ({ participationId })),
          },
        },
        include: eventInclude,
      });
    });
  }
  @Post('events/:id/status') updateEvent(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const input = parse(
      z.object({
        action: z.enum(['PUBLISH', 'LOCK', 'REOPEN', 'CANCEL']),
        deadline: z.string().datetime({ offset: true }).optional(),
      }),
      body,
    );
    return change(this.db, req.user.id, 'DREAM_EVENT_' + input.action, id, async (tx) => {
      const current = await event(tx, id);
      if (input.action === 'PUBLISH' || input.action === 'REOPEN') {
        if (
          input.action === 'PUBLISH'
            ? current.status !== 'DRAFT'
            : !(
                current.status === 'LOCKED' ||
                (current.status === 'PUBLISHED' && !eventIsOpen(current))
              )
        )
          conflict('Event cannot be opened from its current status');
        if (!eventAvailable(current))
          invalid('Activate the tournament and participating teams before publishing');
        const deadline =
          input.action === 'REOPEN' && input.deadline
            ? new Date(input.deadline)
            : current.deadline;
        eventDeadline({ deadline }, current.season.endDate);
        eligibleCapacity(current, await eventEligible(tx, current));
        // A reopened event invalidates provisional awards, not submissions.
        if (input.action === 'REOPEN')
          await tx.dreamEntry.updateMany({
            where: { eventId: id },
            data: { awardPoints: null },
          });
        return tx.dreamEvent.update({
          where: { id },
          data: {
            status: 'PUBLISHED',
            deadline,
            publishedAt: current.publishedAt ?? new Date(),
          },
          include: eventInclude,
        });
      }
      if (input.action === 'LOCK') {
        if (current.status !== 'PUBLISHED')
          conflict('Only a published event can be locked');
        return tx.dreamEvent.update({
          where: { id },
          data: { status: 'LOCKED' },
          include: eventInclude,
        });
      }
      if (['RESULTS', 'CANCELLED'].includes(current.status))
        conflict('Finalized events cannot be cancelled');
      return tx.dreamEvent.update({
        where: { id },
        data: { status: 'CANCELLED' },
        include: eventInclude,
      });
    });
  }
  @Get('entries') @Header('Cache-Control', 'no-store') entries(@Query() q: unknown) {
    const v = parse(listInput, q);
    if (!v.eventId) invalid('Select an event');
    const where: Prisma.DreamEntryWhereInput = {
      eventId: v.eventId,
      ...(v.q ? { user: { name: term(v.q) } } : {}),
    };
    return page(
      v,
      this.db.dreamEntry.findMany({
        where,
        include: { ...entryInclude, user: { select: { id: true, name: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(v),
      }),
      this.db.dreamEntry.count({ where }),
    );
  }
  @Put('entries/:id/award') award(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const { points } = parse(
      z.object({ points: z.number().int().min(0).max(10000) }),
      body,
    );
    return change(this.db, req.user.id, 'DREAM_AWARD_STAGE', id, async (tx) => {
      const row = await tx.dreamEntry.findUnique({
        where: { id },
        include: { event: true },
      });
      if (!row) return notFound('Entry not found');
      if (!eventCanScore(row.event))
        conflict('Lock the event or wait for its deadline before scoring');
      return tx.dreamEntry.update({ where: { id }, data: { awardPoints: points } });
    });
  }
  @Post('events/:id/results') results(@Req() req: AuthRequest, @Param('id') id: string) {
    return change(this.db, req.user.id, 'DREAM_RESULTS_PUBLISH', id, async (tx) => {
      const current = await event(tx, id);
      if (current.status === 'RESULTS')
        return { status: 'RESULTS', alreadyPublished: true };
      if (!eventCanScore(current))
        conflict('Lock the event or wait for its deadline before publishing results');
      const entries = await tx.dreamEntry.findMany({
        where: { eventId: id },
        orderBy: { userId: 'asc' },
      });
      if (entries.some((row) => row.awardPoints === null))
        invalid('Stage a point award for every entry, including zero-point entries');
      // Wallet updates use the same per-user lock as redemption and club spending.
      for (const row of entries) {
        await lockUser(tx, row.userId);
        const points = row.awardPoints!;
        if (points > 0)
          await tx.ledger.create({
            data: {
              userId: row.userId,
              reference: 'dream:' + row.id,
              kind: 'PRACTICE_DREAM_AWARD',
              delta: points,
            },
          });
        await tx.dreamEntry.update({ where: { id: row.id }, data: { points } });
      }
      await tx.dreamEvent.update({
        where: { id },
        data: { status: 'RESULTS', resultsAt: new Date() },
      });
      return { status: 'RESULTS', entries: entries.length };
    });
  }
}
