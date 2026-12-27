const assert = require('node:assert/strict');
const React = require('react');
globalThis.React = React;
const { renderToStaticMarkup } = require('react-dom/server');
const { AdminSignIn } = require('../apps/web/app/admin-sign-in.tsx');
const { EmailLogin } = require('../apps/web/app/email-login.tsx');

function render(Component, props) {
  return renderToStaticMarkup(React.createElement(Component, props));
}
const admin = render(AdminSignIn, { googleBusy: false, onGoogleSignIn() {} });
assert.match(admin, /Administrator sign-in/);
assert.match(admin, /type="email"/);
assert.match(admin, /type="password"/);
assert.match(admin, /aria-label="Show password"/);
assert.match(admin, /aria-pressed="false"/);
assert.match(admin, /Sign in as administrator/);
assert.match(admin, /Continue with Google/);
assert.doesNotMatch(admin, /Create account|New fan/);
assert.doesNotMatch(admin, /krikbuzz\.test/);
const busy = render(AdminSignIn, { googleBusy: true, onGoogleSignIn() {} });
assert.match(busy, /Opening Google/);
assert.equal((busy.match(/disabled=""/g) || []).length, 5);
const fan = render(EmailLogin, {});
assert.match(fan, /aria-label="Show password"/);
assert.match(fan, /New fan\? Create account/);
assert.doesNotMatch(fan, /Sign in as administrator/);
console.log(
  'PASS admin email/password and Google UI, busy state, no admin signup, preserved fan login.',
);
