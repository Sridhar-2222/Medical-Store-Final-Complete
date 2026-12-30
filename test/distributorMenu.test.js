'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../lib/distributorMenu.js');
const URL_ = 'https://example.org/shop/app/menu.html';
const CODE = '0123456789abcdef0123456789abcdef';

test('only our own QR is accepted, and only its code is used', () => {
  assert.equal(M.codeFromQr(`${URL_}?d=${CODE}`, URL_), CODE);
  assert.equal(M.codeFromQr(` ${URL_}?d=${CODE}#x `, URL_), CODE);
  for (const bad of ['', 'hello', CODE, `https://evil.example/shop/app/menu.html?d=${CODE}`, `https://example.org/other.html?d=${CODE}`,
    `${URL_}?d=${CODE}1`, `${URL_}?d=<script>`, URL_, 'upi://pay?pa=x@y', 'javascript:alert(1)']) assert.equal(M.codeFromQr(bad, URL_), null, bad);
});

const items = M.toItems([['a', 'Cotton roll', null, '100 g', 'in'], ['b', 'Soft cotton buds', null, null, 'in'], ['c', 'Face mask', 'N95', 'box of 50', 'out'], ['d', 'Hot water bag', null, null, 'unknown']]);

test('search: every word, any order; names starting with the text first', () => {
  assert.deepEqual(M.search(items, 'COTTON').map((i) => i.k), ['a', 'b']);
  assert.deepEqual(M.search(items, '50 mask').map((i) => i.k), ['c']);
  assert.equal(M.search(items, '  ').length, 4);
  assert.equal(M.search(items, 'zzz').length, 0);
});

test('quantity: whole numbers 1 to 9999', () => {
  assert.deepEqual(['3', '2.9', '0', '-4', '', 'x', '123456', null].map(M.qty), [3, 2, 0, 0, 0, 0, 9999, 0]);
});

test('ticks for items that went Out or left the list fall away', () => {
  assert.deepEqual(M.keep({ a: 2, c: 1, zz: 3, d: 1 }, items), { cart: { a: 2, d: 1 }, gone: 2 });
  assert.deepEqual(M.keep(null, items), { cart: {}, gone: 0 });
});

test('order total: null without prices, or when a line has none', () => {
  const cart = { d: 1, a: 3 };
  assert.deepEqual(M.order(cart, items, null).lines.map((l) => [l.k, l.sum]), [['a', null], ['d', null]]);
  assert.equal(M.order(cart, items, null).total, null);
  assert.equal(M.order({ a: 3 }, items, { a: 4200 }).total, 12600);
  const o = M.order(cart, items, { a: 4200 });
  assert.deepEqual([o.total, o.known, o.noPrice], [null, 12600, 1]);
});

test('a long list draws only the rows on the screen', () => {
  assert.deepEqual(M.rowsInView(5000, 48, 200, 900), { from: 0, to: 21 });
  const mid = M.rowsInView(5000, 48, -120000, 900);
  assert.ok(mid.from <= 2500 && mid.to >= 2519 && mid.to - mid.from < 40);
  assert.deepEqual(M.rowsInView(5000, 48, -240000, 900), { from: 4994, to: 5000 });
  assert.deepEqual(M.rowsInView(3, 48, -9000, 900), { from: 3, to: 3 });
  assert.deepEqual(M.rowsInView(0, 48, 0, 900), { from: 0, to: 0 });
});

test('the page calls the database functions with the names the SQL file has', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const sql = {};
  for (const m of read('supabase-bharose-distributor-menu.sql').matchAll(/create or replace function public\.(menu_\w+)\(([^)]*)\)/g)) sql[m[1]] = m[2].split(',').map((x) => x.trim().split(' ')[0]).sort();
  const calls = [...read('app/menu.js').matchAll(/api\.rpc\('(\w+)', (\{.*)/g)];
  assert.ok(calls.length >= 8);
  for (const [, name, args] of calls) assert.deepEqual([...args.matchAll(/\b(p_\w+):/g)].map((x) => x[1]).sort(), sql[name], name);
});
