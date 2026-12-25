import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CommunityController } from './community';
import { AdminController } from './fans';

test('unavailable moderation saves pending content privately and admin can publish it', async () => {
  const original = global.fetch;
  global.fetch = (async () =>
    new Response('unavailable', { status: 503 })) as typeof fetch;
  const rows: any[] = [];
  const audit: any[] = [];
  const matches = (row: any, where: any) =>
    Object.entries(where).every(([key, value]: [string, any]) =>
      value && typeof value === 'object'
        ? value.in
          ? value.in.includes(row[key])
          : row[key] !== value.not
        : row[key] === value,
    );
  const db: any = {
    communityItem: {
      create: async ({ data }: any) => {
        const row = { id: 'post-' + rows.length, createdAt: new Date(), ...data };
        rows.push(row);
        return row;
      },
      findMany: async ({ where }: any) => rows.filter((row) => matches(row, where)),
      updateMany: async ({ where, data }: any) => {
        const found = rows.filter((row) => matches(row, where));
        found.forEach((row) => Object.assign(row, data));
        return { count: found.length };
      },
    },
    audit: { create: async ({ data }: any) => audit.push(data) },
    $transaction: async (fn: any) => fn(db),
  };
  const author: any = { user: { id: 'author', name: 'Fan' } };
  const other: any = { user: { id: 'other', name: 'Other fan' } };
  const admin: any = { user: { id: 'admin', role: 'ADMIN' } };
  try {
    const community = new CommunityController(db, {} as any);
    const reviewer = new AdminController(db);
    const post = await community.create(author, {
      kind: 'post',
      title: 'CSK',
      detail: 'Great commentary',
    });
    assert.equal(post.moderationStatus, 'PENDING');
    assert.deepEqual(await community.items('post'), []);
    assert.equal((await community.pending(author, 'post')).length, 1);
    assert.deepEqual(await community.pending(other, 'post'), []);
    await reviewer.reviewCommunity(post.id, admin, { status: 'APPROVED' });
    assert.equal((await community.items('post')).length, 1);
    assert.deepEqual(await community.pending(author, 'post'), []);
    assert.equal(audit[0].actorId, 'admin');
    await assert.rejects(
      reviewer.reviewCommunity(post.id, admin, { status: 'REJECTED' }),
    );
  } finally {
    global.fetch = original;
  }
});
