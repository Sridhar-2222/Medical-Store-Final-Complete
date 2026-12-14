// =====================================================================
// lib/billRules.js — pure, deterministic rules for the bill bot.
// No network, no database: everything here is unit-tested in test/.
// =====================================================================

'use strict';

// Same gate as supabase/functions/extract-prescription (see SKILL.md).
const AUTO_MATCH_MIN_SIMILARITY = 0.85;
const REVIEW_MIN_SIMILARITY = 0.6;
const AUTO_MATCH_MIN_AI_CONFIDENCE = 0.7;
const AMBIGUITY_GAP = 0.05;
const CANDIDATE_LIMIT = 3;

const MAX_LINES = 60;
const DOSAGE_FORMS = ['Tab', 'Cap', 'Syp', 'Inj', 'Oint', 'Drops', 'Other'];
const QUANTITY_UNITS = ['units', 'packs', 'unknown'];
const PENDING_STATUSES = ['needs_review', 'manual_required', 'needs_quantity'];
const OPTION_LETTERS = ['A', 'B', 'C'];

// ---------------------------------------------------------------------
// Sanitising Gemini output
// ---------------------------------------------------------------------
function cleanText(value, maxLength) {
  if (typeof value !== 'string') return null;
  const t = value.replace(/\s+/g, ' ').trim();
  if (!t || /^(null|none|n\/a|-|na)$/i.test(t)) return null;
  return t.slice(0, maxLength);
}

function finiteNumber(value) {
  const n = typeof value === 'string' ? Number(value.replace(/[,₹\s]/g, '')) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

function inRange(n, min, max) {
  return n !== null && n >= min && n <= max ? n : null;
}

const MONTHS = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };

function lastDayOfMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function isoDate(year, month, day) {
  if (year < 2000 || year > 2100 || month < 1 || month > 12) return null;
  const d = day ?? lastDayOfMonth(year, month);
  if (d < 1 || d > lastDayOfMonth(year, month)) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function fullYear(y) {
  return y < 100 ? 2000 + y : y;
}

/** Expiry like "06/28", "6/2028", "JUN-2028", "Jun 28", "2028-06", "2028-06-15" -> YYYY-MM-DD (month end if no day). */
function parseExpiry(value) {
  const t = cleanText(value, 20);
  if (!t) return null;
  const s = t.toUpperCase();
  let m = s.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/);
  if (m) return isoDate(Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : null);
  m = s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})$/);
  if (m) return isoDate(fullYear(Number(m[3])), Number(m[2]), Number(m[1]));
  m = s.match(/^(\d{1,2})[/.\-\s](\d{2}|\d{4})$/);
  if (m) return isoDate(fullYear(Number(m[2])), Number(m[1]), null);
  m = s.match(/^([A-Z]{3})[A-Z]*[/.\-\s']*(\d{2}|\d{4})$/);
  if (m && MONTHS[m[1]]) return isoDate(fullYear(Number(m[2])), MONTHS[m[1]], null);
  return null;
}

/** Bill date "dd/mm/yy", "dd-mm-yyyy" or ISO -> YYYY-MM-DD, else null. */
function parseBillDate(value) {
  const t = cleanText(value, 20);
  if (!t) return null;
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return isoDate(Number(m[1]), Number(m[2]), Number(m[3]));
  m = t.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})$/);
  if (m) return isoDate(fullYear(Number(m[3])), Number(m[2]), Number(m[1]));
  return null;
}

function sanitizeLine(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const rawName = cleanText(raw.raw_name, 120);
  if (!rawName || rawName.length < 2) return null;

  const confidence = finiteNumber(raw.ai_confidence);
  return {
    raw_name: rawName,
    strength: cleanText(raw.strength, 60),
    dosage_form: DOSAGE_FORMS.includes(raw.dosage_form) ? raw.dosage_form : 'Other',
    pack_size: (() => {
      const n = inRange(finiteNumber(raw.pack_size), 1, 5000);
      return n === null ? null : Math.round(n);
    })(),
    quantity: inRange(finiteNumber(raw.quantity), 0.25, 100000),
    quantity_unit: QUANTITY_UNITS.includes(raw.quantity_unit) ? raw.quantity_unit : 'unknown',
    free_quantity: inRange(finiteNumber(raw.free_quantity), 0, 100000),
    mrp: inRange(finiteNumber(raw.mrp), 0, 1000000),
    batch: cleanText(raw.batch, 30),
    expiry: parseExpiry(raw.expiry),
    ai_confidence: confidence === null ? 0 : Math.round(Math.min(1, Math.max(0, confidence)) * 100) / 100,
  };
}

