'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { pharmacy, receipt, daybook, finalizeBill, BillingError, toEscPos } = require('../lib/billing-engine');

const TODAY = new Date('2026-12-12T06:00:00Z');
const BILL_ID = (n) => `6f1c2c1e-4b8a-4c1e-9a52-2f4f7f0b8e${String(n).padStart(2, '0')}`;

const PAN = { id: 'pan40', name: 'Pan 40', packSize: 15, dosageForm: 'Tab', category: 'branded', schedule: 'H' };
const GENERIC = { id: 'gpcm', name: 'Paracetamol 650 (generic)', packSize: 10, dosageForm: 'Tab', category: 'generic' };
const H1 = { id: 'zolfresh', name: 'Zolpidem 10', packSize: 10, dosageForm: 'Tab', category: 'branded', schedule: 'H1' };
const batch = (extra = {}) => ({ batchNo: 'B1', expiry: '12/28', mrpPaise: 10000, ...extra });

function errorCode(fn) {
  try {
    fn();
  } catch (e) {
    assert.ok(e instanceof BillingError, `expected BillingError, got ${e}`);
    return e.code;
  }
  assert.fail('expected an error');
}

test('pharmacy default is composition (bill of supply); GST billing only when the chemist turns it on', () => {
  assert.equal(pharmacy.pharmacySettings().taxMode, 'composition');
  assert.equal(pharmacy.pharmacySettings({ gstBilling: true }).taxMode, 'regular');
  assert.equal(pharmacy.pharmacySettings().roundTo, 'rupee');
});

test('GST defaults to 5% on sales lines when the product has no rate', () => {
  const { line } = pharmacy.pharmacyLine({ sku: PAN, batch: batch(), sale: { quantity: 1 } }, { today: TODAY });
  assert.equal(line.gstRate, 5);
  const zero = pharmacy.pharmacyLine({ sku: { ...PAN, gstRate: 0 }, batch: batch(), sale: { quantity: 1 } }, { today: TODAY });
  assert.equal(zero.line.gstRate, 0);
});

test('automatic discount by patient profile and product: 10 / 15 / 20, special category across all products', () => {
  const pct = (sku, tier) => pharmacy.pharmacyLine({ sku, batch: batch(), sale: { quantity: 1 } }, { today: TODAY, customer: { tier } }).autoDiscount.percent;
  assert.equal(pct(PAN, 'walk_in'), 10);
  assert.equal(pct(PAN, 'regular'), 15);
  assert.equal(pct(PAN, 'chronic'), 15);
  assert.equal(pct(PAN, 'senior'), 15);
  assert.equal(pct(GENERIC, 'walk_in'), 20);
  assert.equal(pct(PAN, 'special'), 20);
  assert.equal(pct({ ...PAN, category: 'otc' }, 'special'), 20);
  // Staff-typed discount wins over the rule; no customer context means no automatic discount.
  const typed = pharmacy.pharmacyLine({ sku: PAN, batch: batch(), sale: { quantity: 1, discount: { percent: 5 } } }, { today: TODAY, customer: { tier: 'special' } });
  assert.deepEqual(typed.line.discount, { percent: 5 });
  assert.equal(typed.autoDiscount, null);
  assert.equal(pharmacy.pharmacyLine({ sku: PAN, batch: batch(), sale: { quantity: 1 } }, { today: TODAY }).line.discount, null);
});

test('automatic discount steps down so the sale never goes below cost', () => {
  // MRP 100, cost 82 (composition: compare against GST-inclusive cost). 20% -> 80 loss, 15% -> 85 ok.
  const r = pharmacy.pharmacyLine({ sku: GENERIC, batch: batch({ costPaise: 8200 }), sale: { quantity: 1, mode: 'pack' } }, { today: TODAY, customer: { tier: 'walk_in' }, taxMode: 'composition' });
  assert.equal(r.autoDiscount.percent, 15);
  assert.equal(r.autoDiscount.reducedForCost, true);
  assert.ok(r.notices.some((n) => n.code === 'DISCOUNT_REDUCED'));
  const none = pharmacy.pharmacyLine({ sku: GENERIC, batch: batch({ costPaise: 9900 }), sale: { quantity: 1 } }, { today: TODAY, customer: { tier: 'walk_in' } });
  assert.equal(none.autoDiscount.percent, 0);
});

