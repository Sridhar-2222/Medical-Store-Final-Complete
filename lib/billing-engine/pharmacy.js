'use strict';

/**
 * Pharmacy rules on top of the generic billing core:
 *  - strip (pack) and loose-unit selling from one pack price
 *  - selling rate may never exceed the batch MRP
 *  - expired batches cannot be sold; near-expiry batches warn
 *  - earliest-expiry-first (FEFO) batch suggestion, staff confirms
 *  - Schedule H / H1 / X prescription flags
 */

const { BillingError, computeBill, finalizeBill, pickDiscount } = require('./core');
const { parseExpiry } = require('../billRules');

const LOOSE_FORMS = Object.freeze(['Tab', 'Cap']);
const SCHEDULES = Object.freeze(['none', 'G', 'H', 'H1', 'X']);
const REGISTER_SCHEDULES = Object.freeze(['H1', 'X']);
const NEAR_EXPIRY_DAYS = 30;
/** Medicines default to 5% GST on purchase and sales lines unless the product says otherwise. */
const DEFAULT_GST_RATE = 5;
const DISCOUNT_STEPS = Object.freeze([20, 15, 10, 0]);

/** Patient profiles and product categories the default discount table understands. */
const CUSTOMER_TIERS = Object.freeze(['walk_in', 'regular', 'chronic', 'senior', 'special']);
const PRODUCT_CATEGORIES = Object.freeze(['branded', 'generic', 'otc', 'surgical']);

/**
 * Default automatic discounts (owner can edit per pharmacy).
 * Most specific rule wins; "special" customers get 20% across every product.
 */
const DEFAULT_DISCOUNT_RULES = Object.freeze([
  { id: 'special-all', when: { customerTier: 'special' }, percent: 20 },
  { id: 'generic', when: { productCategory: 'generic' }, percent: 20 },
  { id: 'chronic-senior-branded', when: { customerTier: ['chronic', 'senior'], productCategory: 'branded' }, percent: 15 },
  { id: 'regular-branded', when: { customerTier: 'regular', productCategory: 'branded' }, percent: 15 },
  { id: 'branded', when: { productCategory: 'branded' }, percent: 10 },
  { id: 'otc', when: { productCategory: 'otc' }, percent: 10 },
  { id: 'surgical', when: { productCategory: 'surgical' }, percent: 10 },
]);

/**
 * Pharmacy defaults: bill of supply (composition) unless the chemist turned on
 * GST billing; round to the rupee; staff discounts above 20% warn.
 */
function pharmacySettings(options = {}) {
  const taxMode = options.taxMode ?? (options.gstBilling === true ? 'regular' : 'composition');
  return {
    taxMode,
    interState: options.interState === true,
    roundTo: options.roundTo ?? 'rupee',
    maxDiscountPercent: options.maxDiscountPercent ?? 20,
    invoicePrefix: options.invoicePrefix ?? '',
  };
}

function isInt(n) {
  return Number.isInteger(n);
}

/** Expiry ("06/28", "JUN-2028", "2028-06") -> Date at the end of that day in UTC, or null. */
function expiryDate(value) {
  const iso = parseExpiry(value);
  return iso ? new Date(`${iso}T23:59:59Z`) : null;
}

function dayStart(today) {
  const d = today instanceof Date ? today : new Date(today ?? Date.now());
  if (Number.isNaN(d.getTime())) throw new BillingError('INVALID_DATE', `Not a date: ${today}`);
  return d;
}

/** Days from `today` until the batch expires (negative = already expired). */
function daysToExpiry(expiry, today) {
  const e = expiryDate(expiry);
  if (!e) return null;
  return Math.floor((e.getTime() - dayStart(today).getTime()) / 86400000);
}

/**
 * Suggest batches earliest-expiry-first for `unitsNeeded` stock units.
 * Expired and unknown-expiry batches are skipped and reported; the counter
 * staff confirms or changes the suggestion before billing.
 */
function suggestBatches(batches, unitsNeeded, today) {
  if (!isInt(unitsNeeded) || unitsNeeded < 1) throw new BillingError('INVALID_QUANTITY', 'unitsNeeded must be a positive integer');
  const now = dayStart(today);
  const usable = [];
  const skipped = [];
  for (const b of batches ?? []) {
    const stock = isInt(b?.stockUnits) ? b.stockUnits : 0;
    if (stock <= 0) continue;
    const days = daysToExpiry(b.expiry, now);
    if (days === null) skipped.push({ batchNo: b.batchNo, reason: 'unknown_expiry', stockUnits: stock });
    else if (days < 0) skipped.push({ batchNo: b.batchNo, reason: 'expired', stockUnits: stock });
    else usable.push({ ...b, stockUnits: stock, days });
  }
  usable.sort((a, b) => a.days - b.days || String(a.batchNo).localeCompare(String(b.batchNo)));
  const allocations = [];
  let left = unitsNeeded;
  for (const b of usable) {
    if (left === 0) break;
    const take = Math.min(left, b.stockUnits);
    allocations.push({ batchNo: b.batchNo, expiry: b.expiry, units: take, daysToExpiry: b.days, nearExpiry: b.days <= NEAR_EXPIRY_DAYS });
    left -= take;
  }
  return { allocations, shortfallUnits: left, skipped };
}

