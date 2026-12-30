'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../lib/distributorStock');

test('CSV: quotes, CRLF, BOM, semicolons and tabs', () => {
  assert.deepEqual(D.parseCsv('a,b\r\n"x, y","say ""hi"""\r\n'), [['a', 'b'], ['x, y', 'say "hi"']]);
  assert.deepEqual(D.parseCsv('﻿name;qty\n Dolo;5'), [['name', 'qty'], [' Dolo', '5']]);
  assert.deepEqual(D.parseCsv('name\tqty\nDolo\t5'), [['name', 'qty'], ['Dolo', '5']]);
});

test('finds the header even with titles above it, and any header spelling', () => {
  const t = [['DISTRIBUTOR STOCK LIST'], ['as of 14 Dec'], ['Product Name', 'Strength', 'Pack', 'Closing Qty', 'MRP', 'Rate'], ['Dolo', '650 mg', '15 tab', '40', '30.91', '25']];
  const r = D.findColumns(t);
  assert.equal(r.headerRow, 2);
  assert.deepEqual(r.map, { name: 0, strength: 1, pack: 2, qty: 3, rate: 5 });
});

test('no name column → clear error, no items', () => {
  const r = D.toItems([['Qty', 'Pack'], ['5', '10']]);
  assert.equal(r.items.length, 0);
  assert.equal(r.errors[0].message, 'no_name_column');
});

test('availability from quantity, from a status word, and unknown', () => {
  assert.equal(D.availability(0, ''), 'out');
  assert.equal(D.availability(3, 'low stock'), 'low');
  assert.equal(D.availability(30, ''), 'in');
  assert.equal(D.availability(null, 'Out of stock'), 'out');
  assert.equal(D.availability(null, 'Available'), 'in');
  assert.equal(D.availability(null, 'Limited'), 'low');
  assert.equal(D.availability(null, ''), 'unknown');
});

test('quantities and rupee rates are read leniently', () => {
  assert.equal(D.parseQty('1,200'), 1200);
  assert.equal(D.parseQty('-4'), null);
  assert.equal(D.parseQty('abc'), null);
  assert.equal(D.parseRatePaise('₹ 25.50'), 2550);
  assert.equal(D.parseRatePaise(''), null);
});

test('clean items: sorted by line, rates kept on the item (private), totals counted', () => {
  const t = [
    ['Product', 'Strength', 'Pack', 'Qty', 'Rate'],
    ['Dolo', '650 mg', '15 tab', '40', '25'],
    ['Azee', '500 mg', '3 tab', '0', '60'],
    ['', '', '', '5', '5'],
    ['Pan', '40 mg', '15 tab', 'Low', ''],
  ];
  const r = D.toItems(t);
  assert.equal(r.items.length, 3);
  assert.equal(r.errors.length, 1);
  assert.equal(r.errors[0].line, 4);
  assert.equal(r.errors[0].message, 'no_name');
  assert.equal(r.items[0].rate_paise, 2500);
  assert.deepEqual(r.totals, { lines: 3, in: 1, low: 0, out: 1, unknown: 1 });
});

test('duplicate lines are dropped once, with their line numbers reported', () => {
  const t = [
    ['Product', 'Strength', 'Pack', 'Qty'],
    ['Dolo', '650 mg', '15 tab', '40'],
    ['  DOLO ', '650mg', '15 Tab', '99'],
    ['Dolo', '650 mg', '10 tab', '7'],
  ];
  const r = D.toItems(t);
  assert.equal(r.items.length, 2);
  assert.equal(r.items[0].qty, 40);
  assert.deepEqual(r.duplicates, [{ line: 3, of: 2, name: 'DOLO' }]);
});

test('very large files are refused after the limit', () => {
  const t = [['Product', 'Qty']];
  for (let i = 0; i < D.MAX_ROWS + 5; i++) t.push([`Med ${i}`, '1']);
  const r = D.toItems(t);
  assert.equal(r.items.length, D.MAX_ROWS);
  assert.equal(r.errors.at(-1).message, 'too_many_rows');
});

test('freshness: today and yesterday are fresh; two days old or more is outdated', () => {
  const now = Date.parse('2026-12-14T06:00:00Z'); // 11:30 IST, 14 Dec
  assert.deepEqual(D.freshness('2026-12-14', now), { outdated: false, ageDays: 0, label: 'today' });
  assert.deepEqual(D.freshness('2026-12-13', now), { outdated: false, ageDays: 1, label: 'yesterday' });
  assert.equal(D.freshness('2026-12-12', now).outdated, true);
  assert.equal(D.freshness('not-a-date', now).outdated, true);
});

test('skuKey ignores case, spaces and punctuation', () => {
  assert.equal(D.skuKey('Dolo-650', '650 mg', '15 Tab'), D.skuKey(' dolo 650 ', '650mg', '15tab'));
});

