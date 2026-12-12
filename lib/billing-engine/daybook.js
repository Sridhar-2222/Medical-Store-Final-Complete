'use strict';

/**
 * Daily book for handmade bills.
 *
 * Counter staff may write a quick handmade bill without full details. Those are entered
 * the same day as estimates (photo, voice or amount only) and closed into one
 * end-of-day consolidated entry. Before the chemist hands books to the auditor or files
 * GST, the period is reconciled against stock (opening + purchases - closing), which
 * shows how much of the stock movement the bills actually explain.
 *
 * Nothing here creates back-dated individual invoices: each day's consolidated entry
 * carries that day's date and only what was recorded that day.
 */

const { BillingError } = require('./core');

/** Supplies below this value to unregistered buyers may go into a daily consolidated document (confirm with the CA). */
const SMALL_SUPPLY_LIMIT_PAISE = 20000;

function istDate(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new BillingError('INVALID_DATE', `Not a date: ${value}`);
  return new Date(d.getTime() + 330 * 60 * 1000).toISOString().slice(0, 10);
}

function validEstimate(e, i) {
  if (!e || typeof e !== 'object') throw new BillingError('INVALID_ESTIMATE', `estimate ${i + 1}: missing`);
  if (!Number.isInteger(e.amountPaise) || e.amountPaise <= 0) throw new BillingError('INVALID_ESTIMATE', `estimate ${i + 1}: amountPaise must be a positive integer`);
  const items = Array.isArray(e.items) ? e.items : [];
  for (const it of items) {
    if (!it || (typeof it.name !== 'string' && !it.skuId)) throw new BillingError('INVALID_ESTIMATE', `estimate ${i + 1}: every item needs a name or skuId`);
    if (it.quantity != null && (!Number.isInteger(it.quantity) || it.quantity < 1)) throw new BillingError('INVALID_ESTIMATE', `estimate ${i + 1}: item quantity must be a whole number`);
    if (it.amountPaise != null && (!Number.isInteger(it.amountPaise) || it.amountPaise < 0)) throw new BillingError('INVALID_ESTIMATE', `estimate ${i + 1}: item amountPaise must be whole paise`);
  }
  return { ...e, items };
}

/**
 * Close one day.
 * @param date      "YYYY-MM-DD" (India date)
 * @param bills     finalized bills (verified counter bills and handwritten estimates made via finalizeBill)
 * @param estimates quick entries: { id, createdAt, amountPaise, paymentMode?, items?: [{ skuId?, name, quantity?, amountPaise? }] }
 */
function consolidateDay({ date, bills = [], estimates = [] }) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new BillingError('INVALID_DATE', 'date must be YYYY-MM-DD');
  const verified = { bills: 0, payablePaise: 0, cashPaise: 0, upiPaise: 0, cardPaise: 0, creditPaise: 0 };
  const est = { entries: 0, totalPaise: 0, itemizedPaise: 0, unitemizedPaise: 0, smallSupplyEntries: 0, smallSupplyPaise: 0, needOwnBill: [], byPaymentMode: {} };
  const items = new Map();
  let outsideDate = 0;

  const addItem = (it) => {
    const key = it.skuId ? `sku:${it.skuId}` : `name:${String(it.name).trim().toLowerCase()}`;
    const acc = items.get(key) ?? { skuId: it.skuId ?? null, name: it.name ?? null, quantity: 0, quantityUnknown: 0, amountPaise: 0 };
    if (it.quantity != null) acc.quantity += it.quantity;
    else acc.quantityUnknown += 1;
    acc.amountPaise += it.amountPaise ?? 0;
    items.set(key, acc);
  };

  for (const b of bills) {
    if (!b || b.status !== 'final') continue;
    if (istDate(b.createdAt) !== date) {
      outsideDate += 1;
      continue;
    }
    if (b.verified) {
      verified.bills += 1;
      verified.payablePaise += b.totals.payablePaise;
      for (const k of ['cashPaise', 'upiPaise', 'cardPaise', 'creditPaise']) verified[k] += b.payment?.[k] ?? 0;
    } else {
      recordEstimate({ amountPaise: b.totals.payablePaise, id: b.clientBillId, paymentMode: null, items: b.lines.map((l) => ({ skuId: l.meta?.skuId ?? null, name: l.name, quantity: l.quantity, amountPaise: l.netPaise })) });
    }
  }
  estimates.forEach((raw, i) => {
    const e = validEstimate(raw, i);
    if (istDate(e.createdAt ?? `${date}T06:30:00Z`) !== date) {
      outsideDate += 1;
      return;
    }
    recordEstimate(e);
  });

  function recordEstimate(e) {
    est.entries += 1;
    est.totalPaise += e.amountPaise;
    const itemized = Math.min(e.amountPaise, e.items.reduce((s, it) => s + (it.amountPaise ?? 0), 0));
    est.itemizedPaise += itemized;
    est.unitemizedPaise += e.amountPaise - itemized;
    if (e.amountPaise < SMALL_SUPPLY_LIMIT_PAISE) {
      est.smallSupplyEntries += 1;
      est.smallSupplyPaise += e.amountPaise;
    } else {
      est.needOwnBill.push({ id: e.id ?? null, amountPaise: e.amountPaise });
    }
    const mode = e.paymentMode ?? 'unknown';
    est.byPaymentMode[mode] = (est.byPaymentMode[mode] ?? 0) + e.amountPaise;
    for (const it of e.items) addItem(it);
  }

  return {
    date,
    verified,
    estimated: { ...est, items: [...items.values()].sort((a, b) => b.amountPaise - a.amountPaise) },
    consolidatedEntry: est.entries > 0
      ? { documentType: 'daily_consolidated_estimate', date, entries: est.entries, totalPaise: est.totalPaise, forGstFiling: false }
      : null,
    dayTotalPaise: verified.payablePaise + est.totalPaise,
    outsideDate,
    warnings: est.needOwnBill.length > 0
      ? [{ code: 'NEEDS_OWN_BILL', message: `${est.needOwnBill.length} handmade bill(s) of Rs 200 or more should be entered item-wise as their own bills` }]
      : [],
  };
}

