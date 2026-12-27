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

function localAdminSetup(t: any, initial: any = null) {
  const env = {
    AUTH_ADMIN_EMAIL: '  OWNER@EXAMPLE.TEST  ',
    AUTH_ADMIN_PASSWORD: 'first-test-admin-password',
    AUTH_JWT_SECRET: 'local-admin-test-secret-with-more-than-32-characters',
    CRICKET_DATA_MODE: 'demo',
  };
  const original = Object.fromEntries(
    Object.keys(env).map((key) => [key, process.env[key]]),
  );
  Object.assign(process.env, env);
  t.after(() => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  let row = initial;
  const matches = (where: any) =>
    row && Object.entries(where).every(([key, value]) => row[key] === value);
  const findUnique = t.mock.fn(async ({ where }: any) =>
    matches(where) ? { ...row } : null,
  );
  const create = t.mock.fn(async ({ data }: any) => {
    if (row) throw Object.assign(new Error('duplicate'), { code: 'P2002' });
    row = {
      id: 'configured-admin',
      points: 0,
      suspended: false,
      authSubject: null,
      ...data,
    };
    return { ...row };
  });
  const updateMany = t.mock.fn(async ({ where, data }: any) => {
    if (!matches(where)) return { count: 0 };
    row = { ...row, ...data };
    return { count: 1 };
  });
  return {
    auth: new AuthService({ user: { findUnique, create, updateMany } } as any),
    get row() {
      return row;
    },
    create,
    updateMany,
    credentials: {
      email: 'owner@example.test',
      password: env.AUTH_ADMIN_PASSWORD,
      adminOnly: true,
    },
  };
}

test('configured admin is provisioned, login works, and repeated startup does not reset the hash', async (t) => {
  const x = localAdminSetup(t);
  assert.equal(await x.auth.provisionAdmin(), 'created');
  const hash = x.row.passwordHash;
  assert.equal(await x.auth.provisionAdmin(), 'ready');
  assert.equal(x.row.passwordHash, hash);
  assert.equal(x.create.mock.callCount(), 1);
  assert.equal(x.updateMany.mock.callCount(), 0);
  const login = await x.auth.login(x.credentials);
  assert.equal(login.user.role, 'ADMIN');
  assert.equal((await x.auth.authenticate('Bearer ' + login.token)).role, 'ADMIN');
});

test('configured password changes update only the local admin hash and revoke its old sessions', async (t) => {
  const x = localAdminSetup(t, {
    id: 'existing-owner',
    email: 'owner@example.test',
    name: 'Existing admin',
    authSubject: null,
    role: 'ADMIN',
    suspended: false,
    points: 99,
    passwordHash: await hashEmailPassword('old-test-admin-password'),
  });
  const old = await x.auth.login({
    ...x.credentials,
    password: 'old-test-admin-password',
  });
  assert.equal(await x.auth.provisionAdmin(), 'password synchronized');
  assert.equal(x.row.id, 'existing-owner');
  assert.equal(x.row.points, 99);
  assert.equal(x.row.name, 'Existing admin');
  assert.equal(x.updateMany.mock.callCount(), 1);
  assert.equal(await x.auth.provisionAdmin(), 'ready');
  await assert.rejects(
    x.auth.login({ ...x.credentials, password: 'old-test-admin-password' }),
    /Invalid email or password/,
  );
  await assert.rejects(x.auth.authenticate('Bearer ' + old.token), /session expired/);
  const next = await x.auth.login(x.credentials);
  assert.equal((await x.auth.authenticate('Bearer ' + next.token)).role, 'ADMIN');
});

for (const [name, patch] of [
  ['fan', { role: 'FAN' }],
  ['Google account', { authSubject: 'google-user' }],
  ['suspended administrator', { suspended: true }],
] as const) {
  test('environment provisioning cannot overwrite a ' + name, async (t) => {
    const hash = await hashEmailPassword('existing-account-password');
    const x = localAdminSetup(t, {
      id: 'existing',
      email: 'owner@example.test',
      role: 'ADMIN',
      authSubject: null,
      suspended: false,
      passwordHash: hash,
      ...patch,
    });
    await assert.rejects(x.auth.provisionAdmin(), /fan or Google account|suspended/);
    assert.equal(x.row.passwordHash, hash);
    assert.equal(x.updateMany.mock.callCount(), 0);
    assert.equal(x.create.mock.callCount(), 0);
  });
}

test('partial admin environment and missing JWT secret fail before generating an account', async (t) => {
  const x = localAdminSetup(t);
  delete process.env.AUTH_ADMIN_PASSWORD;
  await assert.rejects(x.auth.provisionAdmin(), /Configure both/);
  process.env.AUTH_ADMIN_PASSWORD = x.credentials.password;
  delete process.env.AUTH_JWT_SECRET;
  await assert.rejects(x.auth.provisionAdmin(), /AUTH_JWT_SECRET/);
  assert.equal(x.create.mock.callCount(), 0);
});
