import type { FastScoreSnapshot, MatchView, Score } from '@krikbuzz/contracts';

// Keep the durable delivery cursor and full details independent of the headline lane.
function combine(detail: MatchView, headline: MatchView): MatchView {
  const h = headline.score,
    d = detail.score;
  const matching =
    d.innings === h.innings &&
    d.batting === h.batting &&
    d.runs === h.runs &&
    d.wickets === h.wickets &&
    d.legalBalls === h.legalBalls;
  const score: Score = {
    ...d,
    ...h,
    teamImages: { ...d.teamImages, ...h.teamImages },
    sequence: d.sequence,
    venue: h.venue || d.venue,
    batters: d.batters,
    bowlers: d.bowlers,
    lineup: d.lineup,
    inningsDetails: d.inningsDetails,
    detailState: d.detailState,
    detailUpdatedAt: d.detailUpdatedAt,
    detailMessage: d.detailMessage,
    lastOutcome: d.lastOutcome,
    commentary: h.commentary ?? (matching ? d.commentary : undefined),
    recentChips: h.recentChips ?? (matching ? d.recentChips : undefined),
    lastBatter: d.lastBatter,
    lastBowler: d.lastBowler,
    deliveryLabel: d.deliveryLabel,
    deliveryOutcome: d.deliveryOutcome,
    extras: matching && !h.extrasAvailable ? d.extras : h.extras,
    extrasAvailable:
      matching && !h.extrasAvailable ? d.extrasAvailable : h.extrasAvailable,
  };
  return { ...detail, ...headline, score };
}
export function mergeFast(
  current: MatchView | null,
  p: FastScoreSnapshot,
): MatchView | null {
  if (current && current.id !== p.matchId) return current;
  if (
    p.match.id !== p.matchId ||
    p.match.score.source !== 'sportmonks' ||
    p.receivedAt !== (p.match.score.sourceReceivedAt || 0)
  )
    return current;
  if (current) {
    const old = current.score.feedRevision,
      rev = p.match.score.feedRevision;
    if (old && rev ? old >= rev : (current.score.sourceReceivedAt || 0) >= p.receivedAt)
      return current;
  }
  return current ? combine(current, p.match) : p.match;
}
export function mergePersisted(
  current: MatchView | null,
  incoming: MatchView,
): MatchView {
  if (!current || current.id !== incoming.id || incoming.source !== 'sportmonks')
    return incoming;
  const old = current.score.feedRevision,
    rev = incoming.score.feedRevision;
  if (
    old && rev
      ? old > rev
      : (current.score.sourceReceivedAt || 0) > (incoming.score.sourceReceivedAt || 0)
  )
    return combine(incoming, current);
  return incoming;
}
export function detailsBehind(s: Score | undefined): boolean {
  if (!s || s.source !== 'sportmonks' || !s.scoreAvailable || !s.inningsDetails?.length)
    return false;
  const d = s.inningsDetails.find((x) => x.innings === s.innings && x.team === s.batting);
  return (
    !d ||
    d.runs !== s.runs ||
    d.wickets !== s.wickets ||
    Number(d.overs) !== Number(Math.floor(s.legalBalls / 6) + '.' + (s.legalBalls % 6))
  );
}