function sanitizeBill(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const list = Array.isArray(obj.lines) ? obj.lines : [];
  const lines = [];
  for (const item of list) {
    const clean = sanitizeLine(item);
    if (clean) lines.push(clean);
    if (lines.length >= MAX_LINES) break;
  }
  const billType = obj.bill_type === 'sale' || obj.bill_type === 'purchase' ? obj.bill_type : null;
  return {
    is_bill: obj.is_bill === true || lines.length > 0,
    bill_type: billType,
    supplier_name: billType === 'purchase' ? cleanText(obj.supplier_name, 120) : null,
    invoice_number: cleanText(obj.invoice_number, 40),
    bill_date: parseBillDate(obj.bill_date),
    bill_total: inRange(finiteNumber(obj.bill_total), 0, 100000000),
    lines,
    truncated: list.length > MAX_LINES,
  };
}

// ---------------------------------------------------------------------
// Deterministic gate
// ---------------------------------------------------------------------
function numbersIn(text) {
  return new Set((String(text).match(/\d+(?:\.\d+)?/g) || []).map((n) => String(Number(n))));
}

/** Every number written on the bill must appear in the SKU's brand or salt text. */
function strengthConsistent(line, sku) {
  const written = numbersIn(`${line.raw_name} ${line.strength || ''}`);
  if (written.size === 0) return true;
  const catalog = numbersIn(`${sku.brand_name} ${sku.salt_composition}`);
  for (const n of written) if (!catalog.has(n)) return false;
  return true;
}

function normalizeCandidates(rows) {
  return (rows || []).map((c) => ({
    sku_id: c.sku_id,
    brand_name: c.brand_name,
    salt_composition: c.salt_composition,
    dosage_form: c.dosage_form,
    pack_size: Number(c.pack_size),
    pack_label: c.pack_label,
    mrp: Number(c.mrp),
    similarity_score: Number(c.similarity_score),
    match_source: c.match_source,
  }));
}

/**
 * Route one bill line. 'alias' (2+ staff confirmations) counts like a brand match.
 * Returns { status, route_reason, confirmed_sku_id, candidates }.
 *
 * Difference from the prescription gate: manual_required bill lines still
 * carry weak (30–59%) "maybe" options. Staff must pick one explicitly, so
 * nothing is auto-filled, and it saves typing for staff shorthand.
 */
function routeBillLine(line, candidates) {
  const top = candidates[0];
  const topScore = top ? top.similarity_score : 0;

  if (!top || topScore < REVIEW_MIN_SIMILARITY) {
    return {
      status: 'manual_required',
      route_reason: top ? `best catalog match only ${Math.round(topScore * 100)}%` : 'not in catalog',
      confirmed_sku_id: null,
      candidates: candidates.filter((c) => c.similarity_score >= 0.3).slice(0, CANDIDATE_LIMIT),
    };
  }

  const blockers = [];
  if (topScore < AUTO_MATCH_MIN_SIMILARITY) blockers.push(`match ${Math.round(topScore * 100)}%`);
  if (top.match_source === 'salt') blockers.push('generic name, choose brand');
  if (line.ai_confidence < AUTO_MATCH_MIN_AI_CONFIDENCE) blockers.push('handwriting unclear');
  const second = candidates[1];
  if (second && topScore - second.similarity_score < AMBIGUITY_GAP) blockers.push('two similar products');
  if (!strengthConsistent(line, top)) blockers.push('strength differs');

  if (blockers.length === 0) {
    return {
      status: 'auto_matched',
      route_reason: top.match_source === 'alias' ? 'learned spelling' : `match ${Math.round(topScore * 100)}%`,
      confirmed_sku_id: top.sku_id,
      candidates: candidates.slice(0, CANDIDATE_LIMIT),
    };
  }
  return {
    status: 'needs_review',
    route_reason: blockers.join(', '),
    confirmed_sku_id: null,
    candidates: candidates.slice(0, CANDIDATE_LIMIT),
  };
}

// ---------------------------------------------------------------------
// Quantities. Stock is kept in UNITS: tablets/capsules for Tab/Cap,
// packs (bottle/tube/vial) for everything else.
// ---------------------------------------------------------------------
function isLooseForm(form) {
  return form === 'Tab' || form === 'Cap';
}

/**
 * Convert a bill line quantity to stock units for the chosen SKU.
 * Unknown unit: purchase invoices count packs, sales bills count units.
 * Purchase free quantity (scheme) is added. Returns integer or null.
 */
