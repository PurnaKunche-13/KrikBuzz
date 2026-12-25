const assert = require('node:assert/strict');
const React = require('react');
globalThis.React = React;
const { renderToStaticMarkup } = require('react-dom/server');
const {
  CricketManagement,
  CricketOverview,
  cricketSections,
} = require('../apps/web/app/cricket-admin.tsx');
const { DreamXI } = require('../apps/web/app/dream-xi.tsx');
const render = (component, props) =>
  renderToStaticMarkup(React.createElement(component, props));
const fields = {
  'Tournament Management': [
    'Create tournament',
    'Tournament name',
    'Short name',
    'Category',
    'Format',
    'Tournament logo',
    'Start date',
    'End date',
    'Search tournaments',
  ],
  'Season Management': [
    'Create season',
    'Season year',
    'Season status',
    'Search seasons',
  ],
  'Team Management': ['Create team', 'Team name', 'Country', 'Team logo', 'Search teams'],
  'Player Management': [
    'Register a player',
    'Playing role',
    'Availability',
    'Player photo',
    'Bulk player CSV import',
  ],
  'Squad Management': ['Category', 'Tournament', 'Season', 'Team', 'Squad Management'],
  'Dream XI Management': [
    'Create Dream XI event',
    'Minimum players',
    'Maximum players',
    'Maximum players per team',
    'Submission deadline',
    'Require captain',
    'Require vice-captain',
  ],
};
for (const section of cricketSections) {
  const html = render(CricketManagement, { token: 'admin', section, navigate: () => {} });
  for (const value of fields[section])
    assert.ok(html.includes(value), section + ': ' + value);
  assert.match(html, /Light mode/);
}
const initial = {
  category: 'FRANCHISE',
  tournamentId: 't',
  tournamentName: 'IPL',
  seasonId: 's',
  seasonName: '2027',
  participationId: 'p',
  teamName: 'Chennai',
};
const squad = render(CricketManagement, {
  token: 'admin',
  section: 'Squad Management',
  initial,
  navigate: () => {},
});
assert.match(squad, /Add existing players/);
assert.match(squad, /Register a new player/);
assert.match(squad, /Transfer players currently assigned/);
assert.match(squad, /Show historical memberships/);
const user = render(DreamXI, { token: 'fan' });
assert.match(user, /Build your Dream XI/);
assert.match(user, /Search tournament/);
assert.match(user, /Published event/);
assert.match(user, /International Cricket/);
assert.match(user, /Franchise Leagues/);
assert.match(user, /Women's Cricket|Women&#x27;s Cricket/);
assert.match(user, /Domestic Cricket/);
assert.match(user, /My Dream XI entries/);
assert.doesNotMatch(user, /Other leagues|National \/ international/);
const overview = render(CricketOverview, { token: 'admin' });
for (const label of [
  'Total tournaments',
  'Active tournaments',
  'Upcoming seasons',
  'Registered teams',
  'Registered players',
  'Published Dream XI events',
  'User submissions',
])
  assert.ok(overview.includes(label));
console.log(
  'PASS cricket admin forms, dependent selection, tournament groups, CSV and event controls, history and dashboard metrics render.',
);
