import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthService } from './auth';
import { hashEmailPassword } from './email-auth';
const verified = {
  id: 'google-uuid',
  email: 'fan@example.test',
  email_confirmed_at: '2026-01-01',
  identities: [
    {
      provider: 'google',
      identity_data: { email: 'fan@example.test', email_verified: true },
    },
  ],
};
const existing = {
  id: 'fan-1',
  email: verified.email,
  name: 'Fan',
  role: 'FAN',
  points: 12,
  suspended: false,
};
function setup(t: any, user: any = existing, identity: any = verified, admins = '') {
  const env = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY,
    ADMIN_EMAILS: process.env.ADMIN_EMAILS,
  };
  Object.assign(process.env, {
    SUPABASE_URL: 'https://test.invalid',
    SUPABASE_PUBLISHABLE_KEY: 'test-key',
    ADMIN_EMAILS: admins,
  });
  t.after(() => {
    for (const [k, v] of Object.entries(env)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
  const verify = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(JSON.stringify(identity), { status: 200 }),
  );
  const find = t.mock.fn(async () => user),
    update = t.mock.fn(async ({ data }: any) => ({ ...user, ...data })),
    upsert = t.mock.fn(async () => {
      throw new Error('Unexpected write');
    });
  return {
    auth: new AuthService({ user: { findUnique: find, update, upsert } } as any),
    verify,
    find,
    update,
    upsert,
  };
}
test('returning verified fan uses one database lookup and no write', async (t) => {
  const x = setup(t);
  const actual = await x.auth.authenticate('Bearer test');
  assert.equal(actual.id, existing.id);
  assert.equal(x.verify.mock.callCount(), 1);
  assert.equal(x.find.mock.callCount(), 1);
  assert.equal(x.update.mock.callCount(), 0);
  assert.equal(x.upsert.mock.callCount(), 0);
});
test('administrator removal updates the stored role rather than trusting it', async (t) => {
  const x = setup(t, { ...existing, role: 'ADMIN' });
  assert.equal((await x.auth.authenticate('Bearer test')).role, 'FAN');
  assert.equal(x.update.mock.callCount(), 1);
});
test('suspended user is rejected even after Google verification', async (t) => {
  const x = setup(t, { ...existing, suspended: true });
  await assert.rejects(x.auth.authenticate('Bearer test'), /Account suspended/);
  assert.equal(x.update.mock.callCount(), 0);
});
test('allowlisted email without matching verified Google identity is not an administrator', async (t) => {
  const x = setup(
    t,
    existing,
    {
      ...verified,
      identities: [
        {
          provider: 'google',
          identity_data: { email: verified.email, email_verified: false },
        },
      ],
    },
    verified.email,
  );
  assert.equal((await x.auth.authenticate('Bearer test')).role, 'FAN');
});
test('allowlisted verified Google email is promoted on next request', async (t) => {
  const x = setup(t, existing, verified, '  FAN@EXAMPLE.TEST  ');
  assert.equal((await x.auth.authenticate('Bearer test')).role, 'ADMIN');
  assert.equal(x.update.mock.callCount(), 1);
});
test('explicitly configured Supabase UUID can authorize a confirmed account with missing provider verification metadata', async (t) => {
  const prior = process.env.ADMIN_USER_IDS;
  const subject = 'ace27aa1-2d67-4dcf-922f-71976d2806bf';
  process.env.ADMIN_USER_IDS = subject;
  t.after(() => {
    if (prior === undefined) delete process.env.ADMIN_USER_IDS;
    else process.env.ADMIN_USER_IDS = prior;
  });
  const x = setup(
    t,
    existing,
    {
      ...verified,
      id: subject,
      identities: [{ provider: 'google', identity_data: { email: verified.email } }],
    },
    '',
  );
  const result = await x.auth.authenticate('Bearer test');
  assert.equal(result.role, 'ADMIN');
  assert.equal(result.adminAccess.reason, 'SUBJECT_ALLOWED');
});
test('configured subject does not bypass confirmed Google account requirement', async (t) => {
  const prior = process.env.ADMIN_USER_IDS;
  const subject = 'ace27aa1-2d67-4dcf-922f-71976d2806bf';
  process.env.ADMIN_USER_IDS = subject;
  t.after(() => {
    if (prior === undefined) delete process.env.ADMIN_USER_IDS;
    else process.env.ADMIN_USER_IDS = prior;
  });
  const x = setup(t, existing, { ...verified, id: subject, identities: [] }, '');
  await assert.rejects(
    x.auth.authenticate('Bearer test'),
    /Verified Google sign-in required/,
  );
});

test('administrator-only email login rejects valid fan credentials without creating an admin session', async (t) => {
  const prior = process.env.AUTH_JWT_SECRET;
  const mode = process.env.CRICKET_DATA_MODE;
  process.env.AUTH_JWT_SECRET =
    'temporary-test-signing-secret-with-more-than-32-characters';
  process.env.CRICKET_DATA_MODE = 'demo';
  t.after(() => {
    if (prior === undefined) delete process.env.AUTH_JWT_SECRET;
    else process.env.AUTH_JWT_SECRET = prior;
    if (mode === undefined) delete process.env.CRICKET_DATA_MODE;
    else process.env.CRICKET_DATA_MODE = mode;
  });
  const password = 'test-only-password';
  const hash = await hashEmailPassword(password);
  const row = {
    ...existing,
    passwordHash: hash,
    authSubject: null,
  };
  const auth = new AuthService({
    user: { findUnique: async () => row },
  } as any);
  await assert.rejects(
    auth.login({ email: row.email, password, adminOnly: true }),
    /Administrator access required/,
  );
  assert.equal((await auth.login({ email: row.email, password })).user.role, 'FAN');
  row.role = 'ADMIN';
  const signedIn = await auth.login({ email: row.email, password, adminOnly: true });
  assert.equal(signedIn.user.role, 'ADMIN');
  assert.equal((await auth.authenticate('Bearer ' + signedIn.token)).role, 'ADMIN');
  row.suspended = true;
  await assert.rejects(
    auth.login({ email: row.email, password, adminOnly: true }),
    /Account suspended/,
  );
  await assert.rejects(
    auth.authenticate('Bearer ' + signedIn.token),
    /Account suspended/,
  );
});
