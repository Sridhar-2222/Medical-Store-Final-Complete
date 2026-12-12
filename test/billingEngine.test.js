'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../lib/billing-engine');

const { computeBill, settlePayments, finalizeBill, computeReturn, summarizeSales, allocate, formatInvoiceNumber, fiscalYearCode, BillingError, pharmacy } = engine;

const TODAY = new Date('2026-12-12T06:00:00Z');

const SKUS = {
  dolo: { id: 'dolo650', name: 'Dolo 650', packSize: 15, dosageForm: 'Tab', gstRate: 5, schedule: 'H' },
  cetirizine: { id: 'cet10', name: 'Cetirizine 10 mg', packSize: 10, dosageForm: 'Tab', gstRate: 5 },
  pan: { id: 'pan40', name: 'Pan 40', packSize: 15, dosageForm: 'Tab', gstRate: 5, schedule: 'H' },
  syrup: { id: 'ascoril', name: 'Ascoril LS', packSize: 1, dosageForm: 'Syp', gstRate: 5 },
};

function demoLines() {
  return [
    pharmacy.pharmacyLine({ sku: SKUS.dolo, batch: { batchNo: 'DL2408', expiry: '08/28', mrpPaise: 4950, costPaise: 3500 }, sale: { lineId: '1', mode: 'loose', quantity: 10 } }, { today: TODAY }).line,
    pharmacy.pharmacyLine({ sku: SKUS.cetirizine, batch: { batchNo: 'CT2601', expiry: '01/28', mrpPaise: 2500, costPaise: 1400 }, sale: { lineId: '2', mode: 'pack', quantity: 1 } }, { today: TODAY }).line,
    pharmacy.pharmacyLine({ sku: SKUS.pan, batch: { batchNo: 'PN2602', expiry: '02/28', mrpPaise: 23250, costPaise: 15000 }, sale: { lineId: '3', mode: 'loose', quantity: 5 } }, { today: TODAY }).line,
  ];
}

function errorCode(fn) {
  try {
    fn();
  } catch (e) {
    assert.ok(e instanceof BillingError, `expected BillingError, got ${e}`);
    return e.code;
  }
  assert.fail('expected an error');
}

test('demo bill from the plan: 135.50 - 10% = 121.95, rounds to 122.00', () => {
  const exact = computeBill({ lines: demoLines(), billDiscount: { percent: 10 } }, { roundTo: 'none' });
  assert.deepEqual(exact.lines.map((l) => l.grossPaise), [3300, 2500, 7750]);
  assert.equal(exact.totals.grossPaise, 13550);
  assert.equal(exact.totals.billDiscountPaise, 1355);
  assert.equal(exact.totals.payablePaise, 12195);

  const rounded = computeBill({ lines: demoLines(), billDiscount: { percent: 10 } }, {});
  assert.equal(rounded.totals.totalPaise, 12195);
  assert.equal(rounded.totals.roundOffPaise, 5);
  assert.equal(rounded.totals.payablePaise, 12200);
  // Bill discount is spread across lines and adds back exactly.
  assert.equal(rounded.lines.reduce((s, l) => s + l.billDiscountSharePaise, 0), 1355);
});

test('GST is taken out of MRP-inclusive prices and split CGST/SGST; inter-state goes to IGST', () => {
  const b = computeBill({ lines: demoLines() }, { roundTo: 'none' });
  for (const l of b.lines) {
    assert.equal(l.taxablePaise + l.cgstPaise + l.sgstPaise, l.netPaise);
    assert.ok(Math.abs(l.cgstPaise - l.sgstPaise) <= 1);
  }
  assert.equal(b.lines[0].taxablePaise, 3143); // 3300 * 100 / 105 = 3142.86
  assert.equal(b.documentType, 'tax_invoice');
  assert.equal(b.taxSummary.length, 1);

  const inter = computeBill({ lines: demoLines() }, { roundTo: 'none', interState: true });
  assert.equal(inter.totals.cgstPaise + inter.totals.sgstPaise, 0);
  assert.equal(inter.totals.igstPaise, b.totals.cgstPaise + b.totals.sgstPaise);
});