/**
 * Turn one counter selection into a core bill line.
 *
 * sku:   { id, name, packSize, dosageForm, gstRate, hsn, schedule, allowLoose? }
 * batch: { batchNo, expiry, mrpPaise (per pack), costPaise? (per pack; ex-GST for
 *          regular dealers, GST-inclusive for composition dealers) }
 * sale:  { lineId, mode: 'pack'|'loose', quantity, ratePaise? (per pack, default MRP), discount? }
 */
function pharmacyLine({ sku, batch, sale }, context = {}) {
  const { today } = context;
  if (!sku || typeof sku !== 'object') throw new BillingError('INVALID_LINE', 'sku required');
  if (!batch || typeof batch !== 'object') throw new BillingError('INVALID_LINE', `${sku.name}: batch required`);
  if (!sale || typeof sale !== 'object') throw new BillingError('INVALID_LINE', `${sku.name}: sale required`);
  const name = String(sku.name ?? '').trim();
  if (!name) throw new BillingError('INVALID_LINE', 'sku name required');
  const packSize = sku.packSize;
  if (!isInt(packSize) || packSize < 1) throw new BillingError('INVALID_PACK', `${name}: pack size must be a positive integer`);
  const mode = sale.mode ?? 'pack';
  if (mode !== 'pack' && mode !== 'loose') throw new BillingError('INVALID_MODE', `${name}: mode must be pack or loose`);
  const looseAllowed = sku.allowLoose ?? (LOOSE_FORMS.includes(sku.dosageForm) && packSize > 1);
  if (mode === 'loose' && !looseAllowed) throw new BillingError('LOOSE_NOT_ALLOWED', `${name} is sold only as a full pack`);
  if (!isInt(sale.quantity) || sale.quantity < 1) throw new BillingError('INVALID_QUANTITY', `${name}: quantity must be a whole number`);

  const mrp = batch.mrpPaise;
  if (!isInt(mrp) || mrp <= 0) throw new BillingError('INVALID_PRICE', `${name} batch ${batch.batchNo}: MRP missing`);
  const rate = sale.ratePaise ?? mrp;
  if (!isInt(rate) || rate < 0) throw new BillingError('INVALID_PRICE', `${name}: rate must be whole paise`);
  if (rate > mrp) throw new BillingError('ABOVE_MRP', `${name}: rate ${rate / 100} is above MRP ${mrp / 100}`);

  const days = daysToExpiry(batch.expiry, today);
  if (days === null) throw new BillingError('UNKNOWN_EXPIRY', `${name} batch ${batch.batchNo}: expiry missing`);
  if (days < 0) throw new BillingError('EXPIRED', `${name} batch ${batch.batchNo} expired on ${parseExpiry(batch.expiry)}`);

  const schedule = sku.schedule ?? 'none';
  if (!SCHEDULES.includes(schedule)) throw new BillingError('INVALID_SCHEDULE', `${name}: schedule must be one of ${SCHEDULES.join(', ')}`);

  const units = mode === 'pack' ? sale.quantity * packSize : sale.quantity;
  const notices = [];
  if (days <= NEAR_EXPIRY_DAYS) notices.push({ code: 'NEAR_EXPIRY', message: `${name} batch ${batch.batchNo} expires in ${days} day(s)` });
  if (schedule === 'H' || schedule === 'H1' || schedule === 'X') {
    notices.push({ code: 'PRESCRIPTION_REQUIRED', message: `${name} (Schedule ${schedule}) needs a prescription` });
  }

  const line = {
    id: String(sale.lineId ?? `${sku.id}:${batch.batchNo}:${mode}`),
    name,
    hsn: sku.hsn ?? null,
    // Price is quoted per pack and sold per unit, so loose sales round once per line.
    quantity: units,
    pricePaise: rate,
    priceQuantity: packSize,
    gstRate: sku.gstRate ?? DEFAULT_GST_RATE,
    discount: sale.discount ?? null,
    meta: {
      skuId: sku.id ?? null,
      batchNo: batch.batchNo ?? '',
      expiry: parseExpiry(batch.expiry),
      mode,
      packSize,
      packQuantity: mode === 'pack' ? sale.quantity : null,
      mrpPaise: mrp,
      schedule,
    },
  };
  if (batch.costPaise != null) {
    line.costPaise = batch.costPaise;
    line.costQuantity = packSize;
  }

  // Automatic discount from patient profile + product, unless staff typed one.
  let autoDiscount = null;
  if (sale.discount == null && context.customer !== undefined) {
    autoDiscount = automaticDiscount(line, {
      customerTier: context.customer?.tier ?? 'walk_in',
      productCategory: sku.category ?? 'branded',
      rules: context.discountRules ?? DEFAULT_DISCOUNT_RULES,
      taxMode: context.taxMode ?? 'composition',
    });
    if (autoDiscount.percent > 0) line.discount = { percent: autoDiscount.percent };
    if (autoDiscount.reducedForCost) {
      notices.push({ code: 'DISCOUNT_REDUCED', message: `${name}: discount cut to ${autoDiscount.percent}% so the sale stays above cost` });
    }
  }
  return { line, notices, register: REGISTER_SCHEDULES.includes(schedule), autoDiscount };
}

