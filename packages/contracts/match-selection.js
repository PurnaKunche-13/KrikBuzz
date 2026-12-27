const FRESH_MS = 90000;

function isFreshLive(match, now = Date.now()) {
  if (!match || match.source !== 'sportmonks' || match.paused || match.completedAt)
    return false;
  const s = match.score;
  if (!s || s.status !== 'LIVE' || s.scoreAvailable === false) return false;
  if (
    /^(?:ns|not started|scheduled|pending|fixture|postp\.?|postponed|delayed|toss|finished|completed|abandoned|cancelled)$/i.test(
      String(match.providerState || s.providerStatus || '').trim(),
    )
  )
    return false;
  const at = Math.max(
    Number(s.sourceReceivedAt) || 0,
    Date.parse(match.lastSyncedAt || '') || 0,
  );
  return at > 0 && now - at <= FRESH_MS && at <= now + 5000;
}

function preferredMatch(rows, current, now = Date.now()) {
  const live = rows.filter((m) => isFreshLive(m, now));
  if (live.length) return live.find((m) => m.id === current) || live[0];
  return rows.find((m) => m.id === 'demo' && m.source === 'demo');
}

module.exports = { FRESH_MS, isFreshLive, preferredMatch };