test('composition / unregistered dealers issue a bill of supply with no tax', () => {
  const b = computeBill({ lines: demoLines() }, { taxMode: 'composition' });
  assert.equal(b.documentType, 'bill_of_supply');
  assert.equal(b.totals.cgstPaise + b.totals.sgstPaise + b.totals.igstPaise, 0);
  assert.equal(b.totals.taxablePaise, b.totals.totalPaise);
  assert.ok(b.lines.every((l) => l.gstRate === 0));
});

test('loose sale from an odd pack price rounds once per line', () => {
  const { line } = pharmacy.pharmacyLine({ sku: { id: 'x', name: 'Odd Tab', packSize: 15, dosageForm: 'Tab', gstRate: 5 }, batch: { batchNo: 'B1', expiry: '12/27', mrpPaise: 3500 }, sale: { mode: 'loose', quantity: 7 } }, { today: TODAY });
  const b = computeBill({ lines: [line] }, { roundTo: 'none' });
  assert.equal(b.lines[0].grossPaise, 1633); // 35.00 * 7 / 15 = 16.333
});

test('allocate always sums exactly', () => {
  assert.deepEqual(allocate(100, [1, 1, 1]), [34, 33, 33]);
  assert.equal(allocate(1355, [3300, 2500, 7750]).reduce((a, b) => a + b, 0), 1355);
  assert.deepEqual(allocate(0, [5, 5]), [0, 0]);
});

test('pharmacy guards: above MRP, expired, unknown expiry, loose syrup, schedule notice, near expiry', () => {
  const batch = { batchNo: 'B1', expiry: '12/27', mrpPaise: 1000 };
  assert.equal(errorCode(() => pharmacy.pharmacyLine({ sku: SKUS.cetirizine, batch, sale: { quantity: 1, ratePaise: 1001 } }, { today: TODAY })), 'ABOVE_MRP');
  assert.equal(errorCode(() => pharmacy.pharmacyLine({ sku: SKUS.cetirizine, batch: { ...batch, expiry: '11/26' }, sale: { quantity: 1 } }, { today: TODAY })), 'EXPIRED');
  assert.equal(errorCode(() => pharmacy.pharmacyLine({ sku: SKUS.cetirizine, batch: { ...batch, expiry: '' }, sale: { quantity: 1 } }, { today: TODAY })), 'UNKNOWN_EXPIRY');
  assert.equal(errorCode(() => pharmacy.pharmacyLine({ sku: SKUS.syrup, batch, sale: { mode: 'loose', quantity: 1 } }, { today: TODAY })), 'LOOSE_NOT_ALLOWED');

  const sched = pharmacy.pharmacyLine({ sku: SKUS.pan, batch: { ...batch, expiry: '12/26' }, sale: { quantity: 1 } }, { today: TODAY });
  assert.deepEqual(sched.notices.map((n) => n.code).sort(), ['NEAR_EXPIRY', 'PRESCRIPTION_REQUIRED']);
  assert.equal(sched.register, false);
  const h1 = pharmacy.pharmacyLine({ sku: { ...SKUS.pan, schedule: 'H1' }, batch, sale: { quantity: 1 } }, { today: TODAY });
  assert.equal(h1.register, true);
  assert.deepEqual(pharmacy.missingRegisterFields({ patientName: 'A B' }), ['prescriberName', 'prescriberAddress']);
});

test('earliest-expiry-first suggestion skips expired and unknown batches', () => {
  const s = pharmacy.suggestBatches(
    [
      { batchNo: 'LATE', expiry: '12/28', stockUnits: 100 },
      { batchNo: 'OLD', expiry: '10/26', stockUnits: 50 },
      { batchNo: 'SOON', expiry: '12/26', stockUnits: 8 },
      { batchNo: 'NOEXP', expiry: null, stockUnits: 5 },
      { batchNo: 'EMPTY', expiry: '01/27', stockUnits: 0 },
    ],
    20,
    TODAY,
  );
  assert.deepEqual(s.allocations.map((a) => [a.batchNo, a.units, a.nearExpiry]), [['SOON', 8, true], ['LATE', 12, false]]);
  assert.equal(s.shortfallUnits, 0);
  assert.deepEqual(s.skipped.map((x) => x.reason).sort(), ['expired', 'unknown_expiry']);
  assert.equal(pharmacy.suggestBatches([{ batchNo: 'A', expiry: '12/28', stockUnits: 3 }], 5, TODAY).shortfallUnits, 2);
});