test('Schedule H1 cannot be billed without register details, nor on a handwritten estimate', () => {
  const { line } = pharmacy.pharmacyLine({ sku: H1, batch: batch(), sale: { lineId: '1', quantity: 1 } }, { today: TODAY });
  const draft = { clientBillId: BILL_ID(1), createdAt: TODAY.toISOString(), deviceCode: '1', sequence: 1, lines: [line], payments: [{ mode: 'cash', amountPaise: 10000 }] };
  const settings = pharmacy.pharmacySettings();
  assert.equal(errorCode(() => pharmacy.finalizePharmacyBill(draft, settings)), 'REGISTER_REQUIRED');
  assert.equal(errorCode(() => pharmacy.finalizePharmacyBill({ ...draft, source: 'handwritten_estimate', register: { patientName: 'Ravi K', prescriberName: 'Dr Rao', prescriberAddress: 'Kukatpally' } }, settings)), 'REGISTER_ITEM_IN_ESTIMATE');
  const ok = pharmacy.finalizePharmacyBill({ ...draft, register: { patientName: 'Ravi K', prescriberName: 'Dr Rao', prescriberAddress: 'Kukatpally, Hyderabad' } }, settings);
  assert.equal(ok.registerEntries.length, 1);
  assert.equal(ok.registerEntries[0].drugName, 'Zolpidem 10');
  assert.equal(ok.registerEntries[0].invoiceNumber, ok.bill.invoiceNumber);
  // Patient details stay out of the bill itself.
  assert.ok(!JSON.stringify(ok.bill).includes('Ravi'));
});

function sampleBill(settings, extra = {}) {
  const lines = [
    pharmacy.pharmacyLine({ sku: PAN, batch: { batchNo: 'PN2602', expiry: '02/28', mrpPaise: 23250 }, sale: { lineId: '1', mode: 'loose', quantity: 5 } }, { today: TODAY, customer: { tier: 'walk_in' } }).line,
    pharmacy.pharmacyLine({ sku: GENERIC, batch: { batchNo: 'GP11', expiry: '06/28', mrpPaise: 3000 }, sale: { lineId: '2', mode: 'pack', quantity: 2 } }, { today: TODAY, customer: { tier: 'walk_in' } }).line,
  ];
  return pharmacy.finalizePharmacyBill({ clientBillId: BILL_ID(2), createdAt: TODAY.toISOString(), deviceCode: '1', invoicePrefix: 'BP', sequence: 7, lines, payments: [{ mode: 'cash', amountPaise: 20000 }], ...extra }, settings).bill;
}

test('receipt: bill of supply with composition declaration, fits 58 mm, duplicate copy marked', () => {
  const bill = sampleBill(pharmacy.pharmacySettings());
  const shop = { name: 'Bharose Pharma', address: 'Main Road, Hyderabad', phone: '040-0000000', gstin: '36ABCDE1234F1Z5', drugLicence: 'TS/HYD/20B-0000, 21B-0000' };
  const text = receipt.renderReceipt(bill, shop, { width: 32 });
  assert.ok(text.includes('BILL OF SUPPLY'));
  assert.ok(text.replace(/\s+/g, ' ').includes(receipt.COMPOSITION_DECLARATION));
  assert.ok(text.includes('BP1/2627/000007'));
  assert.ok(text.includes('NET PAYABLE'));
  assert.ok(text.includes('Change returned'));
  assert.ok(text.split('\n').every((l) => l.length <= 32), 'every line fits 32 columns');
  assert.ok(/^[\x20-\x7E\n]*$/.test(text), 'ASCII only');
  assert.ok(!text.includes('DUPLICATE'));
  assert.ok(receipt.renderReceipt(bill, shop, { copy: 'duplicate' }).includes('DUPLICATE COPY'));

  const gst = sampleBill(pharmacy.pharmacySettings({ gstBilling: true }));
  const t2 = receipt.renderReceipt(gst, shop, { width: 48 });
  assert.ok(t2.includes('TAX INVOICE') && t2.includes('CGST 2.5%') && t2.includes('SGST 2.5%'));
  assert.ok(t2.split('\n').every((l) => l.length <= 48));

  const bytes = receipt.toEscPos(text);
  assert.deepEqual([...bytes.subarray(0, 2)], [0x1b, 0x40]);
  assert.deepEqual([...bytes.subarray(-4)], [0x1d, 0x56, 0x42, 0x00]);
  assert.equal(toEscPos, undefined); // ESC/POS lives under receipt, not the core namespace
});