/**
 * Reconcile a period (month or quarter) against stock, per product, before the
 * books go to the auditor or GST is filed.
 * rows: [{ skuId, name, openingUnits, purchasedUnits, purchaseReturnedUnits?, closingUnits,
 *          verifiedSoldUnits, estimatedSoldUnits, salesReturnedUnits?, expiredWrittenOffUnits? }]
 * Stock says how many units left the shelf; bills say how many were sold. The gap is
 * unrecorded sales, loss or counting error, and is shown for the chemist to resolve.
 */
function reconcilePeriod(rows, { tolerancePercent = 2 } = {}) {
  const out = [];
  const totals = { impliedSoldUnits: 0, verifiedSoldUnits: 0, estimatedSoldUnits: 0, gapUnits: 0, matched: 0, underRecorded: 0, overRecorded: 0 };
  for (const r of rows ?? []) {
    const n = (k) => {
      const v = r[k] ?? 0;
      if (!Number.isInteger(v) || v < 0) throw new BillingError('INVALID_STOCK', `${r.name ?? r.skuId}: ${k} must be a non-negative whole number`);
      return v;
    };
    const implied = n('openingUnits') + n('purchasedUnits') - n('purchaseReturnedUnits') + n('salesReturnedUnits') - n('expiredWrittenOffUnits') - n('closingUnits');
    const recorded = n('verifiedSoldUnits') + n('estimatedSoldUnits');
    const gap = implied - recorded;
    const tol = Math.max(1, Math.round((Math.abs(implied) * tolerancePercent) / 100));
    const status = Math.abs(gap) <= tol ? 'matched' : gap > 0 ? 'under_recorded' : 'over_recorded';
    out.push({ skuId: r.skuId ?? null, name: r.name ?? null, impliedSoldUnits: implied, verifiedSoldUnits: r.verifiedSoldUnits ?? 0, estimatedSoldUnits: r.estimatedSoldUnits ?? 0, gapUnits: gap, status });
    totals.impliedSoldUnits += implied;
    totals.verifiedSoldUnits += r.verifiedSoldUnits ?? 0;
    totals.estimatedSoldUnits += r.estimatedSoldUnits ?? 0;
    totals.gapUnits += gap;
    if (status === 'matched') totals.matched += 1;
    else if (status === 'under_recorded') totals.underRecorded += 1;
    else totals.overRecorded += 1;
  }
  out.sort((a, b) => Math.abs(b.gapUnits) - Math.abs(a.gapUnits));
  return { rows: out, totals };
}

module.exports = { SMALL_SUPPLY_LIMIT_PAISE, istDate, consolidateDay, reconcilePeriod };