function toStockUnits(line, sku, billType) {
  if (line.quantity === null || line.quantity === undefined) return null;
  const unit = line.quantity_unit === 'unknown' ? (billType === 'purchase' ? 'packs' : 'units') : line.quantity_unit;
  const qty = Number(line.quantity) + (billType === 'purchase' ? Number(line.free_quantity || 0) : 0);
  const perPack = Number(sku.pack_size) || 1;
  const units = isLooseForm(sku.dosage_form) && unit === 'packs' ? qty * perPack : qty;
  const rounded = Math.round(units);
  return Number.isFinite(rounded) && rounded >= 0 ? rounded : null;
}

function unitLabel(sku) {
  if (!sku) return '';
  if (sku.dosage_form === 'Tab') return 'tabs';
  if (sku.dosage_form === 'Cap') return 'caps';
  return 'packs';
}

// ---------------------------------------------------------------------
// Commands (WhatsApp text or web command box)
// ---------------------------------------------------------------------
/**
 * Grammar (case-insensitive):
 *   UNDO | HELP | ? | PENDING | SALE | S | PURCHASE | P
 *   2A / 2B / 2C   choose option   |  2X  skip line
 *   2N             add as new product (purchase bills only)
 *   2Q15 / 2 q 15  set quantity to 15 stock units
 *   2 dolo 650     search catalog for line 2
 */
function parseCommand(text) {
  if (typeof text !== 'string') return null;
  const t = text.trim().replace(/\s+/g, ' ');
  if (!t || t.length > 80) return null;
  if (/^undo$/i.test(t)) return { type: 'undo' };
  if (/^(help|\?)$/i.test(t)) return { type: 'help' };
  if (/^pending$/i.test(t)) return { type: 'pending' };
  if (/^(chemist|app|కెమిస్ట్)$/i.test(t)) return { type: 'link', target: 'chemist' };
  if (/^(stock|స్టాక్)$/i.test(t)) return { type: 'link', target: 'stock' };
  if (/^(billing|bill|బిల్లింగ్|బిల్లు)$/i.test(t)) return { type: 'link', target: 'billing' };
  if (/^(sale|sales|s)$/i.test(t)) return { type: 'set_type', billType: 'sale' };
  if (/^(purchase|p)$/i.test(t)) return { type: 'set_type', billType: 'purchase' };

  let m = t.match(/^(\d{1,2}) ?([abc])$/i);
  if (m) return { type: 'choose', lineNo: Number(m[1]), option: OPTION_LETTERS.indexOf(m[2].toUpperCase()) };
  m = t.match(/^(\d{1,2}) ?x$/i);
  if (m) return { type: 'skip', lineNo: Number(m[1]) };
  m = t.match(/^(\d{1,2}) ?n$/i);
  if (m) return { type: 'new', lineNo: Number(m[1]) };
  m = t.match(/^(\d{1,2}) ?q ?(\d{1,5})$/i);
  if (m) return { type: 'quantity', lineNo: Number(m[1]), quantity: Number(m[2]) };
  m = t.match(/^(\d{1,2}) (.{2,60})$/);
  if (m) return { type: 'search', lineNo: Number(m[1]), query: m[2].trim() };
  return null;
}

/** Caption override: "sale"/"s"/"out" or "purchase"/"p"/"in". */
function billTypeFromCaption(caption) {
  const t = typeof caption === 'string' ? caption.trim().toLowerCase() : '';
  if (/^(sale|sales|s|out|sold)\b/.test(t)) return 'sale';
  if (/^(purchase|p|in|stock in|invoice)\b/.test(t)) return 'purchase';
  return null;
}

// ---------------------------------------------------------------------
// Replies (WhatsApp formatting: *bold*)
// ---------------------------------------------------------------------
const HELP_TEXT = [
  '*Bill bot commands*',
  'Send a bill photo. Add caption *sale* or *purchase* to skip the question.',
  '• *2A* / *2B* / *2C* – pick option for line 2',
  '• *2 dolo 650* – search the catalog for line 2',
  '• *2Q15* – set line 2 quantity to 15 tabs/packs',
  '• *2N* – add line 2 as a new product (purchase bills)',
  '• *2X* – skip line 2',
  '• *PENDING* – show lines still waiting',
  '• *UNDO* – reverse your last bill (within 24 h)',
  '• *CHEMIST* / *STOCK* / *BILLING* – open the app',
].join('\n');

const APP_URL = 'https://sridhar-2222.github.io/Medical-Store-Final-Complete/app/';
const APP_LINKS = {
  chemist: { label: '💊 Bharose Pharma', open: '' },
  stock: { label: '📦 Stock', open: 'stock' },
  billing: { label: '🧾 Billing', open: 'billing' },
};

