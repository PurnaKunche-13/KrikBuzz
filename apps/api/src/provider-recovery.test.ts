import test from 'node:test';
import assert from 'node:assert/strict';
import { SportmonksService } from './sportmonks';
import { cricketStatus, correctStoredStatus } from './provider-status';
import { providerFailure, ProviderRequestError, retryAfterMs } from './provider-request';

process.env.SPORTMONKS_API_TOKEN = 'test-token-only';
process.env.CRICKET_DATA_MODE = 'real';
const fixture = (status: string, live = true, id = 123) => ({
  id,
  localteam_id: 1,
  visitorteam_id: 2,
  localteam: { name: 'A' },
  visitorteam: { name: 'B' },
  status,
  live,
  starting_at: new Date().toISOString(),
  runs:
    status === 'NS'
      ? []
      : [{ team_id: 1, score: 42, wickets: 1, inning: 'S1', overs: 5.2 }],
});
function service() {
  const packets: any[] = [];
  const svc: any = new SportmonksService(
    {} as any,
    {
      publish: async (p: any) => {
        packets.push(p);
        return true;
      },
    } as any,
  );
  svc.ingest = async () => {};
  svc.refreshFull = async () => {};
  return { svc, packets };
}
test('explicit not-started, postponed and final statuses override live coverage flag', () => {
  for (const state of ['NS', 'Postp.', 'Delayed', 'Toss'])
    assert.equal(cricketStatus(state, true), 'UPCOMING');
  for (const state of ['Finished', 'Aban.', 'Cancl.'])
    assert.equal(cricketStatus(state, true), 'COMPLETE');
  for (const state of [
    '1st Innings',
    '4th Innings',
    'Stump Day 2',
    'Innings Break',
    'Tea Break',
    'Int.',
  ])
    assert.equal(cricketStatus(state, false), 'LIVE');
  assert.equal(
    cricketStatus('unknown', true, new Date(Date.now() + 86400000).toISOString()),
    'UPCOMING',
  );
  const old = { source: 'sportmonks', providerState: 'NS', score: { status: 'LIVE' } };
  assert.equal((correctStoredStatus(old).score as any).status, 'UPCOMING');
  assert.equal(old.score.status, 'LIVE');
});
test('HTTP 400 recovers with core live includes and remembers them', async () => {
  const { svc, packets } = service();
  const requests: string[] = [];
  svc.request = async (path: string, p: any) => {
    requests.push(path + ' ' + p.include);
    if (p.include.includes('venue')) throw providerFailure(path, 400, 'invalid include');
    return { data: [fixture('1st Innings')] };
  };
  await svc.tickLive();
  await svc.tickLive();
  assert.equal(svc.status().health, 'connected');
  assert.equal(svc.status().liveSource, 'livescores');
  assert.equal(svc.status().liveCount, 1);
  assert.ok(packets.length);
  assert.equal(packets[0].match.score.runs, 42);
  assert.deepEqual(requests, [
    'livescores localteam,visitorteam,runs,venue,league',
    'livescores localteam,visitorteam,runs',
    'livescores localteam,visitorteam,runs',
  ]);
});
test('rejected live endpoint uses real fixture totals, does not mark upcoming as live, and avoids constant probes', async () => {
  const { svc, packets } = service();
  const requests: string[] = [];
  svc.request = async (path: string, p: any) => {
    requests.push(path);
    if (path === 'livescores') throw providerFailure(path, 400, 'No livescores found');
    if (path === 'fixtures/123')
      return {
        data: {
          ...fixture('1st Innings'),
          runs: [{ team_id: 1, score: 43, wickets: 1, inning: 'S1', overs: 5.3 }],
        },
      };
    assert.match(p['filter[starts_between]'], /^\d{4}-\d{2}-\d{2},\d{4}-\d{2}-\d{2}$/);
    return { data: [fixture('1st Innings'), fixture('NS', true, 124)] };
  };
  await svc.tickLive();
  await svc.tickLive();
  assert.equal(svc.status().health, 'connected');
  assert.equal(svc.status().liveSource, 'fixtures-fallback');
  assert.equal(svc.status().liveCount, 1);
  assert.match(svc.status().liveFallbackReason, /HTTP 400/);
  assert.equal(packets.find((p) => p.matchId === 'sm-123').match.score.runs, 42);
  assert.equal(
    packets.find((p) => p.matchId === 'sm-124').match.score.status,
    'UPCOMING',
  );
  assert.deepEqual(requests, ['livescores', 'fixtures', 'fixtures/123']);
  assert.equal(packets.filter((p) => p.matchId === 'sm-123').at(-1).match.score.runs, 43);
  assert.equal(svc.status().fallbackLane, 'fixture');
});
test('empty fallback is successful only after a real valid provider response', async () => {
  const { svc } = service();
  svc.request = async (path: string) => {
    if (path === 'livescores') throw providerFailure(path, 400, 'invalid params');
    return { data: [] };
  };
  await svc.tickLive();
  assert.equal(svc.status().liveCount, 0);
  assert.equal(svc.status().health, 'connected');
});
test('auth and rate-limit errors never trigger fallback or claim recovery', async () => {
  for (const code of [401, 403, 429]) {
    const { svc } = service();
    let n = 0;
    svc.request = async (path: string) => {
      n++;
      throw providerFailure(path, code, 'SECRET API TOKEN');
    };
    await svc.tickLive();
    await svc.tickLive();
    assert.equal(n, 1);
    assert.equal(svc.status().health, 'degraded');
    assert.equal(svc.status().lastSuccess, null);
    assert.ok(!JSON.stringify(svc.status()).includes('SECRET'));
  }
});
test('fallback pagination failure does not mark feed connected or clear earlier live data', async () => {
  const { svc } = service();
  svc.request = async (path: string) => {
    if (path === 'livescores') throw providerFailure(path, 400, 'invalid');
    return { data: [fixture('1st Innings')], meta: { pagination: { next_page: 2 } } };
  };
  await svc.tickLive();
  assert.equal(svc.status().health, 'degraded');
  assert.equal(svc.status().lastSuccess, null);
});
test('provider errors safely classify reasons and honor seconds or date retry-after', () => {
  const e = providerFailure(
    'livescores',
    400,
    'No livescores found. api_token=secret-123',
  );
  assert.ok(e instanceof ProviderRequestError);
  assert.equal(e.kind, 'no-live-data');
  assert.ok(!e.message.includes('secret'));
  assert.equal(retryAfterMs('120'), 120000);
  assert.equal(retryAfterMs(new Date(180000).toUTCString(), 0), 180000);
});
test('fallback live requests count against the global budget, not the archive allocation', () => {
  const { svc } = service();
  svc.reserve('fixtures', 'runs', true);
  assert.equal(svc.requestTimes.length, 1);
  assert.equal(svc.archiveTimes.length, 0);
  svc.reserve('fixtures/123', 'runs', false, true);
  assert.equal(svc.fullTimes.length, 1);
});

