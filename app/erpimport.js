'use strict';
/* File import from billing software (Marg ERP, ProfitMaker) or a distributor's Excel/CSV.
 * 1. pick the software and what the file is (purchase bill / opening stock), choose the file;
 * 2. every line is matched to a catalog medicine on brand + strength + form + pack
 *    (lib/erpFormats.js matchSku) - never on brand alone; unsure lines are picked by hand;
 * 3. save: receive_stock per line (+ purchase history and the distributor bill for a purchase).
 * A pharmacist's pick is remembered for the shop (shop_item_aliases; on the phone until
 * that table exists), so the same spelling matches by itself next time. */

const ERP_TEXT = {
  te: {
    r_erpImport: 'Marg / ProfitMaker / డిస్ట్రిబ్యూటర్ ఫైల్', h_erp: 'ఫైల్ నుండి స్టాక్', erpSoftware: 'మీ బిల్లింగ్ సాఫ్ట్‌వేర్', erpKind: 'ఫైల్ రకం',
    erpPurchase: 'కొనుగోలు బిల్లు (కొత్త స్టాక్)', erpStock: 'ప్రస్తుత స్టాక్ లిస్ట్ (మొదటి స్టాక్)', erpFile: 'Excel (.xlsx) లేదా CSV ఫైల్', erpRead: 'ఫైల్ చదవండి',
    erpTemplate: '⬇ ఖాళీ టెంప్లేట్', erpDraft: 'గమనిక: Marg / ProfitMaker కాలమ్ పేర్లు ఇంకా నిజమైన ఫైల్‌తో సరిచూడలేదు. చాలా పేర్లు గుర్తిస్తుంది; ఏదైనా కాలమ్ రాకపోతే క్రింద చూపిస్తాం.',
    erpNoName: 'ఈ ఫైల్‌లో మందు పేరు కాలమ్ కనిపించలేదు (Item Name / Product Name).', erpTooMany: 'ఒకసారి గరిష్ఠంగా {n} లైన్లు. ఫైల్‌ను విడగొట్టి ఎక్కించండి.', erpEmpty: 'ఫైల్‌లో లైన్లు లేవు.',
    erpMatching: 'మందులు సరిపోలుస్తున్నాం…', erpLines: 'లైన్లు', erpAuto: 'సరిపోయాయి', erpConfirm: 'మీరు ఎంచుకోవాలి', erpNew: 'కేటలాగ్‌లో లేవు', erpWarn: 'హెచ్చరికలు', erpDup: 'రెండుసార్లు ఉన్నవి వదిలేశాం', erpUnmapped: 'చదవని కాలమ్‌లు',
    erpPick: 'మందు ఎంచుకోండి', erpSaveAll: 'స్టాక్ ఎక్కించండి', erpSaved: 'లైన్లు స్టాక్‌లో పడ్డాయి', erpRemember: 'ఈ పేరును గుర్తుంచుకుంటాం',
    erpNoQty: 'ప్యాక్‌ల సంఖ్య లేదు', erpNoMrp: 'MRP లేదు', erpBadExp: 'ఎక్స్‌పైరీ చదవలేకపోయాం', erpExpired: 'ఎక్స్‌పైరీ అయిపోయింది', erpNewFile: '← వేరే ఫైల్',
    w_expired: 'ఎక్స్‌పైరీ అయిపోయింది', w_expiry_unreadable: 'ఎక్స్‌పైరీ చదవలేదు', w_no_expiry: 'ఎక్స్‌పైరీ లేదు', w_no_batch: 'బ్యాచ్ లేదు', w_no_pack: 'ప్యాక్ లేదు', w_gst_not_standard: 'GST % సరికాదు', w_rate_above_mrp: 'రేటు > MRP', w_banned_item: 'నిషేధిత మందు',
  },
  en: {
    r_erpImport: 'Marg / ProfitMaker / distributor file', h_erp: 'Stock from a file', erpSoftware: 'Your billing software', erpKind: 'What is in the file',
    erpPurchase: 'Purchase bill (new stock)', erpStock: 'Current stock list (opening stock)', erpFile: 'Excel (.xlsx) or CSV file', erpRead: 'Read file',
    erpTemplate: '⬇ Blank template', erpDraft: 'Note: Marg / ProfitMaker column names are not yet checked against a real file. Most spellings are recognised; any column not read is listed below.',
    erpNoName: 'No medicine name column found in this file (Item Name / Product Name).', erpTooMany: 'At most {n} lines at a time. Split the file.', erpEmpty: 'The file has no lines.',
    erpMatching: 'Matching medicines…', erpLines: 'lines', erpAuto: 'matched', erpConfirm: 'to choose', erpNew: 'not in catalog', erpWarn: 'warnings', erpDup: 'repeated lines skipped', erpUnmapped: 'Columns not read',
    erpPick: 'Choose the medicine', erpSaveAll: 'Stock in', erpSaved: 'lines added to stock', erpRemember: 'This name will be remembered',
    erpNoQty: 'No pack quantity', erpNoMrp: 'No MRP', erpBadExp: 'Expiry not readable', erpExpired: 'Expired', erpNewFile: '← Another file',
    w_expired: 'Expired', w_expiry_unreadable: 'Expiry not readable', w_no_expiry: 'No expiry', w_no_batch: 'No batch', w_no_pack: 'No pack', w_gst_not_standard: 'GST % unusual', w_rate_above_mrp: 'Rate above MRP', w_banned_item: 'Banned item',
  },
};

