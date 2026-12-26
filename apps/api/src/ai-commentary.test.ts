import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CommentaryWorker } from './ai-commentary';
import { advance, initialScore, MAX_BALLS } from './engine';

test('durable commentary job retries invalid model response and completes once with 3 summary highlights', async (t) => {
  let score = initialScore('demo', 'A', 'B');
  for (let i = 0; i < MAX_BALLS; i++) score = advance(score, 'DOT', 'A', 'B');
  const event = {
    id: 'e',
    matchId: 'demo',
    sequence: score.sequence,
    outcome: 'DOT',
    score,
  };
  const job: any = {
    eventId: 'e',
    matchId: 'demo',
    sequence: score.sequence,
    attempts: 0,
    completedAt: null,
    leaseUntil: null,
    nextAttemptAt: new Date(0),
  };
  const stored: any[] = [],
    published: any[] = [];
  const db: any = {
    $executeRaw: async () => 1,
    contractAIJob: {
      findMany: async () => (job.completedAt ? [] : [{ ...job }]),
      updateMany: async ({ data }: any) => {
        if (data.attempts) job.attempts++;
        const { attempts, ...rest } = data;
        Object.assign(job, rest);
        return { count: 1 };
      },
    },
    ballEvent: { findUniqueOrThrow: async () => event },
    aICommentary: {
      upsert: async ({ create }: any) => {
        stored.push(create);
      },
    },
  };
  db.$transaction = async (fn: any) => fn(db);
  const prev = process.env.AI_API_KEY;
  process.env.AI_API_KEY = 'unit-test';
  t.after(() => {
    if (prev === undefined) delete process.env.AI_API_KEY;
    else process.env.AI_API_KEY = prev;
  });
  let fail = true;
  t.mock.method(globalThis, 'fetch', async (_url: any, options: any) => {
    const body = JSON.parse(options.body);
    const result = fail
      ? 'Invented 300 runs'
      : body.messages[0].content.includes('three grounded')
        ? '012'
        : '0';
    return new Response(JSON.stringify({ choices: [{ message: { content: result } }] }), {
      status: 200,
    });
  });
  const worker = new CommentaryWorker(db, {
    publishMatch: async (_id: string, p: any) => published.push(p),
  } as any);
  await worker.tick();
  assert.equal(job.completedAt, null);
  assert.equal(job.attempts, 1);
  assert.equal(job.leaseUntil, null);
  assert.ok(job.nextAttemptAt > Date.now());
  fail = false;
  job.nextAttemptAt = new Date(0);
  await worker.tick();
  assert.ok(job.completedAt);
  assert.equal(stored.length, 1);
  assert.equal(job.summary.highlights.length, 3);
  assert.equal(published.length, 2);
  await worker.tick();
  assert.equal(stored.length, 1);
  assert.equal(published.length, 2);
});
