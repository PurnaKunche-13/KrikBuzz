const db = new (require('@prisma/client').PrismaClient)();
(async () => {
  const rows = await db.ballEvent.findMany({
    where: { matchId: 'demo' },
    orderBy: { sequence: 'asc' },
  });
  const out = new Map(
    (await db.eventOutbox.findMany({ where: { matchId: 'demo' } })).map((e) => [
      e.sequence,
      e,
    ]),
  );
  const gaps = [],
    late = [],
    mismatch = [],
    intervals = [],
    completed = [];
  for (const [i, r] of rows.entries()) {
    const s = r.score;
    if (i) intervals.push(r.createdAt - rows[i - 1].createdAt);
    if (i && intervals.at(-1) > 3000) gaps.push([r.sequence, intervals.at(-1)]);
    const item = out.get(r.sequence);
    if (!item?.publishedAt || item.publishedAt - r.createdAt >= 1000)
      late.push([r.sequence, item?.publishedAt - r.createdAt]);
    if (
      s.sequence !== i + 1 ||
      r.sequence !== i + 1 ||
      s.runs !== s.batters.reduce((a, b) => a + b.runs, s.extras) ||
      s.legalBalls !== s.bowlers.reduce((a, b) => a + b.balls, 0) ||
      s.wickets !== s.bowlers.reduce((a, b) => a + b.wickets, 0)
    )
      mismatch.push(i + 1);
    if (s.status === 'COMPLETE') completed.push([s.game, s.note]);
  }
  console.log(
    JSON.stringify({
      count: rows.length,
      completed,
      gaps,
      late,
      mismatch,
      intervals,
      tracked: await db.contractAIJob.count(),
    }),
  );
})().finally(() => db.$disconnect());
