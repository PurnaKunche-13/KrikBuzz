const assert = require('node:assert/strict');
const React = require('react');
globalThis.React = React;
const { renderToStaticMarkup } = require('react-dom/server');
const { demoPreview } = require('../packages/contracts/simulation.js');
const Home = require('../apps/web/app/page.tsx').default;
const { Scorecard } = require('../apps/web/app/features.tsx');
const { MatchReport, BoundaryTotals } = require('../apps/web/app/match-centre.tsx');
const { DemoOverPrediction } = require('../apps/web/app/demo-over-prediction.tsx');
const { ContractCentre } = require('../apps/web/app/contract-centre.tsx');

const { match } = demoPreview();
const render = (Component, props = {}) =>
  renderToStaticMarkup(React.createElement(Component, props));
const fixture = render(Home);
for (const label of [
  'Simulation preview',
  'Mumbai Mariners',
  'Chennai Kingsmen',
  'Predict the next over',
  'Full scorecard',
  'Fan chat',
  'Ask the match',
  'Dream XI',
  'Reward store',
])
  assert.ok(fixture.includes(label), label);
assert.doesNotMatch(fixture, /Predict the 3rd upcoming ball/);
const card = render(Scorecard, { score: match.score });
for (const label of ['Dots', '4s', '6s', 'Wkts', 'Economy', 'Simulated scorecard']) {
  assert.ok(
    card.includes(label) || (label === 'Economy' && card.includes('Econ')),
    label,
  );
}
assert.match(render(BoundaryTotals, { score: match.score }), /DOT BALLS/);
for (const mode of ['Overs', 'Partnerships', 'Squads']) {
  const html = render(MatchReport, { mode, score: match.score });
  assert.ok(html.includes('Mumbai Mariners') || html.includes('Aarav Deshmukh'), mode);
}
const pick = render(DemoOverPrediction, {
  match,
  token: 'not-used-on-server',
  offline: true,
  onSignIn() {},
});
assert.match(pick, /Predictions are unavailable/);
assert.match(pick, /cannot be redeemed/);
assert.doesNotMatch(pick, /Confirm prediction/);
assert.match(
  render(ContractCentre, { match, token: '', readOnly: true, onSignIn() {} }),
  /Chat unavailable offline/,
);
console.log(
  'PASS home static fallback, detailed scorecard, reports, sidebar, prediction and read-only chat markup.',
);