test('payments: split, change, credit rules', () => {
  assert.deepEqual(settlePayments(12200, [{ mode: 'cash', amountPaise: 20000 }]), { cashPaise: 12200, upiPaise: 0, cardPaise: 0, creditPaise: 0, collectedPaise: 12200, changePaise: 7800, paymentStatus: 'paid' });
  const split = settlePayments(12200, [{ mode: 'upi', amountPaise: 10000 }, { mode: 'cash', amountPaise: 2200 }]);
  assert.equal(split.paymentStatus, 'paid');
  assert.equal(errorCode(() => settlePayments(12200, [{ mode: 'upi', amountPaise: 13000 }])), 'OVERPAID');
  assert.equal(errorCode(() => settlePayments(12200, [{ mode: 'cash', amountPaise: 12000 }])), 'UNDERPAID');
  assert.equal(errorCode(() => settlePayments(12200, [{ mode: 'credit', amountPaise: 12200 }])), 'CREDIT_NEEDS_CUSTOMER');
  const part = settlePayments(12200, [{ mode: 'cash', amountPaise: 5000 }, { mode: 'credit', amountPaise: 7200 }], { customerId: '9xxxxxxxx0' });
  assert.equal(part.paymentStatus, 'partly_paid');
  assert.equal(part.collectedPaise, 5000);
  assert.equal(errorCode(() => settlePayments(100, [])), 'NO_PAYMENT');
});

test('invoice numbers: per-device series, financial year switches at IST midnight on 1 April', () => {
  assert.equal(fiscalYearCode('2026-12-12T10:00:00Z'), '2627');
  assert.equal(fiscalYearCode('2027-03-31T18:29:00Z'), '2627'); // 23:59 IST 31 Mar
  assert.equal(fiscalYearCode('2027-03-31T18:31:00Z'), '2728'); // 00:01 IST 1 Apr
  const n = formatInvoiceNumber({ prefix: 'BP', deviceCode: '1', date: TODAY, sequence: 123 });
  assert.equal(n, 'BP1/2627/000123');
  assert.ok(n.length <= 16);
  assert.equal(errorCode(() => formatInvoiceNumber({ prefix: 'BHAROSE', deviceCode: '12', date: TODAY, sequence: 1 })), 'INVALID_SERIES');
});

test('profit uses taxable value minus cost; missing cost marks profit incomplete; warnings fire', () => {
  const b = computeBill({ lines: demoLines() }, { roundTo: 'none' });
  assert.equal(b.totals.profitComplete, true);
  // Dolo: 10 tabs, cost 35.00 per 15 -> 2333; taxable 3143 -> profit 810
  assert.equal(b.lines[0].costPaise, 2333);
  assert.equal(b.lines[0].profitPaise, 810);

  const noCost = computeBill({ lines: [{ id: 'a', name: 'Item', quantity: 1, pricePaise: 1000 }] }, {});
  assert.equal(noCost.totals.profitComplete, false);
  assert.equal(noCost.totals.profitPaise, null);

  const loss = computeBill({ lines: [{ id: 'a', name: 'Item', quantity: 1, pricePaise: 1000, costPaise: 900, discount: { percent: 20 } }] }, { maxDiscountPercent: 15, taxMode: 'composition' });
  assert.deepEqual(loss.warnings.map((w) => w.code).sort(), ['BELOW_COST', 'DISCOUNT_ABOVE_LIMIT']);
});

