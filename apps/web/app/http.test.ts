import test from 'node:test';
import assert from 'node:assert/strict';
import { readResponse } from './http';
test('legacy empty profile and no-content success do not invoke a JSON parser', async () => {
  assert.equal(await readResponse(new Response(''), '/community/profile'), null);
  assert.equal(
    await readResponse(new Response(null, { status: 204 }), '/notifications/1'),
    null,
  );
});
test('non-JSON gateway errors and missing dashboard payloads remain failures', async () => {
  await assert.rejects(
    readResponse(new Response('<html>', { status: 502 }), '/admin/overview'),
    /HTTP 502/,
  );
  await assert.rejects(
    readResponse(new Response(''), '/admin/overview'),
    /Empty response/,
  );
  await assert.rejects(
    readResponse(
      Response.json({ message: 'Forbidden' }, { status: 403 }),
      '/admin/overview',
    ),
    { status: 403, message: 'Forbidden' },
  );
});
import { apiOrigin, serverOrigin } from './origin';
test('hosted website rejects loopback and its own address as API', () => {
  const web = 'https://krikbuzz-q0wr.onrender.com';
  for (const value of [
    undefined,
    'http://localhost:4000',
    'https://127.0.0.1',
    'https://[::1]',
    'http://api.example',
    'https://u:p@api.example',
    web,
    web + '/',
    'https://api.example/matches',
  ])
    assert.equal(apiOrigin(value, true, web), '');
  assert.equal(apiOrigin(undefined, false), 'http://localhost:4000');
  assert.equal(apiOrigin('https://api.example/', true, web), 'https://api.example');
});
test('runtime API settings override a stale local build', () => {
  const before = { ...process.env };
  try {
    process.env.RENDER = 'true';
    process.env.NEXT_PUBLIC_API_URL = 'http://localhost:4000';
    process.env.API_HOST = 'api.example';
    process.env.PUBLIC_API_URL = 'https://new-api.example';
    assert.equal(serverOrigin(), 'https://new-api.example');
    delete process.env.PUBLIC_API_URL;
    assert.equal(serverOrigin(), 'https://api.example');
    delete process.env.API_HOST;
    assert.equal(serverOrigin(), '');
  } finally {
    process.env = before;
  }
});
