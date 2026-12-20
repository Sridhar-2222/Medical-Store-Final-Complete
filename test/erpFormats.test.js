'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../lib/erpFormats');

test('expiry and dates: month-only becomes end of month, day-first, Excel serials', () => {
  assert.equal(E.parseDate('03/27'), '2027-03-31');
  assert.equal(E.parseDate('02/2028'), '2028-02-29');
  assert.equal(E.parseDate('Mar-27'), '2027-03-31');
  assert.equal(E.parseDate('SEPT 2027'), '2027-09-30');
  assert.equal(E.parseDate('15/03/2027'), '2027-03-15');
  assert.equal(E.parseDate('15-03-27'), '2027-03-15');
  assert.equal(E.parseDate('2027-03'), '2027-03-31');
  assert.equal(E.parseDate('2027-03-15'), '2027-03-15');
  assert.equal(E.parseDate(46112), '2026-03-31');
  assert.equal(E.parseDate('13/27'), null);
  assert.equal(E.parseDate('soon'), null);
  assert.equal(E.parseDate(''), null);
});

test('pack units: strips, multiples, volumes', () => {
  assert.equal(E.packUnits("15's"), 15);
  assert.equal(E.packUnits('1x10'), 10);
  assert.equal(E.packUnits('10 X 10'), 100);
  assert.equal(E.packUnits('Strip of 15 tablets'), 15);
  assert.equal(E.packUnits('100ml'), null);
  assert.equal(E.packUnits('15 gm'), null);
  assert.equal(E.packUnits(''), null);
});

test('schedule names are normalised', () => {
  assert.equal(E.normSchedule('Sch H1'), 'H1');
  assert.equal(E.normSchedule('h-1'), 'H1');
  assert.equal(E.normSchedule('Schedule X'), 'X');
  assert.equal(E.normSchedule('NDPS'), 'NDPS');
  assert.equal(E.normSchedule(''), '');
});

test('name split keeps variant words in the brand', () => {
  assert.deepEqual(E.splitName('DOLO 650 TAB 15\'S'), { brand: 'DOLO', strength: '650', form: 'tablet' });
  assert.deepEqual(E.splitName('PAN D CAP'), { brand: 'PAN D', strength: '', form: 'capsule' });
  assert.deepEqual(E.splitName('Shelcal 500mg Tablet'), { brand: 'Shelcal', strength: '500mg', form: 'tablet' });
});

const margPurchase = [
  ['SRI SAI DISTRIBUTORS'],
  ['Purchase Bill Import'],
  ['Supplier', 'Bill No', 'Bill Date', 'Item Name', 'Company', 'Pack', 'Batch', 'Expiry', 'Qty', 'Free', 'Rate', 'MRP', 'Disc %', 'CGST', 'SGST', 'HSN Code', 'Remarks'],
  ['Sri Sai', 'A/101', '20/12/2026', 'DOLO 650 TAB', 'Micro Labs', "15's", 'db123', '03/28', '10', '1', '21.40', '30.91', '0', '2.5', '2.5', '30049099.0', 'ok'],
  ['Sri Sai', 'A/101', '20/12/2026', 'PAN 40 TAB', 'Alkem', '1x15', 'PN9', 'Jun-26', '5', '', '110', '155', '2', '6', '6', '30049099', ''],
  ['Sri Sai', 'A/101', '20/12/2026', 'DOLO 650 TAB', 'Micro Labs', "15's", 'DB123', '03/28', '10', '1', '21.40', '30.91', '0', '2.5', '2.5', '30049099', ''],
  ['', '', '', 'TOTAL', '', '', '', '', '', '', '', '', '', '', '', '', ''],
];

test('Marg-style purchase sheet: header under titles, CGST+SGST, footer and duplicate skipped', () => {
  const r = E.importTable(margPurchase, { profile: 'marg_erp', kind: 'purchase', today: '2026-12-20' });
  assert.equal(r.errors.length, 0);
  assert.equal(r.rows.length, 2);
  assert.equal(r.duplicates.length, 1);
  assert.deepEqual(r.unmapped, ['Remarks']);
  const [dolo, pan] = r.rows;
  assert.equal(dolo.brand, 'DOLO 650 TAB');
  assert.equal(dolo.strength, '650');
  assert.equal(dolo.dosage_form, 'tablet');
  assert.equal(dolo.pack_units, 15);
  assert.equal(dolo.batch, 'DB123');
  assert.equal(dolo.expiry, '2028-03-31');
  assert.equal(dolo.gst_pct, 5);
  assert.equal(dolo.hsn, '30049099');
  assert.equal(dolo.rate, 21.4);
  assert.equal(dolo.mrp, 30.91);
  assert.equal(dolo.free_qty, 1);
  assert.equal(dolo.invoice_date, '2026-12-20');
  assert.equal(pan.gst_pct, 12);
  assert.ok(r.warnings.some((w) => w.line === 5 && w.message === 'expired'));
});

test('ProfitMaker-style stock sheet and warnings', () => {
  const t = [
    ['Product Name', 'Manufacturer', 'Packing', 'Batch No', 'Exp Date', 'Closing Stock', 'MRP', 'Purchase Rate', 'GST%', 'Schedule'],
    ['AZITHRAL 500 TAB', 'Alembic', '1x5', 'AZ1', 'Aug-2027', '12', '119.50', '130', '18', 'Sch H1'],
    ['CALPOL SYP', 'GSK', '60ml', '', 'later', '3', '35', '25', '7', ''],
  ];
  const r = E.importTable(t, { profile: 'profitmaker', kind: 'stock', today: '2026-12-20' });
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[0].schedule, 'H1');
  assert.equal(r.rows[0].qty, 12);
  assert.equal(r.rows[1].pack_units, null);
  const msgs = r.warnings.map((w) => `${w.line}:${w.message}`);
  assert.ok(msgs.includes('2:rate_above_mrp'));
  assert.ok(msgs.includes('3:expiry_unreadable'));
  assert.ok(msgs.includes('3:gst_not_standard'));
  assert.ok(msgs.includes('3:no_batch'));
});

