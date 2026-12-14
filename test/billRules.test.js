'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const r = require('../lib/billRules');

const dolo = { sku_id: 'dolo', brand_name: 'Dolo 650', salt_composition: 'Paracetamol 650mg', dosage_form: 'Tab', pack_size: 15, pack_label: 'Strip of 15 tablets', mrp: 33.6 };
const pand = { sku_id: 'pand', brand_name: 'Pan-D', salt_composition: 'Pantoprazole 40mg + Domperidone 30mg', dosage_form: 'Cap', pack_size: 15, pack_label: 'Strip of 15 capsules', mrp: 228 };
const pan40 = { sku_id: 'pan40', brand_name: 'Pan 40', salt_composition: 'Pantoprazole 40mg', dosage_form: 'Tab', pack_size: 15, pack_label: 'Strip of 15 tablets', mrp: 155 };
const ascoril = { sku_id: 'asc', brand_name: 'Ascoril LS', salt_composition: 'Ambroxol 30mg + Levosalbutamol 1mg + Guaiphenesin 50mg per 5ml', dosage_form: 'Syp', pack_size: 100, pack_label: 'Bottle of 100 ml', mrp: 118 };
const c = (sku, score, source = 'brand') => ({ ...sku, similarity_score: score, match_source: source });
const line = (o) => ({ raw_name: 'x', strength: null, dosage_form: 'Tab', quantity: 10, quantity_unit: 'units', free_quantity: null, ai_confidence: 0.9, ...o });

test('parseCommand grammar', () => {
  assert.deepEqual(r.parseCommand('UNDO'), { type: 'undo' });
  assert.deepEqual(r.parseCommand(' help '), { type: 'help' });
  assert.deepEqual(r.parseCommand('?'), { type: 'help' });
  assert.deepEqual(r.parseCommand('pending'), { type: 'pending' });
  assert.deepEqual(r.parseCommand('S'), { type: 'set_type', billType: 'sale' });
  assert.deepEqual(r.parseCommand('Purchase'), { type: 'set_type', billType: 'purchase' });
  assert.deepEqual(r.parseCommand('2a'), { type: 'choose', lineNo: 2, option: 0 });
  assert.deepEqual(r.parseCommand('12 C'), { type: 'choose', lineNo: 12, option: 2 });
  assert.deepEqual(r.parseCommand('3x'), { type: 'skip', lineNo: 3 });
  assert.deepEqual(r.parseCommand('4 N'), { type: 'new', lineNo: 4 });
  assert.deepEqual(r.parseCommand('2Q15'), { type: 'quantity', lineNo: 2, quantity: 15 });
  assert.deepEqual(r.parseCommand('2 q 15'), { type: 'quantity', lineNo: 2, quantity: 15 });
  assert.deepEqual(r.parseCommand('2 dolo 650'), { type: 'search', lineNo: 2, query: 'dolo 650' });
  assert.equal(r.parseCommand('hello'), null);
  assert.equal(r.parseCommand('ok thanks'), null);
  assert.equal(r.parseCommand('2'), null);
  assert.equal(r.parseCommand(''), null);
});

test('app link commands', () => {
  assert.deepEqual(r.parseCommand('CHEMIST'), { type: 'link', target: 'chemist' });
  assert.deepEqual(r.parseCommand(' stock '), { type: 'link', target: 'stock' });
  assert.deepEqual(r.parseCommand('Billing'), { type: 'link', target: 'billing' });
  assert.deepEqual(r.parseCommand('స్టాక్'), { type: 'link', target: 'stock' });
  assert.equal(r.parseCommand('stock dolo'), null);
  assert.match(r.linkText('chemist'), /\/app\/$/);
  assert.match(r.linkText('stock'), /\/app\/\?open=stock$/);
  assert.match(r.linkText('billing', 'https://x.in/app'), /^\*.+\*\nhttps:\/\/x\.in\/app\/\?open=billing$/);
  assert.equal(r.linkText('nope'), null);
});

test('billTypeFromCaption', () => {
  assert.equal(r.billTypeFromCaption('sale'), 'sale');
  assert.equal(r.billTypeFromCaption('S'), 'sale');
  assert.equal(r.billTypeFromCaption('purchase from distributor'), 'purchase');
  assert.equal(r.billTypeFromCaption('P'), 'purchase');
  assert.equal(r.billTypeFromCaption('pan d bill'), null);
  assert.equal(r.billTypeFromCaption(''), null);
  assert.equal(r.billTypeFromCaption(undefined), null);
});

test('parseExpiry formats', () => {
  assert.equal(r.parseExpiry('06/28'), '2028-06-30');
  assert.equal(r.parseExpiry('6/2028'), '2028-06-30');
  assert.equal(r.parseExpiry('JUN-2028'), '2028-06-30');
  assert.equal(r.parseExpiry('Feb 28'), '2028-02-29');
  assert.equal(r.parseExpiry('2027-11'), '2027-11-30');
  assert.equal(r.parseExpiry('15/03/2027'), '2027-03-15');
  assert.equal(r.parseExpiry('13/28'), null);
  assert.equal(r.parseExpiry('soon'), null);
  assert.equal(r.parseExpiry(null), null);
});