const ERP_MAX_LINES = 500;
const ERP_PROFILES = ['marg_erp', 'profitmaker', 'generic_distributor'];

// ---------------------------------------------------------------- shop aliases
// shop_item_aliases (business_id, alias_key, sku_id). Falls back to the phone when the
// table is not there yet, so the screen works before the SQL is applied.
const erpLocalKey = (bizId) => `bharose_erp_aliases_${bizId}`;
async function erpLoadAliases(bizId) {
  const { data, error } = await db.from('shop_item_aliases').select('alias_key,sku_id').eq('business_id', bizId).limit(5000);
  if (error) {
    let local = {}; try { local = JSON.parse(localStorage.getItem(erpLocalKey(bizId)) || '{}'); } catch { local = {}; }
    return { map: local, inDb: false };
  }
  return { map: Object.fromEntries((data || []).map((r) => [r.alias_key, r.sku_id])), inDb: true };
}
async function erpSaveAliases(bizId, entries, inDb, profile) {
  if (!entries.length) return;
  if (inDb) {
    const { error } = await db.from('shop_item_aliases').upsert(entries.map(([alias_key, sku_id]) => ({ business_id: bizId, alias_key, sku_id, source: profile })), { onConflict: 'business_id,alias_key' });
    if (!error) return;
    console.warn('shop_item_aliases', error);
  }
  let local = {}; try { local = JSON.parse(localStorage.getItem(erpLocalKey(bizId)) || '{}'); } catch { local = {}; }
  for (const [k, v] of entries) local[k] = v;
  localStorage.setItem(erpLocalKey(bizId), JSON.stringify(local));
}

