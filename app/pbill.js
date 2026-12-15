'use strict';
/* Purchase bill read by AI -> check -> stock in.
 * The extract-purchase-bill function saves what it read on the photo (ai_items).
 * Here the user checks each line, picks the medicine, and saves: receive_stock per
 * line, the distributor (found or added) and the bill amount in the account book. */

const PB_TEXT = {
  te: {
    readBill: '📖 బిల్లు చదివించండి', h_pbbatch: 'వచ్చిన బిల్లులు', pbDupFile: 'ఇప్పటికే వచ్చింది', pbRetry: '↻ మళ్ళీ', pbDone: '✓ అయిపోయింది', pbCheck: '✅ చెక్', pbStocked: '✓ స్టాక్‌లో', checkBill: '✅ చెక్ చేసి స్టాక్ ఎక్కించండి', h_pbreview: 'బిల్లు చెక్', supplier: 'డిస్ట్రిబ్యూటర్',
    invoiceDate: 'తేదీ', grandTotal: 'మొత్తం ₹', pickMed: 'మందు', searchOther: '🔍 వేరే మందు', newMedBtn: '+ కొత్త మందు', skipLine: 'వద్దు',
    qtyL: 'ప్యాక్‌లు', freeL: 'ఉచితం', rateL: 'రేటు ₹', mrpL: 'MRP ₹', gstL: 'GST %', discL: 'డిస్కౌంట్ %', expL: 'ఎక్స్‌పైరీ', batchL: 'బ్యాచ్',
    saveAll: 'స్టాక్ ఎక్కించండి', savedLines: 'లైన్లు స్టాక్‌లో పడ్డాయి', already: '✓ స్టాక్‌లో ఉంది', toBook: 'అకౌంట్ బుక్‌లో బాకీ',
    lineErr: 'లైన్', noMed: 'మందు ఎంచుకోండి', linesSum: 'లైన్ల మొత్తం ₹', dupBill: '⚠ ఈ బిల్లు ఇప్పటికే ఎక్కించారు', st_auto_pb: '✓', st_review_pb: '?', st_manual_pb: '✎', lines: 'లైన్లు', units: 'యూనిట్లు',
  },
  en: {
    readBill: '📖 Read bill', h_pbbatch: 'Bills received', pbDupFile: 'Already received', pbRetry: '↻ Retry', pbDone: '✓ Done', pbCheck: '✅ Check', pbStocked: '✓ Stocked', checkBill: '✅ Check and stock in', h_pbreview: 'Check bill', supplier: 'Distributor',
    invoiceDate: 'Date', grandTotal: 'Total ₹', pickMed: 'Medicine', searchOther: '🔍 Other medicine', newMedBtn: '+ New medicine', skipLine: 'Skip',
    qtyL: 'Packs', freeL: 'Free', rateL: 'Rate ₹', mrpL: 'MRP ₹', gstL: 'GST %', discL: 'Discount %', expL: 'Expiry', batchL: 'Batch',
    saveAll: 'Stock in', savedLines: 'lines added to stock', already: '✓ In stock', toBook: 'Due in account book',
    lineErr: 'Line', noMed: 'Choose the medicine', linesSum: 'Lines total ₹', dupBill: '⚠ This bill is already stocked', st_auto_pb: '✓', st_review_pb: '?', st_manual_pb: '✎', lines: 'lines', units: 'units',
  },
};

