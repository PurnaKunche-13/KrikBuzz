import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mergeChatRows,
  replaceLatestChat,
  chatDay,
  type ChatMessage,
} from './chat-model';
function row(id: string, minute: number): ChatMessage {
  return {
    id,
    ownerId: 'fan',
    ownerName: 'Fan',
    body: { title: id },
    createdAt: new Date(Date.UTC(2026, 11, 25, 8, minute)).toISOString(),
  };
}
test('conversation pages merge in stable chronological order without duplicates', () => {
  const previous = [row('c', 2), row('a', 0), row('b', 1)];
  const refreshed = [row('b', 1), row('d', 2)];
  assert.deepEqual(
    mergeChatRows(previous, refreshed).map((r) => r.id),
    ['a', 'b', 'c', 'd'],
  );
});
test('latest page preserves paginated history but removes deleted messages in the current window', () => {
  const prev = [row('old', 0), row('a', 1), row('deleted', 2), row('b', 3)];
  const later = [row('a', 1), row('b', 3), row('new', 4)];
  assert.deepEqual(
    replaceLatestChat(prev, later, true).map((r) => r.id),
    ['old', 'a', 'b', 'new'],
  );
  assert.deepEqual(
    replaceLatestChat(prev, later, false).map((r) => r.id),
    ['a', 'b', 'new'],
  );
  assert.deepEqual(replaceLatestChat(prev, [], false), []);
});
test('date separators recognize today using the viewer local date', () => {
  const local = new Date(2026, 11, 25, 10);
  assert.equal(chatDay(local.toISOString(), local), 'Today');
  assert.notEqual(chatDay(new Date(2026, 11, 24, 10).toISOString(), local), 'Today');
});
