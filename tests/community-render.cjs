const assert = require('node:assert/strict');
const React = require('react');
globalThis.React = React;
const { renderToStaticMarkup } = require('react-dom/server');
const {
  PollComposer,
  PollCard,
  DreamComposer,
  QuizPlayer,
  AdminQuiz,
  AdminSquads,
} = require('../apps/web/app/community-widgets.tsx');
const render = (Component, props) =>
  renderToStaticMarkup(React.createElement(Component, props));
const compose = render(PollComposer, { onCreate: async () => {}, loading: false });
assert.match(compose, /Option 1/);
assert.match(compose, /Add option/);
assert.match(compose, /Allow multiple answers/);
const poll = render(PollCard, {
  id: 'p',
  token: 'token',
  selected: ['CSK'],
  onRefresh: async () => {},
  stats: {
    allowMultiple: true,
    voterCount: 2,
    options: [
      { label: 'CSK', count: 2 },
      { label: 'MI', count: 1 },
    ],
  },
});
assert.match(poll, /aria-checked="true"/);
assert.match(poll, /100%/);
assert.match(poll, /50%/);
assert.match(poll, /2 voters/);
const dream = render(DreamComposer, { onCreate: async () => {}, loading: false });
assert.match(dream, /National \/ international/);
assert.match(dream, /IPL/);
assert.match(dream, /Other leagues/);
assert.match(dream, /Select a team/);
const quiz = render(QuizPlayer, { token: 'token' });
assert.match(quiz, /Cricket quiz/);
const admin = render(AdminQuiz, { token: 'admin' });
assert.match(admin, /Publish question/);
assert.match(admin, /Correct answer/);
assert.match(admin, /Currently published/);
assert.match(admin, /Previous questions/);
assert.doesNotMatch(admin, /Squad players/);
const squads = render(AdminSquads, { token: 'admin' });
assert.match(squads, /Squad players/);
assert.doesNotMatch(squads, /Publish question/);
const {
  ChatTimeline,
  ChatComposer,
  ChatConversation,
} = require('../apps/web/app/community-chat.tsx');
const messages = [
  {
    id: 'a',
    ownerId: 'other',
    ownerName: 'CSK fan',
    body: { title: 'Great over!' },
    createdAt: '2026-12-25T08:00:00Z',
  },
  {
    id: 'b',
    ownerId: 'me',
    ownerName: 'Me',
    body: { title: 'Well played', detail: 'Second line' },
    createdAt: '2026-12-25T08:01:00Z',
  },
];
const timeline = render(ChatTimeline, {
  messages,
  userId: 'me',
  onDelete: () => {},
  busy: false,
});
assert.match(timeline, /chat-bubble-other/);
assert.match(timeline, /chat-bubble-mine/);
assert.match(timeline, /CSK fan/);
assert.match(timeline, /Great over!/);
assert.match(timeline, /Second line/);
assert.equal((timeline.match(/Delete your message/g) || []).length, 1);
const composer = render(ChatComposer, {
  draft: 'A message',
  onChange: () => {},
  onSend: () => {},
  disabled: false,
  sending: false,
});
assert.match(composer, /aria-label="Message"/);
assert.match(composer, /type="submit"/);
assert.match(composer, /Send/);
const chat = render(ChatConversation, {
  room: { id: 'club', title: 'CSK fans', kind: 'club', memberCount: 4, capacity: 20 },
  token: 'abc',
  user: { id: 'me', name: 'Me' },
  onBack: () => {},
});
assert.match(chat, /CSK fans conversation/);
assert.match(chat, /4\/20 members/);
assert.match(chat, /Back to community/);
assert.doesNotMatch(chat, /Optional detail/);
console.log(
  'PASS poll composer and vote display, team selector, quiz and squad admin render.',
);