// Buttons on the purchase-bill photo page.
function pbActionsHtml(p, ctx) {
  if (!canBill(ctx.b)) return '';
  const read = p.ai_items && p.ai_items.kind === 'purchase_bill';
  return `${read ? `<button class="btn" type="button" id="pbCheck">${esc(t('checkBill'))}</button>` : ''}
    <button class="btn ${read ? 'secondary' : ''}" type="button" id="pbRead">${esc(t(read ? 'readAgain' : 'readBill'))}</button><div class="err" id="pbErr"></div>`;
}
function wirePbActions(p) {
  const chk = app.querySelector('#pbCheck');
  if (chk) chk.addEventListener('click', () => { state.pb = null; state.pbPhotoId = p.id; state.view = 'pbreview'; render(); });
  const read = app.querySelector('#pbRead'); if (!read) return;
  read.addEventListener('click', async () => {
    read.disabled = true; read.textContent = t('reading');
    const { data, error: msg } = await readPurchaseBill(p.id);
    if (msg) { app.querySelector('#pbErr').textContent = msg; read.disabled = false; read.textContent = t('readBill'); return; }
    if (data && data.warnings && data.warnings.length) state.flash = { kind: 'warn', text: data.warnings.join(' ') };
    state.pb = null; state.pbPhotoId = p.id; state.view = 'pbreview'; render();
  });
}

// The AI reader (extract-purchase-bill). One retry when the AI is busy (429).
async function readPurchaseBill(photoId) {
  for (let attempt = 0; ; attempt++) {
    const { data, error } = await db.functions.invoke('extract-purchase-bill', { body: { photo_id: photoId } });
    if (!error) return { data };
    const status = error.context && error.context.status;
    if (status === 429 && attempt === 0) { await new Promise((r) => setTimeout(r, 5000)); continue; }
    let msg = error.message;
    try { const j = await error.context.json(); if (j && j.error) msg = j.error; } catch { /* keep */ }
    return { error: msg };
  }
}

