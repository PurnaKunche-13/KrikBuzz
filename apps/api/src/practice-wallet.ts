import type { Prisma } from '@prisma/client';
import { clampedDelta } from './points';

export type PracticeEntry = {
  id: string;
  status: string;
  points: number | null;
  settledAt?: Date | null;
};
export type PracticeDebit = { id: string; delta: number; createdAt: Date; kind?: string };
export type PracticeWallet = {
  redeemed: number;
  clubSpent: number;
  correctionOffset: number;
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
export function computePracticeWallet(
  rows: PracticeEntry[],
  debits: PracticeDebit[] = [],
) {
  const wallet: PracticeWallet = {
    available: 0,
    redeemed: 0,
    clubSpent: 0,
    correctionOffset: 0,
    earned: 0,
    deducted: 0,
    correct: 0,
    incorrect: 0,
    voided: 0,
    settled: 0,
  };
  const applied = new Map<string, AppliedPractice>();
  let balance = 0;
  let nextDebit = 0;
  const spend = (debit: PracticeDebit) => {
    if (debit.kind === 'PRACTICE_DREAM_AWARD') {
      if (debit.delta > 0) {
        balance += debit.delta;
        wallet.earned += debit.delta;
      }
      return;
    }
    if (debit.delta >= 0) return;
    balance += debit.delta;
    if (debit.kind === 'PRACTICE_CLUB_CREATION') wallet.clubSpent -= debit.delta;
    else wallet.redeemed -= debit.delta;
  };
  for (const row of rows) {
    while (
      nextDebit < debits.length &&
      row.settledAt &&
      debits[nextDebit].createdAt < row.settledAt
    ) {
      spend(debits[nextDebit++]);
    }
    if (row.points === null || !['CORRECT', 'INCORRECT', 'VOID'].includes(row.status))
      continue;
    const nominal = row.status === 'VOID' ? 0 : row.points;
    const delta = clampedDelta(Math.max(0, balance), nominal);
    balance += delta;
    wallet.available = Math.max(0, balance);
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
  while (nextDebit < debits.length) spend(debits[nextDebit++]);
  wallet.available = Math.max(0, balance);
  wallet.correctionOffset = Math.max(0, -balance);
  return { wallet, applied };
}
type PracticeTx = Pick<Prisma.TransactionClient, 'practicePrediction' | 'ledger'>;
export async function readPracticeWallet(tx: PracticeTx, userId: string) {
  // Indexed, account-specific read; never reads all users or trusts client totals.
  const rows = await tx.practicePrediction.findMany({
    where: { userId, settledAt: { not: null }, points: { not: null } },
    orderBy: [{ settledAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, status: true, points: true, settledAt: true },
  });
  const debits = await tx.ledger.findMany({
    where: {
      userId,
      kind: {
        in: ['PRACTICE_REDEMPTION', 'PRACTICE_CLUB_CREATION', 'PRACTICE_DREAM_AWARD'],
      },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, delta: true, createdAt: true, kind: true },
  });
  return computePracticeWallet(rows, debits);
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