test('no item-name column gives a clear error', () => {
  const r = E.importTable([['Qty', 'MRP'], ['1', '2']], { profile: 'marg_erp', kind: 'stock' });
  assert.equal(r.rows.length, 0);
  assert.equal(r.errors[0].message, 'no_item_name_column');
});

test('unknown profile or kind throws', () => {
  assert.throws(() => E.importTable([], { profile: 'tally' }), /unknown_profile/);
  assert.throws(() => E.exportRows([], { profile: 'marg_erp', kind: 'sales' }), /unknown_kind/);
});

test('export: round trip Marg purchase -> master -> ProfitMaker purchase', () => {
  const { rows } = E.importTable(margPurchase, { profile: 'marg_erp', kind: 'purchase' });
  const out = E.exportRows(rows, { profile: 'profitmaker', kind: 'purchase' });
  assert.deepEqual(out[0], E.PROFILES.profitmaker.exportHeaders.purchase.map(([h]) => h));
  const h = out[0];
  const dolo = out[1];
  assert.equal(dolo[h.indexOf('Product Name')], 'DOLO 650 TAB');
  assert.equal(dolo[h.indexOf('Exp Date')], '03/2028');
  assert.equal(dolo[h.indexOf('Invoice Date')], '20/12/2026');
  assert.equal(dolo[h.indexOf('GST%')], 5);
  // and it reads back in
  const back = E.importTable(out, { profile: 'profitmaker', kind: 'purchase' });
  assert.equal(back.rows.length, 2);
  assert.equal(back.rows[0].expiry, '2028-03-31');
  assert.equal(back.rows[1].rate, 110);
});

test('every profile and kind has a template that imports back cleanly', () => {
  for (const p of Object.keys(E.PROFILES)) {
    for (const k of E.KINDS) {
      const t = E.template(p, k);
      assert.equal(t.length, 2, `${p}/${k}`);
      const r = E.importTable(t, { profile: p, kind: k });
      assert.equal(r.errors.length, 0, `${p}/${k}`);
      assert.equal(r.rows.length, 1, `${p}/${k}`);
      assert.deepEqual(r.unmapped, [], `${p}/${k} unmapped: ${r.unmapped}`);
    }
  }
});

test('CSV output quotes commas and quotes', () => {
  assert.equal(E.toCsv([['a', 'b,c'], ['say "hi"', 1]]), 'a,"b,c"\r\n"say ""hi""",1\r\n');
});

const catalog = [
  { sku_id: 'S1', brand: 'Dolo 650', strength: '650mg', dosage_form: 'tablet', pack: '15 tab', pack_units: 15 },
  { sku_id: 'S2', brand: 'Dolo 650', strength: '650mg', dosage_form: 'tablet', pack: '10 tab', pack_units: 10 },
  { sku_id: 'S3', brand: 'Pan 40', strength: '40mg', dosage_form: 'tablet', pack: '15 tab', pack_units: 15 },
  { sku_id: 'S4', brand: 'Pan D', strength: '', dosage_form: 'capsule', pack: '15 cap', pack_units: 15 },
  { sku_id: 'S5', brand: 'Dolo 500', strength: '500mg', dosage_form: 'tablet', pack: '15 tab', pack_units: 15 },
];

test('SKU match: exact on brand+strength+form+pack, never brand alone', () => {
  const row = { brand: 'DOLO 650 TAB', pack: "15's", pack_units: 15 };
  assert.deepEqual(E.matchSku(row, catalog), { status: 'exact', sku_id: 'S1', candidates: [] });
  // pack unknown -> must confirm, and 500 mg is not offered for a 650 mg line
  const r = E.matchSku({ brand: 'DOLO 650 TAB', pack: '' }, catalog);
  assert.equal(r.status, 'confirm');
  assert.deepEqual(r.candidates.map((c) => c.sku_id).sort(), ['S1', 'S2']);
  // Pan 40 vs Pan D stay apart
  assert.equal(E.matchSku({ brand: 'PAN 40 TAB', pack: '1x15' }, catalog).sku_id, 'S3');
  assert.equal(E.matchSku({ brand: 'PAN D CAP', pack: '1x15' }, catalog).sku_id, 'S4');
  // Pan D with no pack must be confirmed, and Pan 40 is never offered for it
  const pd = E.matchSku({ brand: 'PAN D CAP', pack: '' }, catalog);
  assert.equal(pd.status, 'confirm');
  assert.deepEqual(pd.candidates.map((c) => c.sku_id), ['S4']);
  // nothing similar -> new
  assert.equal(E.matchSku({ brand: 'ZERODOL SP', pack: '10' }, catalog).status, 'new');
});

test('SKU match: a confirmed alias is remembered for the shop', () => {
  const row = { brand: 'PANTOCID-D CAPS', pack: 'Strip 15' }; // the shop's own spelling
  assert.notEqual(E.matchSku(row, catalog).status, 'exact');
  const aliases = E.rememberAlias({}, row, 'S4');
  assert.deepEqual(E.matchSku(row, catalog, aliases), { status: 'alias', sku_id: 'S4', candidates: [] });
  assert.deepEqual(E.matchSku({ brand: 'pantocid-d caps', pack: 'STRIP 15' }, catalog, aliases).sku_id, 'S4');
});
