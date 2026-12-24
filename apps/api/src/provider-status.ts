import type { Score } from '@krikbuzz/contracts';
// Explicit match status is stronger evidence than the provider's coverage/live flag.
// Sportmonks can set live=true on an upcoming fixture that will receive live coverage.
export function cricketStatus(
  status: unknown,
  live: unknown,
  startsAt?: unknown,
  now = Date.now(),
): Score['status'] {
  const s = String(status ?? '')
    .trim()
    .toLowerCase();
  if (
    /^(?:finished|completed|abandon(?:ed)?|aban\.?|cancel(?:led|ed)?|cancl\.?|no result|washout|drawn|tied|walkover)$/.test(
      s,
    )
  )
    return 'COMPLETE';
  if (
    /^(?:ns|not started|scheduled|pending|fixture|postp\.?|postponed|delayed|toss)$/.test(
      s,
    )
  )
    return 'UPCOMING';
  if (
    /^(?:[1-4](?:st|nd|rd|th) innings?|stumps? day \d+|innings break|tea break|lunch|dinner|int\.?|interrupted|in progress|live|super over)$/.test(
      s,
    )
  )
    return 'LIVE';
  const start = startsAt ? new Date(String(startsAt)).getTime() : NaN;
  if (Number.isFinite(start) && start > now) return 'UPCOMING';
  // Unknown status stays unknown unless the provider actually asserts live coverage
  // for a match whose scheduled start has passed.
  return live === true || live === 1 || live === '1' || live === 'true'
    ? 'LIVE'
    : 'UNKNOWN';
}
// Correct previous releases' stored "LIVE / NS" rows on read, without altering
// historical deliveries or inventing new data. The next normal import persists it.
export function correctStoredStatus<
  T extends {
    source: string;
    providerState?: string | null;
    startsAt?: Date | string | null;
    score: unknown;
  },
>(m: T): T {
  if (m.source !== 'sportmonks' || !m.score || typeof m.score !== 'object') return m;
  const score = m.score as Score;
  const status = cricketStatus(
    m.providerState || score.providerStatus,
    score.status === 'LIVE',
    m.startsAt,
  );
  return status === 'UNKNOWN' || status === score.status
    ? m
    : { ...m, score: { ...score, status } };
}
