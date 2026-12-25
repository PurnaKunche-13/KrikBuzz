# v0.18.1 — Dedicated club chat and quiz management

## Chat

Open Community > Fan clubs and choose Club chat on a club you created or joined. A dedicated conversation replaces the community feed, with a room header, member count, incoming and outgoing bubbles, local timestamps, day separators, earlier-message history, and a bottom composer. The back arrow restores the club list. The same messaging layout is used for friend rooms and global fan chat.

Messages are persisted on the server; a check mark means the server accepted the message, not that another member read it. Enter sends a message; Shift+Enter inserts a new line. A failed send retains the draft and retries use the same request ID. Socket notifications refresh the chat and a 4-second polling fallback runs while the conversation is open. Leaving or losing membership disables access and clears the displayed messages on the next refresh. A message author may delete their own message. Old, private, pending messages are still available to their author within the conversation, subject to existing publishing rules.

The chat is member-restricted, not end-to-end encrypted. The existing server-side moderator/administrator controls remain in place. The layout uses the original Krikbuzz colors, rather than recreating a third-party messaging interface.

## Quiz

Use Admin dashboard > Quiz questions to view the currently published question, enter a new question and distinct answer options, select its correct answer, publish, republish or delete old questions. Questions are displayed in Fan zone > Quiz; the active quiz refreshes every 3 seconds while open, with a refresh on window focus. Only one question is active at a time, and each account can answer once per question. Previous answer records remain available for trophies.

Admin > Dream XI squads is a separate tab. Its loading and error handling are independent of the quiz page.

## Deploy

This update reuses the v0.18.0 database schema. No new migration or reset is required for a database already updated to v0.18.0. Deploy the full project to Render using your existing configuration. If upgrading from an earlier version, back up the database and apply the included existing additive migrations. Verify frontend/API release 0.18.1.

Local tests use isolated database and authentication doubles. They exercise actual HTTP routes, pagination, membership checks, message idempotency, admin publication and answer privacy. Live production accounts, database and browser behavior still require deployment verification.
