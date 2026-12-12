'use strict';

/**
 * Generic retail billing engine (no pharmacy rules here).
 *
 * Pure functions only: no database, no network, no AI. The same code runs on the
 * phone (offline billing) and on the server (re-verification after sync), so a bill
 * computed offline is recomputed identically when it syncs.
 *
 * Money is always integer paise. Prices are tax-inclusive (Indian MRP convention).
 * A price is quoted for a quantity: pricePaise for priceQuantity units, so a strip
 * of 15 at Rs 35.00 sells loose without fractional paise (round once per line).
 */

const crypto = require('node:crypto');

const TAX_MODES = Object.freeze(['regular', 'composition', 'unregistered']);
const PAYMENT_MODES = Object.freeze(['cash', 'upi', 'card', 'credit']);
const BILL_SOURCES = Object.freeze(['counter', 'voice', 'handwritten_estimate']);
const MAX_LINES = 200;
const MAX_QUANTITY = 100000;
const MAX_GST_RATE = 40;

class BillingError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'BillingError';
    this.code = code;
    this.details = details ?? null;
  }
}

function isInt(n) {
  return Number.isInteger(n);
}

/** Rupees (number or "12.50") -> integer paise. */
function toPaise(rupees) {
  const n = typeof rupees === 'string' ? Number(rupees.replace(/,/g, '').trim()) : Number(rupees);
  if (!Number.isFinite(n)) throw new BillingError('INVALID_AMOUNT', `Not an amount: ${rupees}`);
  return Math.round(n * 100);
}

/** Integer paise -> "121.95" (sign kept). */
function formatRupees(paise) {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/** Round a non-negative rational a/b to the nearest integer, halves up. */
function roundDiv(a, b) {
  return Math.floor((2 * a + b) / (2 * b));
}

/**
 * Split `amount` across `weights` proportionally so the parts sum exactly to `amount`
 * (largest-remainder method; ties go to the earlier line).
 */
function allocate(amount, weights) {
  const total = weights.reduce((s, w) => s + w, 0);
  if (amount === 0 || total === 0) return weights.map(() => 0);
  const raw = weights.map((w, i) => ({ i, floor: Math.floor((amount * w) / total), rem: (amount * w) % total }));
  let left = amount - raw.reduce((s, r) => s + r.floor, 0);
  const order = [...raw].sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) order[k].floor += 1;
  return raw.map((r) => r.floor);
}

function normalizeSettings(settings) {
  const s = settings ?? {};
  const taxMode = s.taxMode ?? 'regular';
  if (!TAX_MODES.includes(taxMode)) throw new BillingError('INVALID_SETTINGS', `taxMode must be one of ${TAX_MODES.join(', ')}`);
  const roundTo = s.roundTo ?? 'rupee';
  if (roundTo !== 'rupee' && roundTo !== 'none') throw new BillingError('INVALID_SETTINGS', 'roundTo must be "rupee" or "none"');
  const maxDiscountPercent = s.maxDiscountPercent ?? 100;
  if (typeof maxDiscountPercent !== 'number' || maxDiscountPercent < 0 || maxDiscountPercent > 100) {
    throw new BillingError('INVALID_SETTINGS', 'maxDiscountPercent must be 0-100');
  }
  return { taxMode, interState: s.interState === true, roundTo, maxDiscountPercent };
}

function validateDiscount(d, where) {
  if (d == null) return null;
  if (typeof d !== 'object') throw new BillingError('INVALID_DISCOUNT', `${where}: discount must be an object`);
  if (d.percent != null && d.amountPaise != null) throw new BillingError('INVALID_DISCOUNT', `${where}: give percent or amountPaise, not both`);
  if (d.percent != null) {
    if (typeof d.percent !== 'number' || !(d.percent >= 0 && d.percent <= 100)) {
      throw new BillingError('INVALID_DISCOUNT', `${where}: percent must be 0-100`);
    }
    return { percent: d.percent };
  }
  if (d.amountPaise != null) {
    if (!isInt(d.amountPaise) || d.amountPaise < 0) throw new BillingError('INVALID_DISCOUNT', `${where}: amountPaise must be a non-negative integer`);
    return { amountPaise: d.amountPaise };
  }
  return null;
}

