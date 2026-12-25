export type ChatMessage = {
  id: string;
  ownerId: string;
  ownerName: string;
  body: { title: string; detail?: string };
  createdAt: string;
  moderationStatus?: 'APPROVED' | 'PENDING' | 'REJECTED';
};
export type ChatRoom = {
  id: string;
  title: string;
  kind: 'club' | 'room' | 'global';
  memberCount?: number | null;
  capacity?: number | null;
};
export type ChatPage = {
  room: ChatRoom;
  rows: ChatMessage[];
  pending: ChatMessage[];
  nextCursor: string | null;
};
export function compareChat(a: ChatMessage, b: ChatMessage) {
  const difference = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  return difference || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}
export function mergeChatRows(...pages: ChatMessage[][]) {
  return [...new Map(pages.flat().map((message) => [message.id, message])).values()].sort(
    compareChat,
  );
}
export function replaceLatestChat(
  previous: ChatMessage[],
  latest: ChatMessage[],
  hasMore: boolean,
) {
  // The newest page is authoritative, including deletions. Preserve messages
  // that precede its boundary when the server reports older history exists.
  if (!hasMore || !latest.length) return mergeChatRows(latest);
  return mergeChatRows(
    previous.filter((row) => compareChat(row, latest[0]) < 0),
    latest,
  );
}
export function chatDay(value: string, now = new Date()) {
  const date = new Date(value);
  return date.toDateString() === now.toDateString()
    ? 'Today'
    : date.toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
}
