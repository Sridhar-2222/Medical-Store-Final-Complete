'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { medicineGuesses } = require('../lib/ocrGuess');

const L = (text, y, h) => ({ text, x: 10, y, w: 200, h });

test('brand name is the biggest print, strength joined', () => {
  const r = { lines: [
    L('Paracetamol Tablets IP', 20, 14),
    L('DOLO', 60, 48),
    L('650 mg', 112, 22),
    L('Mfd. by: Micro Labs Ltd.', 200, 10),
    L('B.No. DOBS3975  EXP 10/2027', 220, 10),
    L('M.R.P. Rs. 33.60 incl. of all taxes', 240, 10),
  ] };
  const g = medicineGuesses(r);
  assert.equal(g[0], 'DOLO 650mg');
  assert.ok(g.includes('Paracetamol'));
  assert.ok(!g.some((x) => /micro|dobs|m\.?r\.?p/i.test(x)));
});

test('nothing readable gives no guesses', () => {
  assert.deepEqual(medicineGuesses(null), []);
  assert.deepEqual(medicineGuesses({ lines: [L('10 x 15', 0, 30), L('Exp 05/26', 40, 20), L('®', 60, 40)] }), []);
});

test('duplicates removed, at most 3, symbols cleaned', () => {
  const r = { lines: [L('Azithral® 500', 0, 40), L('AZITHRAL 500', 300, 30), L('Azithromycin', 50, 20), L('Alembic', 80, 18), L('Cough Relief', 120, 16)] };
  const g = medicineGuesses(r);
  assert.equal(g.length, 3);
  assert.equal(g[0], 'Azithral 500');
});
