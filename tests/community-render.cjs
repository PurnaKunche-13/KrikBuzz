const assert = require('node:assert/strict');
const React = require('react');
globalThis.React = React;
const { renderToStaticMarkup } = require('react-dom/server');
const {
  PollComposer,
  PollCard,
  DreamComposer,
  QuizPlayer,
  AdminGames,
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
const admin = render(AdminGames, { token: 'admin' });
assert.match(admin, /Publish question/);
assert.match(admin, /Correct answer/);
assert.match(admin, /Squad players/);
console.log(
  'PASS poll composer and vote display, team selector, quiz and squad admin render.',
);
