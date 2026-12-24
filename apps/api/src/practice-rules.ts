import { createHash } from 'node:crypto';
import { predictionPoints, OUTCOMES } from './engine';
import { WRONG_PREDICTION_PENALTY } from './points';
import type { Outcome, Score } from '@krikbuzz/contracts';
export type ObservedDelivery = { id: string; outcome: Outcome; legal: boolean };
export const prefixKey = (ids: string[]) =>
  createHash('sha256').update(JSON.stringify(ids)).digest('hex');
export function validDeliveries(rows: ObservedDelivery[], legalBalls: number) {
  return (
    rows.every((r) => r.id && typeof r.legal === 'boolean') &&
    new Set(rows.map((r) => r.id)).size === rows.length &&
    rows.filter((r) => r.legal).length === legalBalls
  );
}
export function practiceActive(score: Score) {
  return (
    score.status === 'LIVE' &&
    score.scoreAvailable !== false &&
    score.wickets < 10 &&
    /^(?:[1-4](?:st|nd|rd|th) innings?|in progress|live|super over)$/i.test(
      (score.providerStatus || '').trim(),
    )
  );
}
export function practiceResult(
  p: { anchorKey: string; anchorCount: number; outcome: string },
  rows: ObservedDelivery[],
) {
  if (rows.length < p.anchorCount) return null; // a truncated snapshot is not proof of a result
  if (prefixKey(rows.slice(0, p.anchorCount).map((r) => r.id)) !== p.anchorKey)
    return { status: 'VOID', actual: 'VOID', points: 0, targetBallId: null };
  const target = rows[p.anchorCount + 2];
  if (!target) return null;
  if (!OUTCOMES.includes(target.outcome as (typeof OUTCOMES)[number]))
    return { status: 'VOID', actual: 'VOID', points: 0, targetBallId: target.id };
  return {
    status: p.outcome === target.outcome ? 'CORRECT' : 'INCORRECT',
    actual: target.outcome,
    points:
      p.outcome === target.outcome
        ? predictionPoints(p.outcome as Outcome, target.outcome)
        : -WRONG_PREDICTION_PENALTY,
    targetBallId: target.id,
  };
}
