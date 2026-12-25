const assert = require('node:assert/strict');
const React = require('react');
globalThis.React = React;
const { renderToStaticMarkup } = require('react-dom/server');
const { NavigationList, Sidebar } = require('../apps/web/app/app-navigation.tsx');
const {
  MATCH_DAY,
  COMMUNITY_FEATURES,
  FAN_FEATURES,
  ACCOUNT_PAGES,
  destinationFor,
} = require('../apps/web/app/navigation-model.ts');
const { Community, FanZone } = require('../apps/web/app/features.tsx');

const render = (Component, props) =>
  renderToStaticMarkup(React.createElement(Component, props));
const props = {
  active: destinationFor('Live matches'),
  expanded: { Community: true, 'Fan zone': true },
  onToggle: () => {},
  onNavigate: () => {},
  isAdmin: false,
};
const markup = render(NavigationList, props);
const groups = [
  ['Community', COMMUNITY_FEATURES],
  ['Fan zone', FAN_FEATURES],
];
assert.equal((markup.match(/class="nav-child /g) || []).length, 14);
for (const [page, features] of groups) {
  for (const { section, label } of features) {
    const html = render(NavigationList, {
      ...props,
      active: destinationFor(page, section),
    });
    assert.equal((html.match(/aria-current="page"/g) || []).length, 1);
    assert.ok(html.includes('aria-current="page">' + label + '</button>'), label);
  }
}
for (const { page } of [...MATCH_DAY, ...ACCOUNT_PAGES]) {
  const html = render(NavigationList, { ...props, active: destinationFor(page) });
  assert.equal((html.match(/aria-current="page"/g) || []).length, 1);
}
const collapsed = render(NavigationList, {
  ...props,
  expanded: { Community: false, 'Fan zone': false },
});
assert.equal((collapsed.match(/aria-expanded="false"/g) || []).length, 2);
assert.equal((collapsed.match(/class="nav-children" hidden=""/g) || []).length, 2);
assert.doesNotMatch(markup, /Admin dashboard/);
assert.match(render(NavigationList, { ...props, isAdmin: true }), /href="\/admin"/);
const drawer = render(Sidebar, {
  ...props,
  visit: 0,
  open: true,
  onClose: () => {},
});
assert.match(drawer, /sidebar-open/);
assert.match(drawer, /sidebar-scrim/);
assert.match(drawer, /id="app-sidebar"/);
const featureProps = { user: null, token: '', showTabs: false };
for (const { section, label } of COMMUNITY_FEATURES) {
  const html = render(Community, { ...featureProps, initial: section });
  assert.ok(
    html.includes(section === 'chat' ? 'Global fan chat' : '<h2>' + label + '</h2>'),
    label,
  );
  assert.doesNotMatch(html, /<button[^>]*>Social feed<\/button>/);
}
const heads = {
  Stadium: 'Virtual stadium',
  Polls: 'Crowd decisions',
  'Dream XI': 'Dream XI',
  Quiz: 'Cricket quiz',
  Trophies: 'Digital trophy cabinet',
  'What-if': 'What-if chase simulator',
};
for (const { section } of FAN_FEATURES) {
  const html = render(FanZone, {
    ...featureProps,
    initialTab: section,
    match: null,
    score: undefined,
  });
  assert.ok(html.includes(heads[section]), section);
  assert.doesNotMatch(html, /<button[^>]*>Stadium<\/button>/);
}
console.log(
  'Sidebar render checks passed: 14 direct features, current selection, collapse, drawer, admin link and feature screens',
);