test('fixture-detail fallback keeps the headline advancing and enriches without rewinding newer scores', async () => {
  const packets: any[] = [];
  const svc: any = new SportmonksService(
    {} as any,
    {
      publish: async (p: any) => {
        packets.push(p);
        return true;
      },
    } as any,
  );
  svc.ingest = async () => {};
  svc.liveSource = 'fixtures-fallback';
  svc.activeLive.add('sm-123');
  const f = fixture('1st Innings');
  svc.signals.set('sm-123', svc.signal(f));
  let calls = 0;
  svc.request = async (
    path: string,
    params: any,
    single: boolean,
    scheduled: boolean,
    detailLane: boolean,
  ) => {
    assert.equal(path, 'fixtures/123');
    assert.equal(single, true);
    assert.equal(detailLane, true);
    calls++;
    if (params.include.includes('balls.score'))
      throw providerFailure(path, 422, 'unsupported include');
    return { data: f };
  };
  await svc.refreshFull();
  assert.equal(calls, 2);
  assert.equal(packets[0].match.score.runs, 42);
  assert.equal(svc.status().detailError, null);
});
test('HTTP 429 is respected globally and credentials never appear in public messages', async () => {
  const { svc } = service(),
    original = globalThis.fetch;
  try {
    globalThis.fetch = async () =>
      new Response('api_token=test-token-only', {
        status: 429,
        headers: { 'retry-after': '90' },
      });
    const now = Date.now();
    await assert.rejects(
      svc.request('livescores', { include: 'runs' }, false, true),
      /HTTP 429/,
    );
    assert.ok(svc.retryAfter >= now + 90000);
    assert.ok(!JSON.stringify(svc.status()).includes('test-token-only'));
  } finally {
    globalThis.fetch = original;
  }
});
test('a failed schedule refresh stays visible until a retry succeeds', async () => {
  const { svc } = service();
  svc.request = async (path: string) => {
    throw providerFailure(path, 400, 'test invalid params');
  };
  await svc.tickBackground();
  const error = svc.status().backgroundError;
  assert.match(error, /HTTP 400/);
  await svc.tickBackground();
  assert.equal(svc.status().backgroundError, error);
  svc.scheduleRetryAt = Date.now() - 1;
  svc.request = async () => ({ data: [] });
  await svc.tickBackground();
  assert.equal(svc.status().backgroundError, null);
  assert.ok(svc.status().lastScheduleSuccess);
});
test('targeted fallback rotates live fixtures without falsely dropping the others', async () => {
  const { svc, packets } = service();
  let calls: string[] = [];
  svc.request = async (path: string) => {
    calls.push(path);
    if (path === 'livescores') throw providerFailure(path, 400, 'No live matches found');
    if (path === 'fixtures')
      return {
        data: [fixture('1st Innings', true, 123), fixture('1st Innings', true, 124)],
      };
    const id = Number(path.split('/')[1]);
    return {
      data: {
        ...fixture(id === 123 ? 'Finished' : '1st Innings', id !== 123, id),
        runs: [{ team_id: 1, score: 44, wickets: 1, inning: 'S1', overs: 5.4 }],
      },
    };
  };
  await svc.tickLive();
  assert.equal(svc.activeLive.size, 2);
  await svc.tickLive();
  assert.equal(svc.activeLive.size, 1);
  assert.ok(svc.activeLive.has('sm-124'));
  await svc.tickLive();
  assert.equal(packets.filter((p) => p.matchId === 'sm-124').at(-1).match.score.runs, 44);
  assert.deepEqual(calls, ['livescores', 'fixtures', 'fixtures/123', 'fixtures/124']);
  svc.fallbackDiscoveryAt = 0;
  await svc.tickLive();
  assert.equal(calls.at(-1), 'fixtures');
});
test('first-innings toss establishes batting and bowling even before runs exist', async () => {
  const { svc, packets } = service();
  svc.request = async () => ({
    data: [
      { ...fixture('1st Innings'), runs: [], toss_won_team_id: 2, elected: 'bowling' },
    ],
  });
  await svc.tickLive();
  assert.equal(packets[0].match.score.scoreAvailable, false);
  assert.equal(packets[0].match.score.batting, 'A');
  assert.equal(packets[0].match.score.bowling, 'B');
});
test('second innings without a new runs row does not promote first innings totals', async () => {
  const { svc, packets } = service();
  svc.request = async () => ({ data: [fixture('2nd Innings')] });
  await svc.tickLive();
  const score = packets[0].match.score;
  assert.equal(score.innings, 2);
  assert.equal(score.scoreAvailable, false);
  assert.equal(score.lineage[0].runs, 42);
});
