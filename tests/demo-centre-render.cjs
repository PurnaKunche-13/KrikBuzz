const assert = require('node:assert/strict');
const React = require('react');
global.React = React;
const { renderToStaticMarkup } = require('react-dom/server');
const { DemoCentre } = require('../apps/web/app/demo-centre.tsx');
const html = renderToStaticMarkup(
  React.createElement(DemoCentre, { token: '', onSignIn: () => {} }),
);
for (const label of [
  'ALWAYS-LIVE DEMO',
  'Predict the next over',
  'Sign in to predict',
  'Player scorecard',
  'Ball-by-ball commentary',
  'Match leaderboard',
  'Fan chat',
  'Ask the match',
  'Voice question',
  'Innings summary',
])
  assert.ok(html.includes(label), label);
assert.equal((html.match(/Predict the next over/g) || []).length, 1);
assert.ok(html.includes('aria-live="polite"'));
console.log(
  'Demo match centre SSR: all mandatory sections, one prediction picker, accessible status/labels.',
);