function discountOn(base, d) {
  if (!d) return 0;
  if (d.percent != null) return Math.min(base, Math.round((base * d.percent) / 100));
  return Math.min(base, d.amountPaise);
}

function validateLine(line, index) {
  const where = `line ${index + 1}`;
  if (!line || typeof line !== 'object') throw new BillingError('INVALID_LINE', `${where}: missing`);
  const id = String(line.id ?? index + 1);
  const name = typeof line.name === 'string' && line.name.trim() ? line.name.trim().slice(0, 120) : null;
  if (!name) throw new BillingError('INVALID_LINE', `${where}: name required`);
  const { quantity, pricePaise } = line;
  const priceQuantity = line.priceQuantity ?? 1;
  if (!isInt(quantity) || quantity < 1 || quantity > MAX_QUANTITY) throw new BillingError('INVALID_QUANTITY', `${where} (${name}): quantity must be a whole number 1-${MAX_QUANTITY}`);
  if (!isInt(pricePaise) || pricePaise < 0) throw new BillingError('INVALID_PRICE', `${where} (${name}): pricePaise must be a non-negative integer`);
  if (!isInt(priceQuantity) || priceQuantity < 1) throw new BillingError('INVALID_PRICE', `${where} (${name}): priceQuantity must be a positive integer`);
  const gstRate = line.gstRate ?? 0;
  if (typeof gstRate !== 'number' || !(gstRate >= 0 && gstRate <= MAX_GST_RATE)) throw new BillingError('INVALID_TAX', `${where} (${name}): gstRate must be 0-${MAX_GST_RATE}`);
  let cost = null;
  if (line.costPaise != null) {
    const costQuantity = line.costQuantity ?? 1;
    if (!isInt(line.costPaise) || line.costPaise < 0 || !isInt(costQuantity) || costQuantity < 1) {
      throw new BillingError('INVALID_COST', `${where} (${name}): costPaise/costQuantity must be integers`);
    }
    cost = { costPaise: line.costPaise, costQuantity };
  }
  return {
    id,
    name,
    quantity,
    pricePaise,
    priceQuantity,
    gstRate,
    hsn: typeof line.hsn === 'string' ? line.hsn.trim().slice(0, 8) : null,
    cost,
    discount: validateDiscount(line.discount, `${where} (${name})`),
    meta: line.meta && typeof line.meta === 'object' ? line.meta : null,
  };
}

/**
 * Compute a bill. Deterministic: same input -> same output, on phone and server.
 *
 * @param {object} input  { lines: [...], billDiscount?: {percent}|{amountPaise} }
 * @param {object} settings { taxMode, interState, roundTo, maxDiscountPercent }
 */
