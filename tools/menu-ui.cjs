// Taps through the distributor menu (app/menu.*) with made-up data, without a browser.
// Needs jsdom: npm i --no-save jsdom, then node tools/menu-ui.cjs
// It checks what the screens do, not how they look, and not the camera.
const assert = require('assert/strict'); const fs = require('fs'); const os = require('os'); const path = require('path');
const { JSDOM } = require('jsdom');
const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'menu-')), 't.html');
process.argv[2] = file; require('./build-menu-trial.cjs');
const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
let checks = 0; const ok = (c, m) => { assert.ok(c, m); checks++; console.log('ok ', m); };

async function open(wide) {
  const errors = [];
  const vc = new (require('jsdom').VirtualConsole)(); vc.on('jsdomError', (e) => { if (!/Not implemented|stylesheet/i.test(e.message)) errors.push(e.message); });
  const dom = new JSDOM(fs.readFileSync(file, 'utf8'), { url: 'https://example.org/app/menu.html', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.matchMedia = () => ({ matches: wide, addEventListener() {} }); w.scrollTo = () => {}; w.scrollBy = () => {}; Object.defineProperty(w, 'innerHeight', { value: 900 }); if (!w.crypto.randomUUID) w.crypto.randomUUID = () => require('crypto').randomUUID(); } });
  await wait();
  const d = dom.window.document; const $ = (q) => d.querySelector(q); const text = () => $('main').textContent.replace(/\s+/g, ' ');
  const tap = async (el) => { assert.ok(el, 'nothing to tap'); el.click(); await wait(); };
  const type = (el, v) => { el.value = v; el.dispatchEvent(new dom.window.Event('input', { bubbles: true })); };
  const key = (el, k) => el.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const row = (name) => [...d.querySelectorAll('#list li')].find((l) => l.textContent.includes(name));
  return { dom, d, $, text, tap, type, key, row, errors, who: (w) => tap($(`[data-who=${w}]`)) };
}