/**
 * Discount percent from the rule table, stepped down (20 -> 15 -> 10 -> 0) when the
 * batch cost is known and the full discount would sell below cost.
 */
function automaticDiscount(line, { customerTier, productCategory, rules, taxMode }) {
  const picked = pickDiscount(rules, { customerTier, productCategory });
  if (picked.percent === 0 || line.costPaise == null) return { ...picked, reducedForCost: false };
  const steps = [picked.percent, ...DISCOUNT_STEPS.filter((p) => p < picked.percent)];
  for (const p of steps) {
    const trial = computeBill({ lines: [{ ...line, discount: p > 0 ? { percent: p } : null }] }, { taxMode, roundTo: 'none' });
    if (trial.lines[0].profitPaise >= 0) return { ruleId: picked.ruleId, percent: p, reducedForCost: p !== picked.percent };
  }
  return { ruleId: picked.ruleId, percent: 0, reducedForCost: true };
}

/**
 * Finish a pharmacy bill. Schedule H1 / X items cannot be billed without the
 * register details, and never on a handwritten estimate.
 * Returns the frozen bill plus register entries; the entries hold patient data and
 * are stored in a separate restricted table, never sent to AI.
 */
function finalizePharmacyBill(draft, settings) {
  const d = draft ?? {};
  const regLines = (Array.isArray(d.lines) ? d.lines : []).filter((l) => REGISTER_SCHEDULES.includes(l?.meta?.schedule));
  let registerEntries = [];
  if (regLines.length > 0) {
    if ((d.source ?? 'counter') === 'handwritten_estimate') {
      throw new BillingError('REGISTER_ITEM_IN_ESTIMATE', 'Schedule H1 / X medicines must be billed at the counter with register details, not on a handwritten estimate');
    }
    const missing = missingRegisterFields(d.register);
    if (missing.length > 0) {
      throw new BillingError('REGISTER_REQUIRED', `Schedule ${[...new Set(regLines.map((l) => l.meta.schedule))].join('/')} register details missing: ${missing.join(', ')}`, { missing });
    }
  }
  const bill = finalizeBill(d, settings);
  if (regLines.length > 0) {
    registerEntries = regLines.map((l) => ({
      invoiceNumber: bill.invoiceNumber,
      date: bill.createdAt,
      schedule: l.meta.schedule,
      drugName: l.name,
      batchNo: l.meta.batchNo,
      quantity: l.quantity,
      patientName: d.register.patientName.trim(),
      patientAddress: typeof d.register.patientAddress === 'string' ? d.register.patientAddress.trim() : null,
      prescriberName: d.register.prescriberName.trim(),
      prescriberAddress: d.register.prescriberAddress.trim(),
    }));
  }
  return { bill, registerEntries };
}

/**
 * Check the Schedule H1 / X register details before a bill with such items is finalized.
 * Returns a list of missing fields (empty = OK). Drugs and Cosmetics Rules require the
 * patient name, prescriber name and address, drug name and quantity in the register.
 */
function missingRegisterFields(register) {
  const r = register ?? {};
  const missing = [];
  for (const f of ['patientName', 'prescriberName', 'prescriberAddress']) {
    if (typeof r[f] !== 'string' || r[f].trim().length < 2) missing.push(f);
  }
  return missing;
}

module.exports = {
  LOOSE_FORMS,
  SCHEDULES,
  REGISTER_SCHEDULES,
  NEAR_EXPIRY_DAYS,
  DEFAULT_GST_RATE,
  CUSTOMER_TIERS,
  PRODUCT_CATEGORIES,
  DEFAULT_DISCOUNT_RULES,
  pharmacySettings,
  expiryDate,
  daysToExpiry,
  suggestBatches,
  pharmacyLine,
  automaticDiscount,
  finalizePharmacyBill,
  missingRegisterFields,
};