// ---------------------------------------------------------------------------
// 1-tap import: PDFs shared into the app (WhatsApp → Share → Bharose) are saved
// as purchase bills and read by AI one after another; the chemist then checks
// each bill. A PDF that is not a bill goes back to the usual chooser.
// ---------------------------------------------------------------------------
const PB_SEEN_KEY = 'bh_pb_seen';
async function fileSha256(file) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
  return Array.from(h, (b) => b.toString(16).padStart(2, '0')).join('');
}
function pbSeen() { try { return JSON.parse(localStorage.getItem(PB_SEEN_KEY) || '{}'); } catch { return {}; } }
function pbRemember(key, photoId) {
  const m = pbSeen(); m[key] = photoId;
  const keys = Object.keys(m); for (const k of keys.slice(0, Math.max(0, keys.length - 300))) delete m[k];
  try { localStorage.setItem(PB_SEEN_KEY, JSON.stringify(m)); } catch { /* storage full: no duplicate check */ }
}
const PB_BATCH_MAX = 50;
async function importSharedBills(ctx, files) {
  files = files.slice(0, PB_BATCH_MAX);
  const batch = { running: true, done: 0, total: files.length, items: [] };
  state.pbBatch = batch; state.view = 'pbbatch'; render();
  for (const file of files) {
    const it = { name: file.name };
    await importOneBill(ctx, file, it);
    if (!it.notBill) batch.items.push(it);
    batch.done++;
    if (state.view === 'pbbatch') render();
  }
  batch.running = false;
  const ok = batch.items.filter((x) => x.read && !x.dup);
  if (batch.items.length === 1 && ok.length === 1 && !state.inbox.length) return openBatchBill(ok[0], true);
  if (!batch.items.length) { state.pbBatch = null; state.view = 'business'; }
  render();
}
// One file of a batch: skip a file already received, else upload and read it.
// A failed upload keeps the file on the item so Retry can send it again.
async function importOneBill(ctx, file, it) {
  try {
    const key = ctx.b.id + ':' + await fileSha256(file);
    const seen = pbSeen()[key];
    const old = seen ? (await db.from('shop_photos').select('id,ai_items').eq('id', seen).maybeSingle()).data : null;
    if (old) { it.id = old.id; it.dup = true; pbItemFrom(it, old.ai_items); return; }
    const up = await uploadShopFile(ctx.b.id, 'purchase_bill', file);
    if (up.error) { it.err = friendlyError(up.error); it.file = file; return; }
    it.id = up.id; it.file = null; it.err = null; pbRemember(key, up.id);
    const r = await readPurchaseBill(up.id);
    if (r.error) it.err = r.error;
    else if (!r.data.is_invoice) { await dropShopPhoto(up.id); pbRemember(key, null); it.notBill = true; file.bhAsk = true; state.inbox.push(file); }
    else pbItemFrom(it, r.data);
  } catch (e) { it.err = friendlyError(e); it.file = it.id ? null : file; }
}
function pbItemFrom(it, ai) {
  if (!ai || ai.kind !== 'purchase_bill') return;
  it.read = true;
  it.supplier = ai.supplier && ai.supplier.name;
  it.invoice = ai.invoice && ai.invoice.no;
  it.total = ai.totals && ai.totals.grand_total;
  it.lines = (ai.lines || []).length;
  it.stocked = (ai.lines || []).some((l) => l.saved);
}
async function dropShopPhoto(id) {
  const { data } = await db.from('shop_photos').select('path').eq('id', id).maybeSingle();
  await db.from('shop_photos').delete().eq('id', id);
  if (data) await db.storage.from(PHOTO_BUCKET).remove([data.path]);
}
function openBatchBill(it, only) {
  if (only) state.pbBatch = null;
  state.pb = null; state.pbPhotoId = it.id; state.photoId = it.id; state.photoBack = 'photos';
  state.view = 'pbreview'; render();
}
async function renderPbBatch() {
  const ctx = hubCtx(); if (!ctx) return;
  const b = state.pbBatch;
  if (!b) { state.view = 'business'; return render(); }
  if (!b.running) {
    // Refresh "stocked" marks after a bill was checked.
    const ids = b.items.filter((x) => x.id).map((x) => x.id);
    if (ids.length) { const { data } = await db.from('shop_photos').select('id,ai_items').in('id', ids); for (const r of data || []) { const it = b.items.find((x) => x.id === r.id); if (it) pbItemFrom(it, r.ai_items); } }
  }
  const row = (it, i) => `<div class="li"><div><b>${esc(it.supplier || it.name)}</b><small>${esc([it.invoice, it.lines != null ? `${it.lines} ${t('lines')}` : '', it.total ? rupees(Math.round(it.total * 100)) : ''].filter(Boolean).join(' · '))}${it.dup ? ` · ${esc(t('pbDupFile'))}` : ''}${it.err ? `<span class="err">${esc(it.err)}</span>` : ''}</small></div>
    ${it.stocked ? `<span class="in">${esc(t('pbStocked'))}</span>` : it.read ? `<button class="btn" type="button" data-pbopen="${i}">${esc(t('pbCheck'))}</button>` : it.id || it.file ? `<button class="btn secondary" type="button" data-pbretry="${i}">${esc(t('pbRetry'))}</button>` : ''}</div>`;
  app.innerHTML = `${hubHead(t('h_pbbatch'), b.running ? null : 'business')}
    ${b.running ? `<div class="card"><p>📖 ${esc(t('reading'))} ${b.done + 1 > b.total ? b.total : b.done + 1} / ${b.total}</p><progress id="pbProg" max="${b.total}" value="${b.done}"></progress></div>` : ''}
    <div class="card" id="pbBatch">${b.items.map(row).join('')}</div>
    ${b.running ? '' : `<button class="btn secondary" type="button" id="pbBatchDone">${esc(t('pbDone'))}</button>`}`;
  finish();
  if (b.running) return;
  app.querySelectorAll('[data-pbopen]').forEach((x) => x.addEventListener('click', () => openBatchBill(b.items[Number(x.dataset.pbopen)], false)));
  app.querySelectorAll('[data-pbretry]').forEach((x) => x.addEventListener('click', async () => {
    const it = b.items[Number(x.dataset.pbretry)]; x.disabled = true; x.textContent = t('reading');
    if (!it.id && it.file) { it.err = null; await importOneBill(ctx, it.file, it); if (it.notBill) b.items.splice(b.items.indexOf(it), 1); return render(); }
    const r = await readPurchaseBill(it.id);
    if (r.error) it.err = r.error; else { it.err = null; pbItemFrom(it, r.data); }
    render();
  }));
  app.querySelector('#pbBatchDone').addEventListener('click', () => { state.pbBatch = null; state.view = 'business'; render(); });
}

