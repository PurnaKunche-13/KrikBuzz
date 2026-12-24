import type { Prisma } from '@prisma/client';
import type { Outcome } from '@krikbuzz/contracts';
import { predictionPoints, OUTCOMES } from './engine';
import { lockUser } from './db';
import { clampedDelta, WRONG_PREDICTION_PENALTY } from './points';
// Caller must hold the match row lock and execute within a database transaction.
export async function settleDelivery(
  tx: Prisma.TransactionClient,
  matchId: string,
  sequence: number,
  actual: Outcome,
) {
  if (!OUTCOMES.includes(actual as (typeof OUTCOMES)[number])) return 0;
  const pending = await tx.prediction.findMany({
    where: { matchId, sequence, points: null },
    orderBy: { userId: 'asc' },
  });
  let settled = 0;
  for (const p of pending) {
    await lockUser(tx, p.userId);
    const user = await tx.user.findUniqueOrThrow({
      where: { id: p.userId },
      select: { points: true },
    });
    const delta = clampedDelta(
      user.points,
      p.outcome === actual
        ? predictionPoints(p.outcome as Outcome, actual)
        : -WRONG_PREDICTION_PENALTY,
    );
    const claim = await tx.prediction.updateMany({
      where: { id: p.id, points: null },
      data: { actual, points: delta },
    });
    if (claim.count !== 1) continue;
    await tx.ledger.create({
      data: {
        userId: p.userId,
        kind: 'PREDICTION',
        reference: 'prediction:' + p.id,
        delta,
      },
    });
    await tx.user.update({
      where: { id: p.userId },
      data: { points: { increment: delta } },
    });
    settled++;
  }
  return settled;
}
