import test from 'node:test';
import assert from 'node:assert/strict';
import { SportmonksService } from './sportmonks';
const f = (runs: number) => ({
  id: 99,
  localteam_id: 1,
  visitorteam_id: 2,
  localteam: { name: 'A' },
  visitorteam: { name: 'B' },
  status: '1st Innings',
  live: true,
  runs: [{ team_id: 1, score: runs, wickets: 2, inning: 1, overs: 10.1 }],
});
test('headline continues while a detail request hangs and ignores its stale answer', async () => {
  const seen: number[] = [],
    fields: string[] = [];
  let resolve!: (a: any) => void;
  const wait = new Promise((r) => (resolve = r));
  const svc: any = new SportmonksService(
    {} as any,
    {
      publish: async (p: any) => {
        seen.push(p.match.score.runs);
        return true;
      },
    } as any,
  );
  svc.ingest = async () => {};
  let runs = 60;
  svc.request = async (_: string, q: any) => {
    fields.push(q.include);
    return q.include.includes('balls.score') ? wait : { data: [f(runs)] };
  };
  await svc.tickLive();
  assert.deepEqual(seen, [60]);
  assert.ok(!fields[0].includes('balls'));
  assert.ok(fields[1].includes('balls.score'));
  runs = 64;
  await svc.tickLive();
  assert.deepEqual(seen, [60, 64]);
  resolve({ data: [f(60)] });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(seen, [60, 64]);
  assert.equal(svc.dirty, true);
});
test('background calls cannot spend the live reservation', () => {
  const svc: any = new SportmonksService({} as any, {} as any);
  const a = svc.status();
  assert.equal(a.archiveQuota + a.detailQuota + a.liveRequestsPerHour, a.hourlyBudget);
  for (let i = 0; i < a.archiveQuota; i++) svc.reserve('fixtures', '');
  assert.throws(() => svc.reserve('fixtures', ''), /budget/);
  assert.doesNotThrow(() => svc.reserve('livescores', '', true));
});