function pbExpiryIso(mmyy) {
  const m = /^(\d{2})\/(\d{2})$/.exec(String(mmyy || '').trim());
  if (!m || +m[1] < 1 || +m[1] > 12) return null;
  const y = 2000 + Number(m[2]); const mo = Number(m[1]);
  return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); // last day of that month
}
// Cost per pack for stock value: rate after discount, spread over free packs; GST added for non-GST shops.
function pbCostPaise(l, gstShop) {
  if (l.rate == null || l.rate === '') return null;
  const rate = Number(l.rate) * (1 - Number(l.discount_percent || 0) / 100) * (gstShop ? 1 : 1 + Number(l.gst_percent || 0) / 100);
  const qty = Number(l.qty) || 0; const free = Number(l.free_qty) || 0;
  if (!(rate >= 0) || qty < 1) return null;
  return Math.round((rate * 100 * qty) / (qty + free));
}

// Line amount as qty x rate less discount, and whether it differs from the printed amount.
function pbLineCalc(l) {
  const q = Number(l.qty); const r = Number(l.rate);
  if (!(q > 0) || l.rate === '' || l.rate == null || !(r >= 0)) return null;
  return Math.round(q * r * (1 - Number(l.discount_percent || 0) / 100) * 100) / 100;
}
function pbLineOff(l) {
  const c = pbLineCalc(l); const a = Number(l.amount);
  return c != null && l.amount != null && l.amount !== '' && a > 0 && Math.abs(c - a) > Math.max(1, a * 0.01);
}
function pbLinesTotal(lines) {
  let sum = 0;
  for (const l of lines) {
    const c = pbLineCalc(l); if (c == null) return null;
    sum += c * (1 + Number(l.gst_percent || 0) / 100);
  }
  return Math.round(sum * 100) / 100;
}