function computeBill(input, settings) {
  const cfg = normalizeSettings(settings);
  const rawLines = Array.isArray(input?.lines) ? input.lines : [];
  if (rawLines.length === 0) throw new BillingError('EMPTY_BILL', 'Bill has no lines');
  if (rawLines.length > MAX_LINES) throw new BillingError('TOO_MANY_LINES', `At most ${MAX_LINES} lines per bill`);
  const lines = rawLines.map(validateLine);
  const ids = new Set();
  for (const l of lines) {
    if (ids.has(l.id)) throw new BillingError('DUPLICATE_LINE_ID', `Line id ${l.id} used twice`);
    ids.add(l.id);
  }
  const billDiscount = validateDiscount(input.billDiscount, 'bill');
  const warnings = [];

  const stage = lines.map((l) => {
    const gross = roundDiv(l.pricePaise * l.quantity, l.priceQuantity);
    const lineDiscount = discountOn(gross, l.discount);
    return { l, gross, lineDiscount, afterLine: gross - lineDiscount };
  });

  const afterLineTotal = stage.reduce((s, x) => s + x.afterLine, 0);
  const billDiscountTotal = discountOn(afterLineTotal, billDiscount);
  const shares = allocate(billDiscountTotal, stage.map((x) => x.afterLine));

  const taxable = cfg.taxMode === 'regular';
  const out = stage.map((x, i) => {
    const { l } = x;
    const discount = x.lineDiscount + shares[i];
    const net = x.gross - discount;
    let taxableValue = net;
    let cgst = 0;
    let sgst = 0;
    let igst = 0;
    if (taxable && l.gstRate > 0) {
      taxableValue = roundDiv(net * 100, 100 + l.gstRate);
      const tax = net - taxableValue;
      if (cfg.interState) igst = tax;
      else {
        cgst = Math.floor(tax / 2);
        sgst = tax - cgst;
      }
    }
    let costTotal = null;
    let profit = null;
    if (l.cost) {
      costTotal = roundDiv(l.cost.costPaise * l.quantity, l.cost.costQuantity);
      profit = taxableValue - costTotal;
      if (profit < 0) warnings.push({ code: 'BELOW_COST', lineId: l.id, message: `${l.name} is being sold below cost` });
    }
    const discountPercent = x.gross > 0 ? (discount * 100) / x.gross : 0;
    if (discountPercent > cfg.maxDiscountPercent + 1e-9) {
      warnings.push({ code: 'DISCOUNT_ABOVE_LIMIT', lineId: l.id, message: `${l.name}: discount ${discountPercent.toFixed(1)}% is above the ${cfg.maxDiscountPercent}% limit` });
    }
    return {
      id: l.id,
      name: l.name,
      hsn: l.hsn,
      quantity: l.quantity,
      pricePaise: l.pricePaise,
      priceQuantity: l.priceQuantity,
      gstRate: taxable ? l.gstRate : 0,
      grossPaise: x.gross,
      lineDiscountPaise: x.lineDiscount,
      billDiscountSharePaise: shares[i],
      netPaise: net,
      taxablePaise: taxableValue,
      cgstPaise: cgst,
      sgstPaise: sgst,
      igstPaise: igst,
      costPaise: costTotal,
      profitPaise: profit,
      meta: l.meta,
    };
  });

  const sum = (k) => out.reduce((s, r) => s + r[k], 0);
  const totalPaise = sum('netPaise');
  const payablePaise = cfg.roundTo === 'rupee' ? Math.round(totalPaise / 100) * 100 : totalPaise;
  const profitComplete = out.every((r) => r.profitPaise !== null);

  const taxSummary = [];
  if (taxable) {
    const byRate = new Map();
    for (const r of out) {
      const k = r.gstRate;
      const acc = byRate.get(k) ?? { gstRate: k, taxablePaise: 0, cgstPaise: 0, sgstPaise: 0, igstPaise: 0 };
      acc.taxablePaise += r.taxablePaise;
      acc.cgstPaise += r.cgstPaise;
      acc.sgstPaise += r.sgstPaise;
      acc.igstPaise += r.igstPaise;
      byRate.set(k, acc);
    }
    taxSummary.push(...[...byRate.values()].sort((a, b) => a.gstRate - b.gstRate));
  }

  return {
    documentType: taxable ? 'tax_invoice' : 'bill_of_supply',
    taxMode: cfg.taxMode,
    interState: cfg.interState,
    lines: out,
    totals: {
      grossPaise: sum('grossPaise'),
      lineDiscountPaise: sum('lineDiscountPaise'),
      billDiscountPaise: billDiscountTotal,
      discountPaise: sum('lineDiscountPaise') + billDiscountTotal,
      taxablePaise: sum('taxablePaise'),
      cgstPaise: sum('cgstPaise'),
      sgstPaise: sum('sgstPaise'),
      igstPaise: sum('igstPaise'),
      totalPaise,
      roundOffPaise: payablePaise - totalPaise,
      payablePaise,
      costPaise: profitComplete ? sum('costPaise') : null,
      profitPaise: profitComplete ? sum('profitPaise') : null,
      profitComplete,
    },
    taxSummary,
    warnings,
  };
}

