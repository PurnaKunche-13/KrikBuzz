import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moderateCommunity } from './community-moderation';

test('community moderation routes custom AI keys to their own provider and queues outages', async () => {
  const keys = ['AI_API_KEY', 'AI_API_URL', 'AI_MODERATION_API_KEY', 'AI_MODERATION_URL'];
  const old = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  const originalFetch = global.fetch;
  try {
    keys.forEach((k) => delete process.env[k]);
    assert.equal(await moderateCommunity('Great cricket match'), 'PENDING');
    await assert.rejects(moderateCommunity('kill yourself'), /did not pass/);
    process.env.AI_API_KEY = 'test-custom-key';
    process.env.AI_API_URL = 'https://example.test/v1/chat/completions';
    global.fetch = (async (url, init) => {
      assert.equal(url, process.env.AI_API_URL);
      assert.equal(
        (init?.headers as Record<string, string>).Authorization,
        'Bearer test-custom-key',
      );
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'ALLOW' } }] }),
      );
    }) as typeof fetch;
    assert.equal(await moderateCommunity('The legend is giving commentary'), 'APPROVED');
    global.fetch = (async () =>
      new Response('Unavailable', { status: 400 })) as typeof fetch;
    assert.equal(await moderateCommunity('Great cricket match'), 'PENDING');
    process.env.AI_API_URL = 'https://api.openai.com/v1/chat/completions';
    global.fetch = (async () =>
      new Response(JSON.stringify({ results: [{ flagged: false }] }))) as typeof fetch;
    assert.equal(await moderateCommunity('Great cricket match'), 'APPROVED');
    global.fetch = (async () =>
      new Response(JSON.stringify({ results: [{ flagged: true }] }))) as typeof fetch;
    await assert.rejects(moderateCommunity('Example flagged text'), /did not pass/);
    global.fetch = (async () =>
      new Response(JSON.stringify({ results: [] }))) as typeof fetch;
    assert.equal(await moderateCommunity('Great cricket match'), 'PENDING');
  } finally {
    global.fetch = originalFetch;
    for (const key of keys) {
      if (old[key] === undefined) delete process.env[key];
      else process.env[key] = old[key];
    }
  }
});
