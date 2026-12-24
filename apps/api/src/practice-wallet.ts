import type { Prisma } from '@prisma/client';
import { clampedDelta } from './points';

export type PracticeEntry = { id: string; status: string; points: number | null };
export type PracticeWallet = {
  available: number;
  earned: number;
  deducted: number;
  correct: number;
  incorrect: number;
  voided: number;
  settled: number;
};
export type AppliedPractice = {
  appliedPoints: number | null;
  balanceAfter: number | null;
  nominalPoints: number | null;
};
// Rows are ordered by first settlement, creation time, then immutable ID. A result
// is the authoritative single entry; replays cannot create a second credit.
// A correction updates that entry and deterministically recalculates later balances.
export function computePracticeWallet(rows: PracticeEntry[]) {
  const wallet: PracticeWallet = {
    available: 0,
    earned: 0,
    deducted: 0,
    correct: 0,
    incorrect: 0,
    voided: 0,
    settled: 0,
  };
  const applied = new Map<string, AppliedPractice>();
  for (const row of rows) {
    if (row.points === null || !['CORRECT', 'INCORRECT', 'VOID'].includes(row.status))
      continue;
    const nominal = row.status === 'VOID' ? 0 : row.points;
    const delta = clampedDelta(wallet.available, nominal);
    wallet.available += delta;
    wallet.earned += Math.max(0, delta);
    wallet.deducted += Math.max(0, -delta);
    wallet.settled++;
    if (row.status === 'CORRECT') wallet.correct++;
    else if (row.status === 'INCORRECT') wallet.incorrect++;
    else wallet.voided++;
    applied.set(row.id, {
      appliedPoints: delta,
      balanceAfter: wallet.available,
      nominalPoints: nominal,
    });
  }
  return { wallet, applied };
}
type PracticeTx = Pick<Prisma.TransactionClient, 'practicePrediction'>;
export async function readPracticeWallet(tx: PracticeTx, userId: string) {
  // Indexed, account-specific read; never reads all users or trusts client totals.
  const rows = await tx.practicePrediction.findMany({
    where: { userId, settledAt: { not: null }, points: { not: null } },
    orderBy: [{ settledAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, status: true, points: true },
  });
  return computePracticeWallet(rows);
}
export function decoratePractice<T extends PracticeEntry>(
  row: T,
  applied: Map<string, AppliedPractice>,
) {
  return {
    ...row,
    ...(applied.get(row.id) || {
      appliedPoints: null,
      balanceAfter: null,
      nominalPoints: null,
    }),
  };
}
