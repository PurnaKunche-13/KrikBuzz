import type { Score } from '@krikbuzz/contracts';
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
  };
}

export { nextOver, upcomingOver } from '@krikbuzz/contracts/simulation';
