import type { Score } from '@krikbuzz/contracts';
import { MAX_BALLS } from './engine';
export const buckets = ['0-5', '6-10', '11+'] as const;
export type Bucket = (typeof buckets)[number];
export function bucketFor(runs: number): Bucket {
  return runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+';
}
export function bucketPoints(pick: string, actual: Bucket) {
  const i = buckets.indexOf(pick as Bucket),
    j = buckets.indexOf(actual);
  return i < 0 ? 0 : i === j ? 10 : Math.abs(i - j) === 1 ? 3 : 0;
}
export function nextOver(s: Score) {
  let game = s.game,
    innings = s.innings,
    balls = s.legalBalls,
    deliveries = s.overDeliveries ?? balls % 6;
  if (s.status === 'COMPLETE') {
    game++;
    innings = 1;
    balls = 0;
    deliveries = 0;
  } else if (innings === 1 && (balls >= MAX_BALLS || s.wickets >= 10)) {
    innings = 2;
    balls = 0;
    deliveries = 0;
  }
  return {
    game,
    innings,
    over: Math.floor(balls / 6) + 1,
    open: balls % 6 === 0 && deliveries === 0,
  };
}
// Fans may enter the following over during the preceding over. The settled
// state and the match row lock, not a delayed feed or client timer, close it.
export function predictionMarket(s: Score) {
  const next = nextOver(s);
  if (next.open) return { ...next, startsNextDelivery: true };
  if (next.over < MAX_BALLS / 6)
    return { ...next, over: next.over + 1, open: true, startsNextDelivery: false };
  return { ...next, startsNextDelivery: false };
}
export function wireBall(event: any) {
  const s = event.score as Score;
  return {
    ...event,
    type: 'ball',
    seq: event.sequence,
    innings: s.innings,
    runs: s.runs,
    wickets: s.wickets,
    overs: Math.floor(s.legalBalls / 6) + '.' + (s.legalBalls % 6),
    runRate: s.legalBalls ? Number(((s.runs * 6) / s.legalBalls).toFixed(2)) : 0,
    commentary: s.commentary ?? null,
    target: s.target,
    requiredRunRate:
      s.target != null && s.source !== 'sportmonks' && s.legalBalls < MAX_BALLS
        ? Number(
            ((Math.max(0, s.target - s.runs) * 6) / (MAX_BALLS - s.legalBalls)).toFixed(
              2,
            ),
          )
        : null,
  };
}
