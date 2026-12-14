'use strict';
// The bot sends the sender's WhatsApp number, which comes with the country
// code (919848022338). The gateway must read that, +91 and plain 10 digits
// the same way, and the signin-link url must carry only the 10 digits.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../supabase/functions/bot-gateway/index.ts'), 'utf8');
const fnSrc = /function mobile\(raw: unknown\): string \| null \{[\s\S]*?\n\}/.exec(src)[0]
  .replace('raw: unknown', 'raw').replace('): string | null {', ') {');
const mobile = new Function(`${fnSrc}; return mobile;`)();
const APP = 'https://sridhar-2222.github.io/Medical-Store-Final-Complete/app/';
// Same template as the signin-link action.
const tpl = /url: `\$\{APP_URL\}(.*?)`, has_account/.exec(src)[1];
const signinUrl = (phone, open) => APP + new Function('open', 'phone', `return \`${tpl}\`;`)(open, phone);

test('bot phone forms all read as the same 10-digit mobile', () => {
  for (const raw of ['919848022338', '+919848022338', '+91 98480 22338', '9848022338', '09848022338']) {
    assert.equal(mobile(raw), '9848022338', raw);
  }
});

test('bad numbers are refused', () => {
  for (const raw of ['', '12345', '5848022338', '919848022', '4419848022338', null]) {
    assert.equal(mobile(raw), null, String(raw));
  }
});

test('signin-link fills only the 10 digits after #m=', () => {
  assert.equal(signinUrl(mobile('919848022338'), 'stock'), `${APP}?open=stock#m=9848022338`);
  assert.equal(signinUrl(mobile('+919848022338'), null), `${APP}#m=9848022338`);
});

test('the app reads that #m= value', () => {
  const html = fs.readFileSync(path.join(__dirname, '../app/index.html'), 'utf8');
  const re = new RegExp(/M_RE = \/(.*?)\/;/.exec(html)[1]);
  assert.equal(re.exec('#m=9848022338')[1], '9848022338');
  assert.equal(re.exec('#m=919848022338'), null);
});
