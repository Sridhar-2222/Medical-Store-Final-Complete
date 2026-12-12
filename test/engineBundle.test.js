'use strict';

// The browser bundle must be current and must give byte-identical bills to the Node engine.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { build, OUT } = require('../tools/build-engine.cjs');
const nodeEngine = require('../lib/billing-engine');

function loadBundle() {
  const sandbox = { TextEncoder, crypto: globalThis.crypto, console };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(OUT, 'utf8'), sandbox);
  return sandbox.BillingEngine;
}

test('app/vendor/billing-engine.js is up to date (run: node tools/build-engine.cjs)', () => {
  assert.equal(fs.readFileSync(OUT, 'utf8'), build());
});

test('browser bundle and Node engine produce identical finalized bills and receipts', () => {
  const web = loadBundle();
  const make = (E) => {
    const T = new Date('2026-12-12T06:00:00Z');
    const sku = { id: 'pan40', name: 'Pan 40', packSize: 15, dosageForm: 'Tab', category: 'branded', schedule: 'H' };
    const line = E.pharmacy.pharmacyLine({ sku, batch: { batchNo: 'PN1', expiry: '02/28', mrpPaise: 23250, costPaise: 15000 }, sale: { lineId: '1', mode: 'loose', quantity: 7 } }, { today: T, customer: { tier: 'regular' } }).line;
    const { bill } = E.pharmacy.finalizePharmacyBill({ clientBillId: '6f1c2c1e-4b8a-4c1e-9a52-2f4f7f0b8e11', createdAt: T.toISOString(), deviceCode: '1', invoicePrefix: 'CC', sequence: 3, lines: [line], payments: [{ mode: 'cash', amountPaise: 20000 }] }, E.pharmacy.pharmacySettings({ gstBilling: true }));
    return { bill: JSON.parse(JSON.stringify(bill)), receipt: E.receipt.renderReceipt(bill, { name: 'Shop' }) };
  };
  const a = make(nodeEngine);
  const b = make(web);
  assert.deepEqual(b.bill, a.bill);
  assert.equal(b.receipt, a.receipt);
  assert.equal(b.bill.fingerprint.length, 64); // SHA-256 shim matches node:crypto
});
