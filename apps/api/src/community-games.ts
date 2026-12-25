import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Score } from '@krikbuzz/contracts';
export const CLUB_COST = 150;
export const CLUB_CAPACITY = 20;
export const choicesSchema = z
  .array(z.string().trim().min(1).max(128))
  .min(2)
  .max(10)
  .refine(
    (a) => new Set(a.map((x) => x.toLowerCase())).size === a.length,
    'Options must be distinct',
  );
export function decodeVote(value: string, options: string[]) {
  const encoded = value.startsWith('choices:');
  if (!encoded && options.includes(value)) return [value];
  try {
    const a = JSON.parse(encoded ? value.slice(8) : value);
    return Array.isArray(a)
      ? [...new Set<string>(a.filter((x) => options.includes(x)))]
      : [];
  } catch {
    return [];
  }
}
export async function lockItem(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM "CommunityItem" WHERE id=${id} FOR UPDATE`;
}
export async function removeItem(tx: Prisma.TransactionClient, id: string) {
  await lockItem(tx, id);
  const children = await tx.communityItem.findMany({
    where: { parentId: id },
    select: { id: true },
  });
  const ids = [id, ...children.map((c) => c.id)];
  await tx.fanAction.deleteMany({
    where: { target: { in: ids }, kind: { in: ['join', 'vote', 'like'] } },
  });
  await tx.communityItem.deleteMany({ where: { id: { in: ids } } });
}
export async function lockQuiz(tx: Prisma.TransactionClient) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(182501)::text AS locked`;
}
export const rosterSchema = z.object({
  category: z.enum(['NATIONAL', 'IPL', 'OTHER']),
  competition: z.string().trim().min(1).max(100),
  teamName: z.string().trim().min(1).max(100),
  players: z
    .array(z.string().trim().min(1).max(100))
    .min(11)
    .max(60)
    .refine(
      (a) => new Set(a.map((x) => x.toLowerCase())).size === a.length,
      'Players must be distinct',
    ),
});
export type Roster = z.infer<typeof rosterSchema> & { id: string; source: string };
function rosterKey(category: string, competition: string, teamName: string) {
  return [category, competition, teamName].join('|').toLowerCase();
}
export async function dreamRosters(
  db: Pick<Prisma.TransactionClient, 'dreamRoster' | 'match'>,
): Promise<Roster[]> {
  const [managed, matches] = await Promise.all([
    db.dreamRoster.findMany(),
    db.match.findMany({
      where: { source: 'sportmonks' },
      select: { name: true, teamA: true, teamB: true, score: true },
      orderBy: { startsAt: { sort: 'desc', nulls: 'last' } },
      take: 200,
    }),
  ]);
  const result = new Map<string, Roster>();
  for (const row of managed) {
    const parsed = rosterSchema.safeParse(row);
    if (parsed.success)
      result.set(rosterKey(row.category, row.competition, row.teamName), {
        ...parsed.data,
        id: row.id,
        source: 'Admin squad',
      });
  }
  for (const match of matches) {
    const score = match.score as unknown as Score;
    if (!Array.isArray(score.lineup) || !score.lineup.length) continue;
    const league = match.name.split(' · ')[0].trim();
    const category = /\bIPL\b|Indian Premier League/i.test(league)
      ? 'IPL'
      : /international|world cup|asia cup|champions trophy|ashes|\bT20I\b|\bODI\b|test series|test matches/i.test(
            league,
          )
        ? 'NATIONAL'
        : 'OTHER';
    const competition =
      category === 'NATIONAL' ? 'International' : category === 'IPL' ? 'IPL' : league;
    for (const teamName of [match.teamA, match.teamB]) {
      // Never infer a player's team from their name or opposing lineup.
      const players = [
        ...new Set(score.lineup.filter((p) => p.team === teamName).map((p) => p.name)),
      ];
      const key = rosterKey(category, competition, teamName);
      const parsed = rosterSchema.safeParse({ category, competition, teamName, players });
      if (!result.has(key) && parsed.success)
        result.set(key, {
          ...parsed.data,
          id: 'feed-' + createHash('sha256').update(key).digest('hex').slice(0, 32),
          source: 'Latest available Sportmonks lineup',
        });
    }
  }
  return [...result.values()].sort((a, b) => a.teamName.localeCompare(b.teamName));
}
export async function validateDream(
  db: Pick<Prisma.TransactionClient, 'dreamRoster' | 'match'>,
  rosterId: string,
  players: string[],
) {
  const roster = (await dreamRosters(db)).find((r) => r.id === rosterId);
  if (!roster)
    throw new NotFoundException('Team squad is unavailable. Select a team again.');
  if (
    players.length !== 11 ||
    new Set(players).size !== 11 ||
    players.some((p) => !roster.players.includes(p))
  )
    throw new BadRequestException(
      'Select exactly eleven distinct players from the selected team.',
    );
  return {
    rosterId,
    category: roster.category,
    competition: roster.competition,
    teamName: roster.teamName,
    players,
    detail: players.join(', '),
  };
}