test('sanitizeBill cleans and clamps', () => {
  const out = r.sanitizeBill({
    is_bill: true,
    bill_type: 'unknown',
    supplier_name: 'ABC Pharma',
    bill_date: '05/12/26',
    bill_total: '1,240.50',
    lines: [
      { raw_name: '  Dolo   650 ', dosage_form: 'Tab', quantity: '10', quantity_unit: 'units', ai_confidence: 1.4, pack_size: 15, mrp: '₹33.60', expiry: '06/28' },
      { raw_name: 'x', ai_confidence: 0.9 },
      { raw_name: 'Pan-D', dosage_form: 'Capsule', quantity: -3, quantity_unit: 'strips', ai_confidence: 'bad' },
    ],
  });
  assert.equal(out.bill_type, null);
  assert.equal(out.supplier_name, null, 'supplier only kept for purchase bills');
  assert.equal(out.bill_date, '2026-12-05');
  assert.equal(out.bill_total, 1240.5);
  assert.equal(out.lines.length, 2);
  assert.equal(out.lines[0].raw_name, 'Dolo 650');
  assert.equal(out.lines[0].quantity, 10);
  assert.equal(out.lines[0].ai_confidence, 1);
  assert.equal(out.lines[0].mrp, 33.6);
  assert.equal(out.lines[0].expiry, '2028-06-30');
  assert.equal(out.lines[1].dosage_form, 'Other');
  assert.equal(out.lines[1].quantity, null);
  assert.equal(out.lines[1].quantity_unit, 'unknown');
  assert.equal(out.lines[1].ai_confidence, 0);
});

test('routeBillLine: same gate as prescriptions, alias counts as brand', () => {
  assert.equal(r.routeBillLine(line({ raw_name: 'Dolo 650' }), [c(dolo, 1)]).status, 'auto_matched');
  assert.equal(r.routeBillLine(line({ raw_name: 'Dolo 650', ai_confidence: 0.5 }), [c(dolo, 1)]).status, 'needs_review');
  assert.equal(r.routeBillLine(line({ raw_name: 'Pantop D' }), [c(pand, 1, 'alias'), c(pan40, 0.32)]).status, 'auto_matched');
  assert.equal(r.routeBillLine(line({ raw_name: 'Paracetamol 650' }), [c(dolo, 1, 'salt')]).status, 'needs_review');
  assert.equal(r.routeBillLine(line({ raw_name: 'Pan' }), [c(pand, 0.9), c(pan40, 0.88)]).status, 'needs_review');
  assert.equal(r.routeBillLine(line({ raw_name: 'Dolo 500' }), [c(dolo, 0.9)]).status, 'needs_review');
  const manual = r.routeBillLine(line({ raw_name: 'Pantop D' }), [c(pand, 0.5), c(dolo, 0.2)]);
  assert.equal(manual.status, 'manual_required');
  assert.equal(manual.confirmed_sku_id, null, 'never auto-selected');
  assert.deepEqual(manual.candidates.map((x) => x.sku_id), ['pand'], 'weak "maybe" options kept, <30% dropped');
  assert.equal(r.routeBillLine(line({}), []).status, 'manual_required');
});

test('toStockUnits', () => {
  assert.equal(r.toStockUnits(line({ quantity: 10, quantity_unit: 'units' }), dolo, 'sale'), 10);
  assert.equal(r.toStockUnits(line({ quantity: 2, quantity_unit: 'packs' }), dolo, 'sale'), 30);
  assert.equal(r.toStockUnits(line({ quantity: 6, quantity_unit: 'unknown' }), dolo, 'sale'), 6);
  assert.equal(r.toStockUnits(line({ quantity: 10, quantity_unit: 'unknown', free_quantity: 1 }), dolo, 'purchase'), 165);
  assert.equal(r.toStockUnits(line({ quantity: 3, quantity_unit: 'packs' }), ascoril, 'purchase'), 3);
  assert.equal(r.toStockUnits(line({ quantity: 1, quantity_unit: 'units' }), ascoril, 'sale'), 1);
  assert.equal(r.toStockUnits(line({ quantity: 10, free_quantity: 5 }), dolo, 'sale'), 10, 'free qty ignored on sales');
  assert.equal(r.toStockUnits(line({ quantity: null }), dolo, 'sale'), null);
});

test('formatBillSummary', () => {
  const bill = { status: 'pending', bill_type: 'sale' };
  const lines = [
    { line_no: 1, raw_name: 'Dolo 650', strength: null, status: 'auto_matched', applied: true, units: 10, confirmed_sku_id: 'dolo', candidates: [] },
    { line_no: 2, raw_name: 'Pantop D', strength: null, status: 'needs_review', applied: false, units: null, quantity: 1, quantity_unit: 'packs', confirmed_sku_id: null, route_reason: 'match 50%', candidates: [c(pand, 0.5), c(pan40, 0.32)] },
    { line_no: 3, raw_name: 'Monticope', strength: null, status: 'manual_required', applied: false, units: null, quantity: 10, quantity_unit: 'units', confirmed_sku_id: null, route_reason: 'not in catalog', candidates: [] },
  ];
  const text = r.formatBillSummary(bill, lines, new Map([['dolo', dolo]]));
  assert.match(text, /SALE \(stock out\)/);
  assert.match(text, /Dolo 650 −10 tabs/);
  assert.match(text, /\*2\)\* "Pantop D" ×1 pack/);
  assert.match(text, /A\) Pan-D 50%/);
  assert.match(text, /\*3\)\* "Monticope"/);
  assert.doesNotMatch(text, /Maybe: A\) Pan-D/, 'review lines are not labelled maybe');
  assert.match(text, /not in catalog/);
  assert.doesNotMatch(text, /3N/, 'N only offered on purchase bills');
  assert.match(text, /UNDO/);

  const awaiting = r.formatBillSummary({ status: 'awaiting_type', bill_type: null }, lines, new Map());
  assert.match(awaiting, /Reply \*S\* or \*P\*/);

  const purchaseText = r.formatBillSummary({ status: 'pending', bill_type: 'purchase' }, lines, new Map([['dolo', dolo]]));
  assert.match(purchaseText, /Dolo 650 \+10 tabs/);
  assert.match(purchaseText, /3N/);
});