/**
 * Validate payments against the payable amount.
 * Cash may be tendered above the payable (change is returned), other modes may not.
 * Credit needs a customer.
 */
function settlePayments(payablePaise, payments, { customerId } = {}) {
  if (!isInt(payablePaise) || payablePaise < 0) throw new BillingError('INVALID_AMOUNT', 'payablePaise must be a non-negative integer');
  const list = Array.isArray(payments) ? payments : [];
  if (list.length === 0 && payablePaise > 0) throw new BillingError('NO_PAYMENT', 'Choose a payment mode');
  const byMode = { cash: 0, upi: 0, card: 0, credit: 0 };
  for (const p of list) {
    if (!p || !PAYMENT_MODES.includes(p.mode)) throw new BillingError('INVALID_PAYMENT', `Payment mode must be one of ${PAYMENT_MODES.join(', ')}`);
    if (!isInt(p.amountPaise) || p.amountPaise <= 0) throw new BillingError('INVALID_PAYMENT', `${p.mode}: amount must be a positive whole number of paise`);
    byMode[p.mode] += p.amountPaise;
  }
  if (byMode.credit > 0 && !customerId) throw new BillingError('CREDIT_NEEDS_CUSTOMER', 'Credit sale needs a customer name or phone');
  const tendered = byMode.cash + byMode.upi + byMode.card + byMode.credit;
  if (tendered < payablePaise) {
    throw new BillingError('UNDERPAID', `Payments ${formatRupees(tendered)} are less than payable ${formatRupees(payablePaise)}`, { shortPaise: payablePaise - tendered });
  }
  const excess = tendered - payablePaise;
  if (excess > byMode.cash) {
    throw new BillingError('OVERPAID', 'Only cash can be more than the bill amount (change is returned)', { excessPaise: excess });
  }
  return {
    cashPaise: byMode.cash - excess,
    upiPaise: byMode.upi,
    cardPaise: byMode.card,
    creditPaise: byMode.credit,
    collectedPaise: payablePaise - byMode.credit,
    changePaise: excess,
    paymentStatus: byMode.credit === 0 ? 'paid' : byMode.credit === payablePaise ? 'credit' : 'partly_paid',
  };
}

/** Indian financial year code for a date: 2026-12-12 -> "2627", 2027-03-31 -> "2627", 2027-04-01 -> "2728". */
function fiscalYearCode(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) throw new BillingError('INVALID_DATE', `Not a date: ${date}`);
  // Use India time so a bill at 00:30 IST on 1 April lands in the new year.
  const ist = new Date(d.getTime() + 330 * 60 * 1000);
  const y = ist.getUTCFullYear();
  const start = ist.getUTCMonth() >= 3 ? y : y - 1;
  return `${String(start % 100).padStart(2, '0')}${String((start + 1) % 100).padStart(2, '0')}`;
}

/**
 * Invoice number for one device's series, e.g. "BP1/2627/000123".
 * GST rules: at most 16 characters, letters/digits plus "-" and "/", unique per financial year.
 * Each phone gets its own device code, so offline phones never collide.
 */
function formatInvoiceNumber({ prefix, deviceCode, date, sequence }) {
  if (!isInt(sequence) || sequence < 1) throw new BillingError('INVALID_SEQUENCE', 'sequence must be a positive integer');
  const head = `${prefix ?? ''}${deviceCode ?? ''}`.toUpperCase();
  if (!/^[A-Z0-9]{1,6}$/.test(head)) throw new BillingError('INVALID_SERIES', 'prefix + deviceCode must be 1-6 letters/digits');
  const number = `${head}/${fiscalYearCode(date)}/${String(sequence).padStart(6, '0')}`;
  if (number.length > 16) throw new BillingError('INVALID_SERIES', `Invoice number ${number} is longer than 16 characters`);
  return number;
}