test('different batches of one medicine are kept; an exact repeat of a batch is dropped', () => {
  const table = [
    ['Product', 'Pack', 'Batch', 'Qty'],
    ['DOLO 650MG', "15'S", 'DL2411', '420'],
    ['DOLO 650MG', "15'S", 'DL2500', '100'],
    ['DOLO 650MG', "15'S", 'DL2411', '420'],
  ];
  const r = D.toItems(table);
  assert.equal(r.items.length, 2);
  assert.deepEqual(r.items.map((i) => i.batch), ['DL2411', 'DL2500']);
  assert.equal(r.duplicates.length, 1);
  assert.equal(r.duplicates[0].line, 4);
});

test('chemist view: batches of one medicine add up to one line', () => {
  const lines = [
    { name: 'DOLO 650MG', strength: '', pack: "15'S", qty: 420 },
    { name: 'dolo 650mg', strength: '', pack: "15's", qty: 100 },
    { name: 'PAN 40MG', strength: '', pack: "15'S", qty: 0 },
  ];
  const agg = D.aggregateByProduct(lines);
  assert.equal(agg.length, 2);
  assert.equal(agg[0].batches, 2);
  assert.equal(agg[0].qty, undefined); // chemists never get quantities
  assert.equal(agg[0].availability, 'in');
  assert.equal(agg[1].availability, 'out');
});

test('chemist view: "low" is kept, and the best batch wins', () => {
  const agg = D.aggregateByProduct([
    { name: 'PAN 40', pack: '15', availability: 'low' },
    { name: 'PAN 40', pack: '15', availability: 'out' },
    { name: 'AZEE 500', pack: '3', availability: 'low' },
    { name: 'AZEE 500', pack: '3', availability: 'in' },
    { name: 'ZIFI 200', pack: '10', availability: 'unknown' },
  ]);
  assert.deepEqual(agg.map((a) => a.availability), ['low', 'in', 'unknown']);
});

test('a line marked low with a quantity stays low', () => {
  assert.equal(D.availability(5, 'Low'), 'low');
  assert.equal(D.availability(0, 'Low'), 'out');
});

test('app stock: whole packs, loose units are low, expired left out, no rate', () => {
  const rows = [
    { batch_no: 'DL1', expiry: '2027-08-31', mrp_paise: 3091, cost_paise: 2200, stock_units: 150, sku: { brand_name: 'Dolo 650', pack_label: '15 Tab', pack_size: 15 } },
    { batch_no: 'DL2', expiry: '2027-09-30', mrp_paise: 3091, cost_paise: 2200, stock_units: 6, sku: { brand_name: 'Dolo 650', pack_label: '15 Tab', pack_size: 15 } },
    { batch_no: 'AZ1', expiry: '2026-01-31', mrp_paise: 12000, cost_paise: 9000, stock_units: 30, sku: { brand_name: 'Azee 500', pack_label: '3 Tab', pack_size: 3 } },
    { batch_no: 'PN1', expiry: null, mrp_paise: 15000, cost_paise: 10000, stock_units: -4, sku: { brand_name: 'Pan 40', pack_label: '15 Tab', pack_size: 15 } },
  ];
  const r = D.fromAppStock(rows, '2026-12-14');
  assert.equal(r.skipped.expired, 1);
  assert.deepEqual(r.items.map((i) => [i.name, i.batch, i.qty, i.availability]), [
    ['Dolo 650', 'DL1', 10, 'in'], ['Dolo 650', 'DL2', 0, 'low'], ['Pan 40', 'PN1', 0, 'out']]);
  assert.ok(r.items.every((i) => i.rate_paise === null && i.sku_key));
  assert.deepEqual(D.aggregateByProduct(r.items).map((a) => a.availability), ['in', 'out']);
});

test('app stock sheet: rates only for the owner, and it reads back as a stock list', () => {
  const rows = [{ batch_no: 'DL1', expiry: '2027-08-31', mrp_paise: 3091, cost_paise: 2200, stock_units: 158, sku: { brand_name: 'Dolo 650', pack_label: '15 Tab', pack_size: 15 } }];
  const staff = D.stockSheetRows(rows);
  assert.ok(!staff[0].includes('Cost'));
  assert.deepEqual(staff[1], ['Dolo 650', '15 Tab', 'DL1', '2027-08-31', 10, 8, 30.91]);
  const owner = D.stockSheetRows(rows, { withRates: true });
  assert.equal(owner[0].at(-1), 'Cost');
  assert.equal(owner[1].at(-1), 22);
  const back = D.toItems(owner);
  assert.equal(back.items.length, 1);
  assert.equal(back.items[0].qty, 10);
  assert.equal(back.items[0].batch, 'DL1');
  assert.equal(back.items[0].rate_paise, null); // the buying price is never read back as a rate shops could be shown
});