(async () => {
  { // phone
    const p = await open(false); const { $, d } = p;
    await p.tap($('#scan'));
    ok(/Sri Sample Agencies/.test(p.text()) && /Today's list/.test(p.text()), 'Scan opens the distributor\'s list at once');
    ok(!/₹/.test(p.text()), 'before login: no price anywhere');
    ok($('#next').disabled, 'nothing ticked: Next is off');
    ok(p.row('Hand gloves').querySelector('.t').disabled && /Out/.test(p.row('Hand gloves').textContent), 'an Out item can\'t be ticked');
    await p.tap(p.row('Cotton roll').querySelector('.t'));
    await p.tap(p.row('Cotton roll').querySelector('[data-d="1"]'));
    ok(p.row('Cotton roll').querySelector('input').value === '2' && /Next · 1 item$/.test($('#next').textContent), 'tick, then + makes 2');
    await p.tap(p.row('Bath soap').querySelector('.t'));
    p.type(p.row('Bath soap').querySelector('input'), '12');
    p.type($('#q'), 'soap');
    ok(d.querySelectorAll('#list li').length === 1 && p.row('Bath soap').querySelector('input').value === '12', 'search keeps the quantity');
    p.type($('#q'), 'zzz'); ok(!$('#none').hidden, 'no match says so');
    p.type($('#q'), '');
    await p.tap($('#next'));
    ok(/Log in once/.test(p.text()), 'Next asks to log in');
    $('#pin').value = '12'; await p.tap($('#f .big')); ok(/Wrong number or PIN/.test(p.text()), 'a short PIN is refused');
    $('#pin').value = '123456'; await p.tap($('#f .big'));
    ok(/Your order/.test(p.text()) && /× 2/.test(p.text()) && /₹1,344/.test($('.sum').textContent), 'after login: the order with its total (2 x 42 + 12 x 105)');
    await p.tap($('#send'));
    ok(/Order sent/.test(p.text()) && /2 items · Sri Sample Agencies/.test(p.text()), 'the order is sent');
    await p.tap($('[data-to=list]'));
    ok($('#next').disabled && /₹42/.test(p.row('Cotton roll').textContent), 'the list again: ticks gone, prices shown');
    await p.tap(p.row('Cotton roll').querySelector('.t')); await p.tap($('#next'));
    ok(/Your order/.test(p.text()), 'second time: no login');
    await p.who('distributor');
    ok(/Same QR every day/.test(p.text()) && $('.qr path').getAttribute('d').length > 2000 && /1 new/.test(p.text()), 'distributor: My QR, with 1 new order');
    await p.tap($('[data-to=orders]'));
    ok(/Sample Medicals/.test(p.text()) && /× 12/.test(p.text()) && /₹1,344/.test(p.text()), 'the order reached the distributor with items, quantity and total');
    await p.tap($('[data-done]')); ok(!$('[data-done]') && /✓ Done/.test(p.text()), 'Done');
    await p.tap($('[data-to=qr]'));
    $('#prices').click(); await wait(); ok(!$('#prices').checked, 'prices off');
    await p.who('chemist'); await p.tap($('#scan'));
    ok(!/₹/.test(p.text()) && p.row('Cotton roll').querySelector('input').value === '1', 'the chemist sees no price now; the unsent tick is still there');
    await p.tap($('#next')); await p.tap($('#send')); ok(/Order sent/.test(p.text()), 'an order without prices is sent too');
    await p.tap($('[data-to=orders]')); ok(d.querySelectorAll('.o').length === 2, 'the chemist sees both sent orders');
    await p.who('distributor'); $('#prices').click(); await wait();
    ok(/price you sell at/.test($('dialog').textContent) && /₹42/.test($('dialog').textContent), 'turning prices on shows real lines first');
    $('dialog [value=n]').click(); await wait(); ok(!$('#prices').checked, 'No keeps them off');
    await p.tap($('#lang')); ok(/నా|ఇదే QR/.test(p.text()), 'Telugu');
    assert.deepEqual(p.errors, []);
  }
  { // computer, 5,000 products
    const p = await open(true); const { $, d } = p;
    await p.tap($('#in')); await p.tap($('#f .big'));
    const t0 = Date.now();
    await p.tap([...d.querySelectorAll('[data-code]')].find((b) => /Long/.test(b.textContent)));
    const opened = Date.now() - t0;
    ok($('#list').style.height === '240000px' && d.querySelectorAll('#list li').length < 40, `computer: 5,000 products, only the rows on the screen are drawn (${opened} ms)`);
    const q = $('#q'); const t1 = Date.now(); p.type(q, 'jyoti cotton 7'); const took = Date.now() - t1;
    ok(d.querySelectorAll('#list li').length === 2, `search in 5,000 (${took} ms)`);
    p.key(q, 'Enter'); let box = d.activeElement; ok(box.type === 'number', 'Enter goes to the quantity');
    p.type(box, '24'); ok(/× 24/.test($('#side').textContent) && /₹/.test($('#side .sum').textContent), 'the order and total on the right change while typing');
    const total = $('#side .sum').textContent;
    p.key(box, 'Enter'); ok(d.activeElement === q, 'Enter goes back to search');
    p.type(q, 'hot water bag kamala'); p.key(q, 'Enter'); box = d.activeElement; p.type(box, '3');
    ok($('#side .sum').textContent !== total && d.querySelectorAll('#side li').length === 2, 'a second item is added');
    p.type(box, ''); ok(d.querySelectorAll('#side li').length === 1 && d.activeElement === box, 'clearing the quantity takes it off, the cursor stays');
    p.type(box, '3');
    await p.tap($('#send')); ok(/Order sent/.test(p.text()) && /2 items · Long List/.test(p.text()), 'sent from the computer');
    assert.deepEqual(p.errors, []);
  }
  console.log(`all ${checks} checks passed`); process.exit(0);
})().catch((e) => { console.error('NOT OK', e); process.exit(1); });
