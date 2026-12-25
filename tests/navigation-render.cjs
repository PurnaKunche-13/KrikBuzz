const assert = require('node:assert/strict');
const React = require('react');
globalThis.React = React;
const {renderToStaticMarkup} = require('react-dom/server');
const {FeatureLinks, featureNavigation, defaultFeature} = require('../apps/web/app/feature-navigation.tsx');
const {Community, FanZone} = require('../apps/web/app/features.tsx');
const render = (Component, props) => renderToStaticMarkup(React.createElement(Component, props));
assert.equal(defaultFeature('Community'), 'post');
assert.equal(defaultFeature('Fan zone'), 'Stadium');
assert.equal(defaultFeature('Live matches'), '');
for (const [page, children] of Object.entries(featureNavigation)) {
  for (const [key, label] of children) {
    const html = render(FeatureLinks, {page, active:true, section:key, onSelect:()=>{}});
    assert.equal((html.match(/aria-current="page"/g) || []).length, 1);
    assert.ok(html.includes(label.replace('&','&amp;')));
  }
}
assert.equal(Object.values(featureNavigation).flat().length, 14);
const chat = render(Community,{initial:'chat',hideTabs:true,token:'',user:null,onNavigate:()=>{}});
assert.match(chat,/Global fan chat/);
assert.match(chat,/Sign in to chat/);
assert.doesNotMatch(chat,/Post title/);
const club = render(Community,{initial:'club',hideTabs:true,token:'',user:null});
assert.match(club,/Fan clubs/);
assert.doesNotMatch(club,/Social feed/);
const quiz = render(FanZone,{initial:'Quiz',hideTabs:true,token:'',user:null,match:null,score:undefined});
assert.match(quiz,/Cricket quiz/i);
assert.doesNotMatch(quiz,/Virtual stadium/);
console.log('14 direct feature links, active highlights, global chat, club, and quiz rendering passed');