// ---------------------------------------------------------------- matching
// Catalog row (medicine_master) -> the shape ErpFormats.matchSku compares.
function erpCatalogItem(s) {
  return { sku_id: s.id, brand: s.brand_name, strength: '', dosage_form: s.dosage_form, pack: s.pack_label, pack_units: ['Tab', 'Cap'].includes(s.dosage_form) ? s.pack_size : null };
}
async function erpCandidates(bizId, row) {
  const sp = ErpFormats.splitName(row.brand);
  const queries = [[sp.brand, row.strength || sp.strength].filter(Boolean).join(' '), sp.brand, row.brand].filter((q, i, a) => q && q.length >= 2 && a.indexOf(q) === i);
  for (const q of queries) {
    const { data, error } = await shopFn('findMedicine', { query: q, limit: 8 }, bizId);
    if (error) return { error };
    if (data.items.length) return { items: data.items };
  }
  return { items: [] };
}
async function erpMatchAll(ctx, rows, aliases, onProgress) {
  const out = new Array(rows.length);
  const cache = new Map();
  let next = 0; let done = 0; let failure = null;
  const known = {}; // sku_id -> medicine_master row, for alias hits
  const aliasIds = [...new Set(rows.map((r) => aliases[ErpFormats.aliasKey(r)]).filter(Boolean))];
  if (aliasIds.length) {
    const { data } = await db.from('medicine_master').select('id,brand_name,salt_composition,dosage_form,pack_size,pack_label,mrp,schedule,category,gst_rate,hsn,verified').in('id', aliasIds);
    for (const s of data || []) known[s.id] = s;
  }
  async function worker() {
    while (next < rows.length && !failure) {
      const i = next++; const row = rows[i];
      let items = [];
      if (!aliases[ErpFormats.aliasKey(row)] || !known[aliases[ErpFormats.aliasKey(row)]]) {
        const key = ErpFormats.matchKey(row);
        if (!cache.has(key)) cache.set(key, erpCandidates(ctx.b.id, row));
        const c = await cache.get(key);
        if (c.error) { failure = c.error; return; }
        items = c.items;
      }
      for (const s of items) known[s.id] = s;
      const m = ErpFormats.matchSku(row, items.map(erpCatalogItem), aliases);
      out[i] = { m, options: (m.status === 'alias' || m.status === 'exact' ? [m.sku_id] : m.candidates.map((c) => c.sku_id)).map((id) => known[id]).filter(Boolean) };
      onProgress(++done, rows.length);
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  return failure ? { error: failure } : { data: out };
}

// Imported master row + match -> an editable line (same field names as the purchase-bill screen,
// so pbCostPaise / pbLinesTotal work unchanged).
function erpLine(row, res, today, warnings = []) {
  const auto = res.m.status === 'alias' || res.m.status === 'exact';
  const sku = auto ? res.options[0] || null : null;
  const l = {
    row, status: res.m.status, options: res.options, sku, picked: false,
    product_name: row.brand, batch_no: row.batch || '', expiry: row.expiry || '', qty: row.qty, free_qty: row.free_qty || 0,
    rate: row.rate ?? row.ptr ?? '', mrp: row.mrp ?? (sku ? Number(sku.mrp) : ''), gst_percent: row.gst_pct ?? (sku ? Number(sku.gst_rate ?? 5) : ''),
    discount_percent: row.disc_pct || 0, warnings, badExpiry: warnings.includes('expiry_unreadable'),
  };
  l.include = !!sku && !erpLineProblem(l, today);
  return l;
}
// Why a line cannot be stocked as it is (message key), or null.
function erpLineProblem(l, today) {
  if (!l.sku) return 'erpPick';
  if (!Number.isInteger(Number(l.qty)) || Number(l.qty) < 1) return 'erpNoQty';
  if (!(Number(l.mrp) > 0)) return 'erpNoMrp';
  if (l.badExpiry) return 'erpBadExp';
  if (l.expiry && l.expiry < today) return 'erpExpired';
  return null;
}

// ---------------------------------------------------------------- screen
async function renderErpImport() {
  const ctx = hubCtx(); if (!ctx) return;
  if (!canBill(ctx.b)) { state.view = 'purchase'; return render(); }
  const e = state.erp || (state.erp = { step: 'pick', profile: localStorage.getItem('bharose_erp_profile') || 'marg_erp', kind: 'purchase' });
  if (e.step === 'review') return erpRenderReview(ctx, e);
  const P = ErpFormats.PROFILES;
  app.innerHTML = `${hubHead(t('h_erp'), 'purchase')}
    <div class="card">
      <label>${esc(t('erpSoftware'))}</label>
      <div class="chips" id="erpProfiles">${ERP_PROFILES.map((p) => `<button type="button" class="rxchip ${e.profile === p ? 'on' : ''}" data-profile="${p}">${esc(P[p].label)}</button>`).join('')}</div>
      <label>${esc(t('erpKind'))}</label>
      <div class="chips" id="erpKinds">${['purchase', 'stock'].map((k) => `<button type="button" class="rxchip ${e.kind === k ? 'on' : ''}" data-kind="${k}">${esc(t(k === 'purchase' ? 'erpPurchase' : 'erpStock'))}</button>`).join('')}</div>
      <label for="erpFile">${esc(t('erpFile'))}</label>
      <input id="erpFile" type="file" accept=".xlsx,.csv,.txt">
      <div class="err" id="erpErr"></div>
      <button class="btn" type="button" id="erpRead">${esc(t('erpRead'))}</button>
      <button class="btn secondary" type="button" id="erpTpl">${esc(t('erpTemplate'))} · ${esc(P[e.profile].label)}</button>
      ${P[e.profile].verified ? '' : `<p class="muted"><small>${esc(t('erpDraft'))}</small></p>`}
    </div>
    ${navBar('stockhub')}`;
  finish();
  app.querySelectorAll('[data-profile]').forEach((b) => b.addEventListener('click', () => { e.profile = b.dataset.profile; localStorage.setItem('bharose_erp_profile', e.profile); renderErpImport(); }));
  app.querySelectorAll('[data-kind]').forEach((b) => b.addEventListener('click', () => { e.kind = b.dataset.kind; renderErpImport(); }));
  app.querySelector('#erpTpl').addEventListener('click', () => {
    const blob = new Blob(['\ufeff' + ErpFormats.toCsv(ErpFormats.template(e.profile, e.kind))], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `bharose-${e.profile}-${e.kind}-template.csv`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
  app.querySelector('#erpRead').addEventListener('click', () => erpReadFile(ctx, e));
}

async function erpReadFile(ctx, e) {
  const err = app.querySelector('#erpErr'); const btn = app.querySelector('#erpRead');
  const file = app.querySelector('#erpFile').files[0];
  err.textContent = '';
  if (!file) { err.textContent = t('erpFile'); return; }
  let table;
  try { ({ table } = await dsReadFile(file)); } catch (x) { err.textContent = t(x.message) || String(x.message); return; }
  const today = todayIST();
  const res = ErpFormats.importTable(table, { profile: e.profile, kind: e.kind, today });
  if (res.errors.some((x) => x.message === 'no_item_name_column')) { err.textContent = t('erpNoName'); return; }
  if (!res.rows.length) { err.textContent = t('erpEmpty'); return; }
  if (res.rows.length > ERP_MAX_LINES) { err.textContent = t('erpTooMany').replace('{n}', ERP_MAX_LINES); return; }
  btn.disabled = true;
  const [aliases, { data: dists }] = await Promise.all([erpLoadAliases(ctx.b.id), db.from('distributors').select('id,name,gstin').eq('business_id', ctx.b.id).order('name')]);
  const matched = await erpMatchAll(ctx, res.rows, aliases.map, (n, total) => { btn.textContent = `${t('erpMatching')} ${n}/${total}`; });
  if (matched.error) { err.textContent = friendlyError(matched.error); btn.disabled = false; btn.textContent = t('erpRead'); return; }
  const warnByLine = {};
  for (const w of res.warnings) (warnByLine[w.line] = warnByLine[w.line] || []).push(w.message);
  const lines = res.rows.map((row, i) => erpLine(row, matched.data[i], today, warnByLine[row.line] || []));
  const first = res.rows[0];
  const dist = distributorByName(dists, first.supplier);
  Object.assign(e, {
    step: 'review', fileName: file.name, result: res, lines, aliasesInDb: aliases.inDb, aliases: aliases.map, dists: dists || [],
    supplierName: dist ? dist.name : first.supplier || '', invoiceNo: first.invoice_no || '', invoiceDate: first.invoice_date || today, book: e.kind === 'purchase',
  });
  renderErpImport();
}

function erpRenderReview(ctx, e) {
  const today = todayIST();
  const gstShop = ctx.b.gst_billing === true;
  const n = { auto: 0, confirm: 0, new: 0 };
  for (const l of e.lines) n[l.status === 'alias' || l.status === 'exact' ? 'auto' : l.status]++;
  const warnCount = e.lines.reduce((s, l) => s + l.warnings.length, 0);
  const badge = (l) => (l.picked ? '<b class="in">✎</b>' : l.status === 'alias' || l.status === 'exact' ? '<b class="in">✓</b>' : l.status === 'confirm' ? '<b class="warn">?</b>' : '<b class="out">+</b>');
  const lineHtml = (l, i) => {
    const prob = erpLineProblem(l, today);
    const units = l.sku ? (Number(l.qty || 0) + Number(l.free_qty || 0)) * l.sku.pack_size : 0;
    return `<div class="card pbline ${l.include ? '' : 'off'}" data-eline="${i}">
      <div class="line-top"><b>${esc(l.product_name)}</b> ${badge(l)}<label class="check"><input type="checkbox" data-ef="include" ${l.include ? 'checked' : ''} ${prob ? 'disabled' : ''}> ✓</label></div>
      <small class="muted">${esc([l.row.pack, l.batch_no && `${t('batchL')} ${l.batch_no}`, l.expiry && `${t('expL')} ${l.expiry.slice(5, 7)}/${l.expiry.slice(2, 4)}`, l.qty != null && `${t('qtyL')} ${l.qty}${Number(l.free_qty) ? '+' + l.free_qty : ''}`, l.mrp !== '' && `MRP ₹${l.mrp}`, l.rate !== '' && `${t('rateL')} ${l.rate}`].filter(Boolean).join(' · '))}</small>
      ${l.warnings.length ? `<small class="warn">⚠ ${esc(l.warnings.map((w) => t('w_' + w)).join(', '))}</small>` : ''}
      <label>${esc(t('pickMed'))}</label>
      <select data-ef="sku"><option value="">—</option>${l.options.map((s) => `<option value="${esc(s.id)}" ${l.sku && l.sku.id === s.id ? 'selected' : ''}>${esc(s.brand_name)} · ${esc(s.pack_label)}</option>`).join('')}${l.sku && !l.options.some((s) => s.id === l.sku.id) ? `<option value="${esc(l.sku.id)}" selected>${esc(l.sku.brand_name)} · ${esc(l.sku.pack_label)}</option>` : ''}</select>
      <div class="row2"><button type="button" class="btn secondary" data-esearch="${i}">${esc(t('searchOther'))}</button><button type="button" class="btn secondary" data-enewmed="${i}">${esc(t('newMedBtn'))}</button></div>
      <div data-esearchbox="${i}"></div>
      ${prob && prob !== 'erpPick' ? `<small class="out">${esc(t(prob))}</small>` : ''}
      ${l.picked ? `<small class="muted">${esc(t('erpRemember'))}</small>` : ''}
      ${l.sku ? `<small class="muted">${units} ${esc(t('units'))}</small>` : ''}
    </div>`;
  };
  const total = e.kind === 'purchase' ? pbLinesTotal(e.lines.filter((l) => l.include)) : null;
  app.innerHTML = `${hubHead(t('h_erp'), 'purchase')}
    <div class="card">
      <b>${esc(e.fileName)}</b> <small class="muted">${esc(ErpFormats.PROFILES[e.profile].label)} · ${esc(t(e.kind === 'purchase' ? 'erpPurchase' : 'erpStock'))}</small>
      <p id="erpSummary">${e.lines.length} ${esc(t('erpLines'))} · <span class="in">${n.auto} ${esc(t('erpAuto'))}</span> · <span class="warn">${n.confirm} ${esc(t('erpConfirm'))}</span> · <span class="out">${n.new} ${esc(t('erpNew'))}</span>${warnCount ? ` · ⚠ ${warnCount} ${esc(t('erpWarn'))}` : ''}${e.result.duplicates.length ? ` · ${e.result.duplicates.length} ${esc(t('erpDup'))}` : ''}</p>
      ${e.result.unmapped.length ? `<small class="muted" id="erpUnmapped">${esc(t('erpUnmapped'))}: ${esc(e.result.unmapped.join(', '))}</small>` : ''}
      ${e.kind === 'purchase' ? `
        <label for="erpSup">${esc(t('supplier'))}</label><input id="erpSup" list="erpDists" maxlength="120" value="${esc(e.supplierName)}">
        <datalist id="erpDists">${e.dists.map((d) => `<option value="${esc(d.name)}"></option>`).join('')}</datalist>
        <div class="row"><div><label for="erpNo">${esc(t('invoiceNo'))}</label><input id="erpNo" maxlength="40" value="${esc(e.invoiceNo)}"></div>
          <div><label for="erpDate">${esc(t('invoiceDate'))}</label><input id="erpDate" type="date" value="${esc(e.invoiceDate)}"></div></div>
        <small class="muted">${esc(t('linesSum'))} ${total == null ? '—' : total.toFixed(2)}</small>
        <label class="check"><input type="checkbox" id="erpBook" ${e.book ? 'checked' : ''}> ${esc(t('toBook'))}</label>` : ''}
      <button class="btn secondary" type="button" id="erpAgain">${esc(t('erpNewFile'))}</button>
    </div>
    ${e.lines.map(lineHtml).join('')}
    <div class="err" id="erpSaveErr"></div>
    <button class="btn" type="button" id="erpSave">${esc(t('erpSaveAll'))} (${e.lines.filter((l) => l.include).length})</button>
    ${navBar('stockhub')}`;
  finish();
  const pick = (l, sku) => { l.sku = sku; l.picked = true; if (!(Number(l.mrp) > 0)) l.mrp = Number(sku.mrp); if (l.gst_percent === '' || l.gst_percent == null) l.gst_percent = Number(sku.gst_rate ?? 5); l.include = !erpLineProblem(l, today); renderErpImport(); };
  app.querySelectorAll('[data-eline]').forEach((card) => {
    const l = e.lines[Number(card.dataset.eline)];
    card.querySelector('[data-ef=include]').addEventListener('change', (ev) => { l.include = ev.target.checked; renderErpImport(); });
    card.querySelector('[data-ef=sku]').addEventListener('change', (ev) => {
      const s = l.options.find((x) => x.id === ev.target.value) || (l.sku && l.sku.id === ev.target.value ? l.sku : null);
      if (s) pick(l, s); else { l.sku = null; l.include = false; renderErpImport(); }
    });
  });
  app.querySelectorAll('[data-esearch]').forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.dataset.esearch); const box = app.querySelector(`[data-esearchbox="${i}"]`);
    app.querySelectorAll('[data-esearchbox]').forEach((x) => { x.innerHTML = ''; });
    mountSearch(box, { withStock: false, onPick: (sku) => pick(e.lines[i], sku), onAddNew: (q) => erpNewMed(i, q) }).focus();
  }));
  app.querySelectorAll('[data-enewmed]').forEach((b) => b.addEventListener('click', () => erpNewMed(Number(b.dataset.enewmed), e.lines[Number(b.dataset.enewmed)].product_name)));
  for (const [id, f] of [['erpSup', 'supplierName'], ['erpNo', 'invoiceNo'], ['erpDate', 'invoiceDate']]) { const el = app.querySelector('#' + id); if (el) el.addEventListener('input', () => { e[f] = el.value; }); }
  const book = app.querySelector('#erpBook'); if (book) book.addEventListener('change', () => { e.book = book.checked; });
  app.querySelector('#erpAgain').addEventListener('click', () => { state.erp = { step: 'pick', profile: e.profile, kind: e.kind }; renderErpImport(); });
  app.querySelector('#erpSave').addEventListener('click', () => erpSave(ctx, e, gstShop));
}

function erpNewMed(i, name) {
  state.erpNewLine = i;
  const sp = ErpFormats.splitName(name);
  state.newMed = { name: [sp.brand, sp.strength].filter(Boolean).join(' ') || String(name || ''), returnTo: 'erpimport' };
  state.view = 'newmed';
  render();
}
// Called by the new-medicine screen when it returns here with the medicine it created.
function erpNewMedDone(sku) {
  const e = state.erp; const i = state.erpNewLine; state.erpNewLine = null;
  if (!e || e.step !== 'review' || i == null || !e.lines[i]) return;
  const l = e.lines[i];
  l.sku = sku; l.picked = true; l.options = [sku, ...l.options.filter((s) => s.id !== sku.id)];
  if (!(Number(l.mrp) > 0)) l.mrp = Number(sku.mrp);
  if (l.gst_percent === '' || l.gst_percent == null) l.gst_percent = Number(sku.gst_rate ?? 5);
  l.include = !erpLineProblem(l, todayIST());
}

async function erpSave(ctx, e, gstShop) {
  const err = app.querySelector('#erpSaveErr'); const btn = app.querySelector('#erpSave');
  err.textContent = '';
  const today = todayIST();
  const todo = e.lines.filter((l) => l.include && !l.saved);
  for (const l of todo) {
    const prob = erpLineProblem(l, today);
    if (prob) { err.textContent = `${l.product_name}: ${t(prob)}`; return; }
  }
  if (!todo.length) { err.textContent = t('noMed'); return; }
  const Eng = window.BillingEngine;
  const paise = (v) => (v == null || v === '' || !(Number(v) >= 0) ? null : Eng.toPaise(String(Number(v).toFixed(2))));
  btn.disabled = true;
  const savedNow = [];
  for (const l of todo) {
    btn.textContent = `${t('loading')} ${savedNow.length + 1}/${todo.length}`;
    const { error } = await db.rpc('receive_stock', {
      p_business: ctx.b.id, p_sku: l.sku.id, p_batch_no: String(l.batch_no || '').slice(0, 30), p_expiry: l.expiry || null,
      p_mrp_paise: paise(l.mrp), p_cost_paise: pbCostPaise(l, gstShop),
      p_units: (Number(l.qty) + Number(l.free_qty || 0)) * l.sku.pack_size, p_gst_rate: Number(l.gst_percent || 0),
    });
    if (error) { err.textContent = `${l.product_name}: ${friendlyError(error)}`; break; }
    l.saved = true; l.include = false; savedNow.push(l);
  }
  // Remember the pharmacist's picks for this shop.
  await erpSaveAliases(ctx.b.id, savedNow.filter((l) => l.picked).map((l) => [ErpFormats.aliasKey(l.row), l.sku.id]), e.aliasesInDb, e.profile);
  let booked = false;
  if (e.kind === 'purchase' && savedNow.length) {
    let dist = distributorByName(e.dists, e.supplierName);
    const total = pbLinesTotal(savedNow);
    if (!err.textContent && e.book && total && e.supplierName.trim().length >= 2) {
      if (!dist) {
        const ins = await db.from('distributors').insert({ business_id: ctx.b.id, name: e.supplierName.trim() }).select('id,name,gstin').single();
        if (ins.error) err.textContent = friendlyError(ins.error); else { dist = ins.data; e.dists.push(dist); }
      }
      if (dist) {
        const me = await db.from('money_entries').insert({ business_id: ctx.b.id, kind: 'distributor_bill', amount_paise: Math.round(total * 100), distributor_id: dist.id, note: e.invoiceNo.trim().slice(0, 120) || null, entry_date: e.invoiceDate || today });
        if (me.error) err.textContent = friendlyError(me.error); else { booked = true; e.book = false; }
      }
    }
    await recordPurchases(ctx.b.id, savedNow.map((l) => ({
      sku_id: l.sku.id, distributor_id: dist ? dist.id : null, distributor_name: dist ? null : (e.supplierName.trim().length >= 2 ? e.supplierName.trim().slice(0, 120) : null),
      invoice_no: e.invoiceNo.trim().slice(0, 40) || null, invoice_date: e.invoiceDate || null,
      batch_no: String(l.batch_no || '').slice(0, 30), expiry: l.expiry || null,
      packs: Number(l.qty), free_packs: Number(l.free_qty || 0), units: (Number(l.qty) + Number(l.free_qty || 0)) * l.sku.pack_size,
      rate_paise: paise(l.rate), discount_percent: Number(l.discount_percent || 0), gst_rate: Number(l.gst_percent || 0), mrp_paise: paise(l.mrp),
      cost_paise: pbCostPaise(l, gstShop), source: 'bill',
    })));
  }
  if (err.textContent) { const msg = err.textContent; erpRenderReview(ctx, e); app.querySelector('#erpSaveErr').textContent = msg; return; }
  const waiting = await stockArrived(ctx.b.id, savedNow.map((l) => ({ skuId: l.sku.id, packs: Number(l.qty) + Number(l.free_qty || 0) })));
  state.flash = { kind: 'good', text: `✓ ${savedNow.length} ${t('erpSaved')}${booked ? ' · ' + t('toBook') + ' ✓' : ''}${arrivedFlash(waiting)}` };
  state.erp = null;
  state.view = 'purchase';
  render();
}
