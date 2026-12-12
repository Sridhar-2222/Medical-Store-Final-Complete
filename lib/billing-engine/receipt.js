'use strict';

/**
 * Thermal receipt layout for 58 mm (32 columns) and 80 mm (48 columns) printers,
 * plus ESC/POS bytes that Wi-Fi (TCP port 9100) and Bluetooth printers accept.
 *
 * Printing only READS a finalized bill: a jam or a reprint never changes the sale.
 * Reprints are marked "DUPLICATE COPY". Text is ASCII ("Rs", not the rupee sign),
 * because most printers' built-in fonts have no Indian scripts; a Telugu receipt
 * must be sent as an image by the phone app.
 */

const { formatRupees, BillingError } = require('./core');

const COMPOSITION_DECLARATION = 'Composition taxable person, not eligible to collect tax on supplies';

function ascii(s) {
  return String(s ?? '')
    .replace(/₹/g, 'Rs')
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, '');
}

function center(text, width) {
  const t = text.slice(0, width);
  const pad = Math.floor((width - t.length) / 2);
  return ' '.repeat(pad) + t;
}

function leftRight(left, right, width) {
  const r = right.slice(0, width);
  const l = left.slice(0, Math.max(0, width - r.length - 1));
  return l + ' '.repeat(width - l.length - r.length) + r;
}

function wrap(text, width) {
  const words = text.split(/\s+/).filter(Boolean);
  const out = [];
  let cur = '';
  for (const w of words) {
    if (w.length > width) {
      if (cur) out.push(cur);
      for (let i = 0; i < w.length; i += width) out.push(w.slice(i, i + width));
      cur = '';
    } else if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= width) cur += ` ${w}`;
    else {
      out.push(cur);
      cur = w;
    }
  }
  if (cur) out.push(cur);
  return out;
}

/** "2026-12-12T06:00:00Z" -> "12-12-2026 11:30" in India time. */
function istDateTime(iso) {
  const d = new Date(new Date(iso).getTime() + 330 * 60 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}-${p(d.getUTCMonth() + 1)}-${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

function expiryShort(iso) {
  return iso ? `${iso.slice(5, 7)}/${iso.slice(2, 4)}` : '';
}

/**
 * @param bill  finalized bill (from finalizeBill / finalizePharmacyBill)
 * @param shop  { name, address, phone, gstin, drugLicence }
 * @param opts  { width: 32|48, copy: 'original'|'duplicate', footer }
 * @returns string with "\n" line breaks
 */
function renderReceipt(bill, shop, opts = {}) {
  if (!bill || bill.status !== 'final') throw new BillingError('INVALID_BILL', 'Only finalized bills can be printed');
  const width = opts.width ?? 32;
  if (width !== 32 && width !== 48) throw new BillingError('INVALID_PRINTER', 'width must be 32 (58 mm) or 48 (80 mm)');
  const rule = '-'.repeat(width);
  const L = [];
  const push = (s) => L.push(ascii(s));
  const s = shop ?? {};

  for (const l of wrap(ascii(s.name ?? ''), width)) push(center(l, width));
  for (const l of wrap(ascii(s.address ?? ''), width)) push(center(l, width));
  if (s.phone) push(center(`Ph: ${s.phone}`, width));
  if (s.gstin) push(center(`GSTIN: ${s.gstin}`, width));
  if (s.drugLicence) for (const l of wrap(`DL: ${s.drugLicence}`, width)) push(center(l, width));
  push(rule);
  push(center(bill.documentType === 'tax_invoice' ? 'TAX INVOICE' : 'BILL OF SUPPLY', width));
  if (opts.copy === 'duplicate') push(center('** DUPLICATE COPY **', width));
  push(leftRight(`No: ${bill.invoiceNumber}`, '', width));
  push(`Date: ${istDateTime(bill.createdAt)}`);
  if (bill.customer?.name) push(`Name: ${bill.customer.name}`.slice(0, width));
  push(rule);

  for (const line of bill.lines) {
    for (const l of wrap(ascii(line.name), width)) push(l);
    const m = line.meta ?? {};
    const qty = m.packQuantity ? `${m.packQuantity}x${m.packSize}` : `${line.quantity} nos`;
    const batch = m.batchNo ? ` B:${m.batchNo}` : '';
    const exp = m.expiry ? ` E:${expiryShort(m.expiry)}` : '';
    push(leftRight(` ${qty}${batch}${exp}`, formatRupees(line.grossPaise), width));
    if (line.lineDiscountPaise > 0) push(leftRight('  Item discount', `-${formatRupees(line.lineDiscountPaise)}`, width));
  }
  push(rule);
  const t = bill.totals;
  push(leftRight('Total MRP value', formatRupees(t.grossPaise), width));
  if (t.discountPaise > 0) push(leftRight('Discount', `-${formatRupees(t.discountPaise)}`, width));
  if (bill.documentType === 'tax_invoice') {
    push(leftRight('Taxable value', formatRupees(t.taxablePaise), width));
    for (const r of bill.taxSummary) {
      if (r.igstPaise > 0) push(leftRight(`IGST ${r.gstRate}%`, formatRupees(r.igstPaise), width));
      if (r.cgstPaise + r.sgstPaise > 0) {
        push(leftRight(`CGST ${r.gstRate / 2}%`, formatRupees(r.cgstPaise), width));
        push(leftRight(`SGST ${r.gstRate / 2}%`, formatRupees(r.sgstPaise), width));
      }
    }
  }
  if (t.roundOffPaise !== 0) push(leftRight('Round off', `${t.roundOffPaise > 0 ? '+' : ''}${formatRupees(t.roundOffPaise)}`, width));
  push(leftRight('NET PAYABLE', `Rs ${formatRupees(t.payablePaise)}`, width));
  if (t.discountPaise > 0) push(center(`You saved Rs ${formatRupees(t.discountPaise)}`, width));
  push(rule);

  const p = bill.payment ?? {};
  for (const [label, key] of [['Cash', 'cashPaise'], ['UPI', 'upiPaise'], ['Card', 'cardPaise'], ['Credit (due)', 'creditPaise']]) {
    if (p[key] > 0) push(leftRight(label, formatRupees(p[key]), width));
  }
  if (p.changePaise > 0) push(leftRight('Change returned', formatRupees(p.changePaise), width));
  if (bill.documentType === 'bill_of_supply' && bill.taxMode === 'composition') {
    push(rule);
    for (const l of wrap(COMPOSITION_DECLARATION, width)) push(l);
  }
  push(rule);
  for (const l of wrap(ascii(opts.footer ?? 'Thank you. Get well soon.'), width)) push(center(l, width));
  return L.join('\n');
}

/** ESC/POS bytes: initialise, text, feed, partial cut. */
function toEscPos(text, { cut = true } = {}) {
  const init = Buffer.from([0x1b, 0x40]);
  const body = Buffer.from(`${ascii(text).replace(/\r/g, '')}\n`, 'ascii');
  const feed = Buffer.from([0x1b, 0x64, 0x04]);
  const cutCmd = cut ? Buffer.from([0x1d, 0x56, 0x42, 0x00]) : Buffer.alloc(0);
  return Buffer.concat([init, body, feed, cutCmd]);
}

module.exports = { COMPOSITION_DECLARATION, renderReceipt, toEscPos };