/** Stable id generated on the phone when the bill is started; the server ignores repeats of it. */
function createBillId() {
  return crypto.randomUUID();
}

/**
 * Content fingerprint of a bill's items and payable, used to warn about
 * the same bill being entered twice (two staff, or a re-tap after a printer jam).
 */
function billFingerprint(computed) {
  const items = computed.lines
    .map((l) => `${l.meta?.skuId ?? l.name}|${l.meta?.batchNo ?? ''}|${l.quantity}|${l.netPaise}`)
    .sort()
    .join(';');
  return crypto.createHash('sha256').update(`${items}#${computed.totals.payablePaise}`).digest('hex');
}

/**
 * Freeze a finished bill. Printing and reprinting only read this object, so a printer
 * failure can never create a second sale or a second stock deduction.
 */
function finalizeBill(draft, settings) {
  const d = draft ?? {};
  if (typeof d.clientBillId !== 'string' || !/^[0-9a-f-]{36}$/i.test(d.clientBillId)) {
    throw new BillingError('INVALID_BILL_ID', 'clientBillId (UUID made when the bill was started) is required');
  }
  const source = d.source ?? 'counter';
  if (!BILL_SOURCES.includes(source)) throw new BillingError('INVALID_SOURCE', `source must be one of ${BILL_SOURCES.join(', ')}`);
  const createdAt = d.createdAt ? new Date(d.createdAt) : new Date();
  if (Number.isNaN(createdAt.getTime())) throw new BillingError('INVALID_DATE', 'createdAt is not a date');
  const computed = computeBill({ lines: d.lines, billDiscount: d.billDiscount }, settings);
  const customerId = d.customer?.id ?? d.customer?.phone ?? null;
  const payment = settlePayments(computed.totals.payablePaise, d.payments, { customerId });
  const invoiceNumber = formatInvoiceNumber({
    prefix: d.invoicePrefix ?? settings?.invoicePrefix ?? '',
    deviceCode: d.deviceCode,
    date: createdAt,
    sequence: d.sequence,
  });
  return deepFreeze({
    clientBillId: d.clientBillId,
    invoiceNumber,
    createdAt: createdAt.toISOString(),
    source,
    // Handwritten estimates never count as verified sales and never move verified stock.
    verified: source !== 'handwritten_estimate',
    customer: d.customer ? { id: d.customer.id ?? null, name: d.customer.name ?? null, phone: d.customer.phone ?? null } : null,
    ...computed,
    payment,
    fingerprint: billFingerprint(computed),
    status: 'final',
  });
}

function deepFreeze(obj) {
  for (const v of Object.values(obj)) if (v && typeof v === 'object' && !Object.isFrozen(v)) deepFreeze(v);
  return Object.freeze(obj);
}

/**
 * Compute a return against a finalized bill.
 * `previous` holds what was already returned per line ({lineId: {quantity, netPaise, taxablePaise,
 * cgstPaise, sgstPaise, igstPaise, costPaise}}); returning the last remaining units refunds
 * exactly what is left, so the bill plus all its returns always nets to zero.
 */