/** Reply for CHEMIST / STOCK / BILLING: one direct link into the app. */
function linkText(target, baseUrl = APP_URL) {
  const link = APP_LINKS[target];
  if (!link) return null;
  const base = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
  return `*${link.label}*\n${base}${link.open ? '?open=' + link.open : ''}`;
}

function qtyText(line, sku) {
  if (line.units !== null && line.units !== undefined) return `${line.units} ${unitLabel(sku || { dosage_form: line.dosage_form })}`;
  if (line.quantity !== null && line.quantity !== undefined) {
    return `×${line.quantity}${line.quantity_unit === 'packs' ? ' pack' : ''}`;
  }
  return 'qty ?';
}

function formatPendingLine(line, billType) {
  const head = `*${line.line_no})* "${line.raw_name}${line.strength ? ' ' + line.strength : ''}" ${qtyText(line, null)}`;
  const out = [head];
  if (line.status === 'needs_quantity') {
    out.push(`   Quantity unreadable. Reply *${line.line_no}Q<number>*`);
    return out.join('\n');
  }
  if (line.candidates.length) {
    out.push(
      (line.status === 'manual_required' ? '   Maybe: ' : '   ') +
        line.candidates
          .map((c, i) => `${OPTION_LETTERS[i]}) ${c.brand_name} ${Math.round(c.similarity_score * 100)}%`)
          .join('  '),
    );
    out.push(`   Reply *${line.line_no}A*${line.candidates.length > 1 ? '/*' + line.line_no + 'B*' : ''}, *${line.line_no} <name>* to search, *${line.line_no}X* skip`);
  } else {
    out.push(`   ${line.route_reason}. Reply *${line.line_no} <correct name>* to search, *${line.line_no}X* skip`);
  }
  if (billType === 'purchase' && line.status === 'manual_required') {
    out.push(`   or *${line.line_no}N* to add it as a new product`);
  }
  return out.join('\n');
}

/**
 * Full summary of one bill.
 * skuById: Map sku_id -> sku row (for names/units of applied lines).
 */
function formatBillSummary(bill, lines, skuById) {
  const out = [];
  if (bill.status === 'undone') {
    out.push('↩️ *Bill undone.* Stock is back to before this bill.');
    return out.join('\n');
  }
  const typeLabel = bill.bill_type === 'purchase' ? 'PURCHASE (stock in)' : bill.bill_type === 'sale' ? 'SALE (stock out)' : 'BILL';
  out.push(`🧾 *${typeLabel}* – ${lines.length} line${lines.length === 1 ? '' : 's'} read`);

  if (bill.status === 'awaiting_type') {
    out.push('', 'Is this a *SALE* (stock goes down) or a *PURCHASE* (stock goes up)?', 'Reply *S* or *P*.');
    return out.join('\n');
  }

  const applied = lines.filter((l) => l.applied);
  const pending = lines.filter((l) => PENDING_STATUSES.includes(l.status));
  const skipped = lines.filter((l) => l.status === 'skipped');

  if (applied.length) {
    const sign = bill.bill_type === 'purchase' ? '+' : '−';
    out.push('', `✅ Stock updated (${applied.length}):`);
    for (const l of applied) {
      const sku = skuById.get(l.confirmed_sku_id);
      out.push(`• ${sku ? sku.brand_name : l.raw_name} ${sign}${l.units} ${unitLabel(sku)}${l.status === 'created' ? ' (new product)' : ''}`);
    }
  }
  if (pending.length) {
    out.push('', `⚠️ Need your help (${pending.length}):`);
    for (const l of pending) out.push(formatPendingLine(l, bill.bill_type));
  }
  if (skipped.length) out.push('', `⏭️ Skipped: ${skipped.map((l) => l.line_no).join(', ')}`);
  if (!pending.length) out.push('', '🎉 Bill complete.');
  out.push('', 'Reply *UNDO* to reverse this bill.');
  return out.join('\n');
}

module.exports = {
  AUTO_MATCH_MIN_SIMILARITY,
  REVIEW_MIN_SIMILARITY,
  AUTO_MATCH_MIN_AI_CONFIDENCE,
  AMBIGUITY_GAP,
  CANDIDATE_LIMIT,
  DOSAGE_FORMS,
  PENDING_STATUSES,
  HELP_TEXT,
  APP_URL,
  linkText,
  sanitizeBill,
  sanitizeLine,
  parseExpiry,
  parseBillDate,
  normalizeCandidates,
  routeBillLine,
  strengthConsistent,
  toStockUnits,
  isLooseForm,
  unitLabel,
  parseCommand,
  billTypeFromCaption,
  formatBillSummary,
  formatPendingLine,
};