async function renderPbReview() {
  const ctx = hubCtx(); if (!ctx) return;
  if (!canBill(ctx.b)) { state.view = 'photos'; return render(); }
  if (!state.pb || state.pb.photoId !== state.pbPhotoId) {
    app.innerHTML = `<p class="muted">${esc(t('loading'))}</p>`;
    const [{ data: p }, { data: dists }] = await Promise.all([
      db.from('shop_photos').select('id,ai_items').eq('id', state.pbPhotoId).maybeSingle(),
      db.from('distributors').select('id,name,gstin').eq('business_id', ctx.b.id).order('name'),
    ]);
    if (!p || !p.ai_items || p.ai_items.kind !== 'purchase_bill') { state.view = 'photo'; return render(); }
    const ai = JSON.parse(JSON.stringify(p.ai_items));
    const skuIds = [...new Set(ai.lines.flatMap((l) => (l.candidates || []).map((c) => c.sku_id)))];
    const { data: skus } = skuIds.length ? await db.from('medicine_master').select('id,brand_name,pack_size,pack_label,mrp,gst_rate').in('id', skuIds) : { data: [] };
    const byId = Object.fromEntries((skus || []).map((s) => [s.id, s]));
    for (const l of ai.lines) {
      l.include = !l.saved && l.status !== 'manual_required';
      l.sku = l.selected_sku_id ? byId[l.selected_sku_id] || null : (l.status === 'needs_review' && l.candidates && l.candidates[0] ? byId[l.candidates[0].sku_id] || null : null);
      l.options = (l.candidates || []).map((c) => byId[c.sku_id]).filter(Boolean);
      if (l.gst_percent == null && l.sku) l.gst_percent = Number(l.sku.gst_rate ?? 5);
      if (l.mrp == null && l.sku) l.mrp = Number(l.sku.mrp);
    }
    const sup = ai.supplier || {};
    if (sup.gstin && ctx.b.gstin && sup.gstin === ctx.b.gstin) sup.gstin = null;
    let dup = false;
    if (ai.invoice && ai.invoice.no && !ai.booked && !ai.lines.some((l) => l.saved)) {
      const [{ data: me }, { data: ph }] = await Promise.all([
        db.from('money_entries').select('id').eq('business_id', ctx.b.id).eq('kind', 'distributor_bill').eq('note', ai.invoice.no).limit(1),
        db.from('shop_photos').select('id,ai_items').eq('business_id', ctx.b.id).eq('kind', 'purchase_bill').neq('id', p.id).eq('ai_items->invoice->>no', ai.invoice.no).limit(5),
      ]);
      dup = (me || []).length > 0 || (ph || []).some((x) => x.ai_items && (x.ai_items.booked || (x.ai_items.lines || []).some((l) => l.saved)));
      if (dup) for (const l of ai.lines) l.include = false;
    }
    const dist = (dists || []).find((d) => (sup.gstin && d.gstin === sup.gstin) || (sup.name && d.name.toLowerCase() === sup.name.toLowerCase()));
    state.pb = { photoId: p.id, ai, dup, dists: dists || [], supplierName: dist ? dist.name : sup.name || '', gstin: sup.gstin || null };
  }
  const pb = state.pb; const ai = pb.ai;
  const gstShop = ctx.b.gst_billing === true;
  const lineHtml = (l, i) => {
    const units = l.sku ? (Number(l.qty || 0) + Number(l.free_qty || 0)) * l.sku.pack_size : 0;
    if (l.saved) return `<div class="card pbline done"><b>${esc(l.product_name)}</b><small class="in">${esc(t('already'))}</small></div>`;
    return `<div class="card pbline ${l.include ? '' : 'off'}" data-line="${i}">
      <div class="line-top"><b>${esc(l.product_name)}</b><label class="check"><input type="checkbox" data-f="include" ${l.include ? 'checked' : ''}> ✓</label></div>
      <small class="muted">${esc([l.mfg, l.pack, l.hsn].filter(Boolean).join(' · '))}</small>
      <label>${esc(t('pickMed'))} <b class="${l.status === 'auto_matched' ? 'in' : l.status === 'needs_review' ? 'warn' : 'out'}">${esc(t({ auto_matched: 'st_auto_pb', needs_review: 'st_review_pb' }[l.status] || 'st_manual_pb'))}</b></label>
      <select data-f="sku"><option value="">—</option>${l.options.map((s) => `<option value="${esc(s.id)}" ${l.sku && l.sku.id === s.id ? 'selected' : ''}>${esc(s.brand_name)} · ${esc(s.pack_label)}</option>`).join('')}${l.sku && !l.options.some((s) => s.id === l.sku.id) ? `<option value="${esc(l.sku.id)}" selected>${esc(l.sku.brand_name)} · ${esc(l.sku.pack_label)}</option>` : ''}</select>
      <div class="row2"><button type="button" class="btn secondary" data-search="${i}">${esc(t('searchOther'))}</button><button type="button" class="btn secondary" data-newmed="${i}">${esc(t('newMedBtn'))}</button></div>
      <div data-searchbox="${i}"></div>
      <div class="row"><div><label>${esc(t('batchL'))}</label><input data-f="batch_no" maxlength="30" value="${esc(l.batch_no || '')}"></div>
        <div><label>${esc(t('expL'))}</label><input data-f="expiry" maxlength="5" inputmode="numeric" placeholder="08/28" value="${esc(l.expiry || '')}"></div></div>
      <div class="row"><div><label>${esc(t('qtyL'))}</label><input data-f="qty" inputmode="numeric" value="${esc(l.qty ?? '')}"></div>
        <div><label>${esc(t('freeL'))}</label><input data-f="free_qty" inputmode="numeric" value="${esc(l.free_qty ?? 0)}"></div>
        <div><label>${esc(t('gstL'))}</label><input data-f="gst_percent" inputmode="decimal" value="${esc(l.gst_percent ?? '')}"></div></div>
      <div class="row"><div><label>${esc(t('mrpL'))}</label><input data-f="mrp" inputmode="decimal" value="${esc(l.mrp ?? '')}"></div>
        <div><label>${esc(t('rateL'))}</label><input data-f="rate" inputmode="decimal" value="${esc(l.rate ?? '')}"></div>
        <div><label>${esc(t('discL'))}</label><input data-f="discount_percent" inputmode="decimal" value="${esc(l.discount_percent ?? 0)}"></div></div>
      <small class="warn" data-off ${pbLineOff(l) ? '' : 'hidden'}>⚠ ₹${esc(pbLineCalc(l) ?? '')} ≠ ₹${esc(l.amount ?? '')}</small>
      ${l.sku ? `<small class="muted" data-units>${units} ${esc(t('units'))}</small>` : ''}
    </div>`;
  };
  app.innerHTML = `${hubHead(t('h_pbreview'), state.pbBatch ? 'pbbatch' : 'photo')}
    <div class="card">
      <label for="pbSup">${esc(t('supplier'))}</label><input id="pbSup" list="pbDists" maxlength="120" value="${esc(pb.supplierName)}">
      <datalist id="pbDists">${pb.dists.map((d) => `<option value="${esc(d.name)}"></option>`).join('')}</datalist>
      <div class="row"><div><label for="pbNo">${esc(t('invoiceNo'))}</label><input id="pbNo" maxlength="40" value="${esc(ai.invoice.no || '')}"></div>
        <div><label for="pbDate">${esc(t('invoiceDate'))}</label><input id="pbDate" type="date" value="${esc(ai.invoice.date || todayIST())}"></div></div>
      ${pb.dup ? `<p class="err" id="pbDup">${esc(t('dupBill'))}</p>` : ''}
      <label for="pbTotal">${esc(t('grandTotal'))}</label><input id="pbTotal" inputmode="decimal" value="${esc(ai.totals.grand_total ?? '')}">
      <small id="pbSum"></small>
      <label class="check"><input type="checkbox" id="pbBook" ${ai.booked ? 'disabled' : pb.dup ? '' : 'checked'}> ${esc(t('toBook'))}${ai.booked ? ' ✓' : ''}</label>
    </div>
    <h3>${ai.lines.length} ${esc(t('lines'))}</h3>
    ${ai.lines.map(lineHtml).join('')}
    <div class="err" id="pbSaveErr"></div>
    <button class="btn" type="button" id="pbSave">${esc(t('saveAll'))}</button>`;
  finish();
  const sumEl = app.querySelector('#pbSum');
  const showSum = () => {
    const tot = pbLinesTotal(ai.lines); const bill = Number(ai.totals.grand_total);
    sumEl.textContent = tot == null ? '' : `${t('linesSum')} ${tot.toFixed(2)}`;
    sumEl.className = tot != null && bill > 0 && Math.abs(tot - bill) > Math.max(2, bill * 0.01) ? 'warn' : 'muted';
  };
  showSum();
  // keep edits in state
  app.querySelectorAll('[data-line]').forEach((card) => {
    const l = ai.lines[Number(card.dataset.line)];
    card.querySelectorAll('[data-f]').forEach((inp) => inp.addEventListener(inp.type === 'checkbox' || inp.tagName === 'SELECT' ? 'change' : 'input', () => {
      const f = inp.dataset.f;
      if (f === 'include') { l.include = inp.checked; card.classList.toggle('off', !inp.checked); return; }
      if (f === 'sku') { l.sku = l.options.find((s) => s.id === inp.value) || (l.sku && l.sku.id === inp.value ? l.sku : null); if (l.sku && l.gst_percent === '') l.gst_percent = Number(l.sku.gst_rate ?? 5); if (l.sku) { l.include = true; if (!(Number(l.mrp) > 0)) l.mrp = Number(l.sku.mrp); } return renderPbReview(); }
      l[f] = inp.value.trim();
      const u = card.querySelector('[data-units]');
      if (u && l.sku) u.textContent = `${((Number(l.qty) || 0) + (Number(l.free_qty) || 0)) * l.sku.pack_size} ${t('units')}`;
      const off = card.querySelector('[data-off]');
      off.hidden = !pbLineOff(l); off.textContent = `⚠ ₹${pbLineCalc(l) ?? ''} ≠ ₹${l.amount ?? ''}`;
      showSum();
    }));
  });
  ['pbSup', 'pbNo', 'pbDate', 'pbTotal'].forEach((id) => app.querySelector('#' + id).addEventListener('input', (e) => {
    if (id === 'pbSup') pb.supplierName = e.target.value; else if (id === 'pbNo') ai.invoice.no = e.target.value; else if (id === 'pbDate') ai.invoice.date = e.target.value; else { ai.totals.grand_total = e.target.value; showSum(); }
  }));
  app.querySelectorAll('[data-search]').forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.dataset.search); const box = app.querySelector(`[data-searchbox="${i}"]`);
    app.querySelectorAll('[data-searchbox]').forEach((x) => { x.innerHTML = ''; });
    mountSearch(box, { withStock: false, onPick: (sku) => { const l = ai.lines[i]; l.sku = sku; l.include = true; if (!(Number(l.mrp) > 0)) l.mrp = Number(sku.mrp); renderPbReview(); }, onAddNew: (q) => openPbNewMed(i, q) }).focus();
  }));
  app.querySelectorAll('[data-newmed]').forEach((b) => b.addEventListener('click', () => openPbNewMed(Number(b.dataset.newmed), ai.lines[Number(b.dataset.newmed)].product_name)));
  app.querySelector('#pbSave').addEventListener('click', () => savePb(ctx, gstShop));
}