test('input validation', () => {
  assert.equal(errorCode(() => computeBill({ lines: [] }, {})), 'EMPTY_BILL');
  assert.equal(errorCode(() => computeBill({ lines: [{ name: 'X', quantity: 1.5, pricePaise: 100 }] }, {})), 'INVALID_QUANTITY');
  assert.equal(errorCode(() => computeBill({ lines: [{ name: 'X', quantity: 1, pricePaise: 10.5 }] }, {})), 'INVALID_PRICE');
  assert.equal(errorCode(() => computeBill({ lines: [{ id: 'a', name: 'X', quantity: 1, pricePaise: 1 }, { id: 'a', name: 'Y', quantity: 1, pricePaise: 1 }] }, {})), 'DUPLICATE_LINE_ID');
  assert.equal(errorCode(() => computeBill({ lines: [{ name: 'X', quantity: 1, pricePaise: 1 }], billDiscount: { percent: 5, amountPaise: 5 } }, {})), 'INVALID_DISCOUNT');
  assert.equal(errorCode(() => computeBill({ lines: [{ name: 'X', quantity: 1, pricePaise: 1 }] }, { taxMode: 'vat' })), 'INVALID_SETTINGS');
});

function demoDraft(extra = {}) {
  return {
    clientBillId: '6f1c2c1e-4b8a-4c1e-9a52-2f4f7f0b8e11',
    createdAt: TODAY.toISOString(),
    deviceCode: '1',
    invoicePrefix: 'BP',
    sequence: 1,
    lines: demoLines(),
    billDiscount: { percent: 10 },
    payments: [{ mode: 'upi', amountPaise: 12200 }],
    ...extra,
  };
}

test('finalized bills are frozen, reprint-safe, and estimates stay separate from verified sales', () => {
  const bill = finalizeBill(demoDraft(), {});
  assert.equal(bill.invoiceNumber, 'BP1/2627/000001');
  assert.equal(bill.verified, true);
  assert.ok(Object.isFrozen(bill) && Object.isFrozen(bill.lines[0]) && Object.isFrozen(bill.totals));
  assert.throws(() => {
    'use strict';
    bill.totals.payablePaise = 1;
  });
  // Same items -> same fingerprint (duplicate warning); different items -> different.
  const again = finalizeBill(demoDraft({ clientBillId: '7f1c2c1e-4b8a-4c1e-9a52-2f4f7f0b8e11', sequence: 2 }), {});
  assert.equal(again.fingerprint, bill.fingerprint);

  const estimate = finalizeBill(demoDraft({ clientBillId: '8f1c2c1e-4b8a-4c1e-9a52-2f4f7f0b8e11', sequence: 3, source: 'handwritten_estimate' }), {});
  assert.equal(estimate.verified, false);
  const s = summarizeSales([bill, estimate]);
  assert.equal(s.verified.bills, 1);
  assert.equal(s.estimated.bills, 1);
  assert.equal(s.verified.payablePaise, 12200);

  assert.equal(errorCode(() => finalizeBill(demoDraft({ clientBillId: 'abc' }), {})), 'INVALID_BILL_ID');
});

test('returns: partial then remaining refund exactly the line, never more than sold', () => {
  const bill = finalizeBill(demoDraft({ payments: [{ mode: 'upi', amountPaise: 12195 }] }), { roundTo: 'none' });
  const pan = bill.lines.find((l) => l.id === '3');
  const first = computeReturn(bill, [{ lineId: '3', quantity: 2 }]);
  assert.equal(first.documentType, 'credit_note');
  const r1 = first.lines[0];
  const previous = { 3: { quantity: 2, netPaise: r1.netPaise, taxablePaise: r1.taxablePaise, cgstPaise: r1.cgstPaise, sgstPaise: r1.sgstPaise, igstPaise: r1.igstPaise, costPaise: r1.costPaise } };
  const rest = computeReturn(bill, [{ lineId: '3', quantity: 3 }], previous);
  for (const k of ['netPaise', 'taxablePaise', 'cgstPaise', 'sgstPaise', 'costPaise']) {
    assert.equal(r1[k] + rest.lines[0][k], pan[k], k);
  }
  assert.equal(errorCode(() => computeReturn(bill, [{ lineId: '3', quantity: 4 }], previous)), 'INVALID_RETURN_QUANTITY');
  assert.equal(errorCode(() => computeReturn(bill, [{ lineId: '9', quantity: 1 }])), 'UNKNOWN_LINE');
});