function computeReturn(bill, items, previous = {}) {
  if (!bill || bill.status !== 'final') throw new BillingError('INVALID_BILL', 'Returns need a finalized bill');
  const list = Array.isArray(items) ? items : [];
  if (list.length === 0) throw new BillingError('EMPTY_RETURN', 'Choose at least one item to return');
  const keys = ['netPaise', 'taxablePaise', 'cgstPaise', 'sgstPaise', 'igstPaise'];
  const seen = new Set();
  const lines = list.map((it) => {
    const line = bill.lines.find((l) => l.id === String(it.lineId));
    if (!line) throw new BillingError('UNKNOWN_LINE', `Line ${it.lineId} is not on bill ${bill.invoiceNumber}`);
    if (seen.has(line.id)) throw new BillingError('DUPLICATE_LINE_ID', `Line ${line.id} listed twice`);
    seen.add(line.id);
    const prev = previous[line.id] ?? {};
    const prevQty = prev.quantity ?? 0;
    const remaining = line.quantity - prevQty;
    if (!isInt(it.quantity) || it.quantity < 1 || it.quantity > remaining) {
      throw new BillingError('INVALID_RETURN_QUANTITY', `${line.name}: can return 1-${remaining}`, { remaining });
    }
    const last = it.quantity === remaining;
    const part = (total, done) => (last ? total - (done ?? 0) : roundDiv(total * it.quantity, line.quantity));
    const r = { lineId: line.id, name: line.name, quantity: it.quantity, meta: line.meta };
    for (const k of keys) r[k] = part(line[k], prev[k]);
    r.costPaise = line.costPaise === null ? null : part(line.costPaise, prev.costPaise);
    return r;
  });
  const sum = (k) => lines.reduce((s, r) => s + r[k], 0);
  const refundTotal = sum('netPaise');
  const refundPaise = bill.totals.roundOffPaise === 0 ? refundTotal : Math.round(refundTotal / 100) * 100;
  return {
    againstInvoice: bill.invoiceNumber,
    documentType: bill.documentType === 'tax_invoice' ? 'credit_note' : 'return_note',
    lines,
    totals: {
      netPaise: refundTotal,
      taxablePaise: sum('taxablePaise'),
      cgstPaise: sum('cgstPaise'),
      sgstPaise: sum('sgstPaise'),
      igstPaise: sum('igstPaise'),
      roundOffPaise: refundPaise - refundTotal,
      refundPaise,
    },
  };
}

/**
 * Pick an automatic discount from an owner-editable rule table.
 * rules: [{ id, when: { attr: value | [values] }, percent }]
 * The most specific matching rule wins (most conditions); ties go to the earlier rule.
 * A rule with an empty `when` is a default for everyone.
 */
function pickDiscount(rules, attrs) {
  const a = attrs ?? {};
  let best = null;
  for (const r of rules ?? []) {
    if (!r || typeof r.percent !== 'number' || r.percent < 0 || r.percent > 100) continue;
    const when = r.when ?? {};
    const keys = Object.keys(when);
    const ok = keys.every((k) => {
      const want = when[k];
      return Array.isArray(want) ? want.includes(a[k]) : want === a[k];
    });
    if (ok && (best === null || keys.length > best.specificity)) best = { ruleId: r.id ?? null, percent: r.percent, specificity: keys.length };
  }
  return best ? { ruleId: best.ruleId, percent: best.percent } : { ruleId: null, percent: 0 };
}

/** Owner dashboard: verified sales and handwritten estimates are always reported apart. */
function summarizeSales(bills) {
  const blank = () => ({ bills: 0, payablePaise: 0, taxablePaise: 0, profitPaise: 0, billsWithoutProfit: 0, creditPaise: 0 });
  const verified = blank();
  const estimated = blank();
  for (const b of bills ?? []) {
    if (!b || b.status !== 'final') continue;
    const acc = b.verified ? verified : estimated;
    acc.bills += 1;
    acc.payablePaise += b.totals.payablePaise;
    acc.taxablePaise += b.totals.taxablePaise;
    acc.creditPaise += b.payment?.creditPaise ?? 0;
    if (b.totals.profitComplete) acc.profitPaise += b.totals.profitPaise;
    else acc.billsWithoutProfit += 1;
  }
  return { verified, estimated };
}

module.exports = {
  TAX_MODES,
  PAYMENT_MODES,
  BILL_SOURCES,
  BillingError,
  toPaise,
  formatRupees,
  allocate,
  computeBill,
  settlePayments,
  fiscalYearCode,
  formatInvoiceNumber,
  createBillId,
  billFingerprint,
  finalizeBill,
  computeReturn,
  pickDiscount,
  summarizeSales,
};
