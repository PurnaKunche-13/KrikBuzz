// Dependency-free, read-only preflight for the combined Render service.
const arg = process.argv[2];
if (!arg) {
  console.error('Usage: node tests/deployment-check.mjs https://YOUR-SITE.onrender.com');
  process.exit(2);
}
const site = new URL(arg).origin;
let failures = 0;
function check(ok, message) {
  console.log((ok ? 'PASS ' : 'FAIL ') + message);
  if (!ok) failures++;
}
async function read(path) {
  try {
    const r = await fetch(site + path, {
      redirect: 'error',
      signal: AbortSignal.timeout(90000),
    });
    const raw = await r.text();
    let json = null;
    try {
      json = JSON.parse(raw);
    } catch {}
    return { status: r.status, raw, json };
  } catch (e) {
    return { status: 0, raw: '', json: null, error: e.message };
  }
}
const [home, admin, health, feed, matches, guard] = await Promise.all(
  [
    '/',
    '/admin',
    '/api/health',
    '/api/cricket-data/status',
    '/api/matches?compact=1',
    '/api/auth/me',
  ].map(read),
);
check(home.status === 200, 'Website responds (HTTP ' + home.status + ')');
check(home.raw.includes('data-release="0.19.3"'), 'Expected frontend release 0.19.3');
check(home.raw.includes('data-api="/api"'), 'Website uses same-origin API /api');
check(
  admin.status === 200 && admin.raw.includes('data-api="/api"'),
  'Admin page uses same-origin API',
);
check(
  health.status === 200 &&
    health.json?.status === 'ok' &&
    health.json?.release === '0.19.3' &&
    health.json?.deployment === 'combined',
  'Combined API, PostgreSQL and Redis healthy (HTTP ' + health.status + ')',
);
check(
  feed.status === 200 && feed.json?.mode === 'real',
  'Real cricket feed endpoint (HTTP ' + feed.status + ')',
);
if (feed.json?.mode === 'real') {
  check(
    feed.json.configured === true && feed.json.health === 'connected',
    'Provider connected: ' +
      String(feed.json.health) +
      (feed.json.message ? ' — ' + feed.json.message : ''),
  );
  check(
    Number.isFinite(Date.parse(feed.json.lastSuccess)) &&
      Date.now() - Date.parse(feed.json.lastSuccess) < 60000,
    'Fresh provider sync',
  );
  check(!feed.json.persistenceError, 'No feed persistence error');
  if (feed.json.liveDiscoveryComplete === false && feed.json.discoveryError)
    console.log(
      'WARNING Fixture discovery is incomplete; known-match scores can be current. ' +
        feed.json.discoveryError,
    );
  if (feed.json.liveSource === 'fixtures-fallback')
    console.log(
      'INFO Live feed uses verified fixtures fallback; dedicated livescores is being reprobed.',
    );
}
check(
  matches.status === 200 && Array.isArray(matches.json),
  'Match list API (HTTP ' + matches.status + ')',
);
if (Array.isArray(matches.json)) {
  const wrong = matches.json.filter(
    (m) =>
      m?.score?.status === 'LIVE' &&
      /^(?:NS|not started|scheduled|Postp\.?|Delayed)$/i.test(
        m.providerState || m.score.providerStatus || '',
      ),
  );
  check(
    matches.json.some((m) => m.id === 'demo' && m.source === 'demo'),
    'Canonical fallback simulator is available',
  );
  check(
    wrong.length === 0,
    'Not-started matches are not classified as live (' + wrong.length + ' mismatches)',
  );
  console.log(
    'INFO ' +
      matches.json.length +
      ' fixtures available; an empty live list can be normal between matches.',
  );
}
check(
  guard.status === 401,
  'Unauthenticated account requests rejected (HTTP ' + guard.status + ')',
);
if (!home.raw.includes('data-api="/api"') || health.status === 404)
  console.log(
    'ACTION Check the deployed commit and runtime. In Render use the root Dockerfile with no command override; a Next-only service cannot run the feed.',
  );
if (failures) {
  console.error(failures + ' deployment checks failed.');
  process.exitCode = 1;
} else
  console.log(
    'Deployment preflight passed. Run tests/site-check.mjs for WebSocket and extended API checks; test sign-in and admin with your own account.',
  );