function openPbNewMed(i, name) {
  state.pbNewLine = i;
  state.newMed = { name: String(name || '').replace(/\b(TAB|TABS|CAP|CAPS|SYP|SYR|INJ)\b\.?/gi, '').replace(/\s+/g, ' ').trim(), returnTo: 'pbreview' };
  state.view = 'newmed';
  render();
}

async function savePb(ctx, gstShop) {
  const pb = state.pb; const ai = pb.ai;
  const err = app.querySelector('#pbSaveErr'); const btn = app.querySelector('#pbSave');
  err.textContent = '';
  const todo = ai.lines.map((l, i) => ({ l, i })).filter(({ l }) => l.include && !l.saved);
  const Eng = window.BillingEngine;
  // Validate everything first.
  for (const { l, i } of todo) {
    const where = `${t('lineErr')} ${i + 1} (${l.product_name}): `;
    if (!l.sku) { err.textContent = where + t('noMed'); return; }
    const blankExp = !String(l.expiry || '').trim();
    const exp = blankExp ? null : pbExpiryIso(l.expiry);
    if (!blankExp && !exp) { err.textContent = where + t('badExpiry'); return; }
    if (exp && new Date(exp).getTime() < Date.now()) { err.textContent = where + t('expiredStock'); return; }
    const qty = Number(l.qty); const free = Number(l.free_qty || 0);
    if (!Number.isInteger(qty) || qty < 1 || !Number.isInteger(free) || free < 0) { err.textContent = where + t('badPacks'); return; }
    if (!(Number(l.mrp) > 0)) { err.textContent = where + `${t('mrpL')} ${t('badAmount')}`; return; }
    const g = Number(l.gst_percent);
    if (!(g >= 0 && g <= 40)) { err.textContent = where + `${t('gstL')} ${t('badAmount')}`; return; }
    if (l.rate !== '' && l.rate != null && !(Number(l.rate) >= 0)) { err.textContent = where + `${t('rateL')} ${t('badAmount')}`; return; }
  }
  btn.disabled = true;
  let done = 0;
  const savedNow = [];
  for (const { l } of todo) {
    btn.textContent = `${t('loading')} ${done + 1}/${todo.length}`;
    const { error } = await db.rpc('receive_stock', {
      p_business: ctx.b.id, p_sku: l.sku.id, p_batch_no: (l.batch_no || '').trim(), p_expiry: String(l.expiry || '').trim() ? pbExpiryIso(l.expiry) : null,
      p_mrp_paise: Eng.toPaise(String(Number(l.mrp).toFixed(2))), p_cost_paise: pbCostPaise(l, gstShop),
      p_units: (Number(l.qty) + Number(l.free_qty || 0)) * l.sku.pack_size, p_gst_rate: Number(l.gst_percent),
    });
    if (error) { err.textContent = `${l.product_name}: ${friendlyError(error)}`; break; }
    l.saved = true; l.include = false; l.selected_sku_id = l.sku.id; done += 1; savedNow.push(l);
  }
  // Distributor bill in the account book (once).
  const book = app.querySelector('#pbBook');
  const total = parsePaise(String(ai.totals.grand_total ?? '').trim());
  if (!err.textContent && book && book.checked && !ai.booked && total && pb.supplierName.trim().length >= 2) {
    let dist = pb.dists.find((d) => d.name.toLowerCase() === pb.supplierName.trim().toLowerCase());
    if (!dist) {
      const ins = await db.from('distributors').insert({ business_id: ctx.b.id, name: pb.supplierName.trim(), gstin: pb.gstin }).select('id,name,gstin').single();
      if (ins.error) err.textContent = friendlyError(ins.error); else { dist = ins.data; pb.dists.push(dist); }
    }
    if (dist) {
      const me = await db.from('money_entries').insert({ business_id: ctx.b.id, kind: 'distributor_bill', amount_paise: total, distributor_id: dist.id, note: (ai.invoice.no || '').slice(0, 120) || null, entry_date: ai.invoice.date || todayIST() });
      if (me.error) err.textContent = friendlyError(me.error); else ai.booked = true;
    }
  }
  // Purchase history: who supplied what, when, at what rate.
  { const dist = distributorByName(pb.dists, pb.supplierName);
    const p = (v) => (v == null || v === '' || !(Number(v) >= 0) ? null : Eng.toPaise(String(Number(v).toFixed(2))));
    await recordPurchases(ctx.b.id, savedNow.map((l) => ({
      sku_id: l.sku.id, distributor_id: dist ? dist.id : null, distributor_name: dist ? null : (pb.supplierName.trim().length >= 2 ? pb.supplierName.trim().slice(0, 120) : null),
      bill_photo_id: pb.photoId, invoice_no: (ai.invoice.no || '').trim().slice(0, 40) || null, invoice_date: ai.invoice.date || null,
      batch_no: (l.batch_no || '').trim().slice(0, 30), expiry: String(l.expiry || '').trim() ? pbExpiryIso(l.expiry) : null,
      packs: Number(l.qty), free_packs: Number(l.free_qty || 0), units: (Number(l.qty) + Number(l.free_qty || 0)) * l.sku.pack_size,
      rate_paise: p(l.rate), discount_percent: Number(l.discount_percent || 0), gst_rate: Number(l.gst_percent), mrp_paise: p(l.mrp),
      cost_paise: pbCostPaise(l, gstShop), source: 'bill',
    }))); }
  // Remember what was saved, so the same bill is not stocked twice.
  const keep = { ...ai, lines: ai.lines.map(({ sku, options, include, ...rest }) => rest) };
  await db.from('shop_photos').update({ ai_items: keep }).eq('id', pb.photoId);
  if (err.textContent) { btn.disabled = false; btn.textContent = t('saveAll'); return renderPbReview().then(() => { app.querySelector('#pbSaveErr').textContent = err.textContent; }); }
  const waiting = await stockArrived(ctx.b.id, todo.filter(({ l }) => l.saved).map(({ l }) => ({ skuId: l.sku.id, packs: Number(l.qty) + Number(l.free_qty || 0) })));
  state.flash = { kind: 'good', text: `✓ ${done} ${t('savedLines')}${ai.booked ? ' · ' + t('toBook') + ' ✓' : ''}${arrivedFlash(waiting)}` };
  state.pb = null;
  state.view = state.pbBatch ? 'pbbatch' : 'photo';
  render();
}