test('end-of-day consolidation keeps handmade estimates apart from verified bills', () => {
  const verifiedBill = sampleBill(pharmacy.pharmacySettings());
  const day = daybook.consolidateDay({
    date: '2026-12-12',
    bills: [verifiedBill],
    estimates: [
      { id: 'e1', createdAt: '2026-12-12T08:00:00Z', amountPaise: 12000, paymentMode: 'cash' },
      { id: 'e2', createdAt: '2026-12-12T09:00:00Z', amountPaise: 45000, paymentMode: 'upi', items: [{ skuId: 'pan40', name: 'Pan 40', quantity: 15, amountPaise: 23250 }] },
      { id: 'e3', createdAt: '2026-12-11T09:00:00Z', amountPaise: 5000 },
    ],
  });
  assert.equal(day.verified.bills, 1);
  assert.equal(day.estimated.entries, 2);
  assert.equal(day.estimated.totalPaise, 57000);
  assert.equal(day.estimated.itemizedPaise, 23250);
  assert.equal(day.estimated.unitemizedPaise, 33750);
  assert.equal(day.estimated.smallSupplyEntries, 1);
  assert.deepEqual(day.estimated.needOwnBill, [{ id: 'e2', amountPaise: 45000 }]);
  assert.equal(day.outsideDate, 1);
  assert.equal(day.consolidatedEntry.forGstFiling, false);
  assert.equal(day.consolidatedEntry.date, '2026-12-12');
  assert.equal(day.dayTotalPaise, verifiedBill.totals.payablePaise + 57000);
  assert.equal(day.warnings[0].code, 'NEEDS_OWN_BILL');
  // A bill at 00:30 IST belongs to the India date, not the UTC date.
  assert.equal(daybook.istDate('2026-12-11T19:00:00Z'), '2026-12-12');
});

test('period reconciliation against stock flags unrecorded sales', () => {
  const r = daybook.reconcilePeriod([
    { skuId: 'pan40', name: 'Pan 40', openingUnits: 150, purchasedUnits: 300, closingUnits: 120, verifiedSoldUnits: 200, estimatedSoldUnits: 128 },
    { skuId: 'dolo', name: 'Dolo 650', openingUnits: 90, purchasedUnits: 450, closingUnits: 60, verifiedSoldUnits: 300, estimatedSoldUnits: 100 },
    { skuId: 'cet', name: 'Cetirizine', openingUnits: 50, purchasedUnits: 0, closingUnits: 40, verifiedSoldUnits: 5, estimatedSoldUnits: 20 },
  ]);
  const byId = Object.fromEntries(r.rows.map((x) => [x.skuId, x]));
  assert.equal(byId.pan40.status, 'matched'); // 330 left the shelf, 328 recorded
  assert.equal(byId.dolo.status, 'under_recorded'); // 480 left, 400 recorded
  assert.equal(byId.dolo.gapUnits, 80);
  assert.equal(byId.cet.status, 'over_recorded'); // 10 left, 25 recorded
  assert.equal(r.rows[0].skuId, 'dolo'); // biggest gap first
  assert.equal(errorCode(() => daybook.reconcilePeriod([{ name: 'X', openingUnits: -1 }])), 'INVALID_STOCK');
});

test('finalizeBill still works directly for non-pharmacy retail', () => {
  const bill = finalizeBill({ clientBillId: BILL_ID(9), createdAt: TODAY.toISOString(), deviceCode: 'K1', sequence: 1, lines: [{ id: 'a', name: 'Notebook', quantity: 2, pricePaise: 4500, gstRate: 12 }], payments: [{ mode: 'upi', amountPaise: 9000 }] }, { taxMode: 'regular' });
  assert.equal(bill.totals.payablePaise, 9000);
});
