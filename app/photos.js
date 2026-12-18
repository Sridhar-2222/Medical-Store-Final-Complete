'use strict';
/* Prescription and purchase-bill photos: save to the private "shop-photos" bucket,
 * view, link to a patient, read prescriptions with the extract-prescription
 * function (Gemini) and put the medicines on a new bill. */

const PHOTO_BUCKET = 'shop-photos';
const PHOTO_MAX_BYTES = 4 * 1024 * 1024;

const PHOTO_TEXT = {
  te: {
    h_rx: 'ప్రిస్క్రిప్షన్ ఫోటోలు', h_pbill: 'కొనుగోలు బిల్లు ఫోటోలు', r_pbill: 'బిల్లు ఫోటో / PDF', r_aiBill: 'AI తో బిల్లు ఎక్కించండి',
    takePhoto: '📷 ఫోటో తీయండి', pickFile: '📷 ఫోటో / PDF', patient: 'రోగి', choosePatient: 'రోగి పేరు / ఫోన్',
    readRx: '📖 మందులు చదివించండి', reading: 'చదువుతోంది…', readAgain: 'మళ్లీ చదివించండి', toBill: '🧾 బిల్లులో వేయండి',
    st_auto: '✓', st_review: '?', st_manual: '✎', openPdf: 'PDF తెరవండి', delete: 'తీసేయండి', photoSaved: 'ఫోటో సేవ్ అయింది',
    rxChips: 'ప్రిస్క్రిప్షన్', tooBig: 'ఫైల్ 4 MB కంటే పెద్దది', days_s: 'రోజులు', photos: 'ఫోటోలు',
    certs: 'సర్టిఫికెట్లు', c_gst: 'GST సర్టిఫికెట్', c_dl20: 'Drug Licence 20B సర్టిఫికెట్', c_dl21: 'Drug Licence 21B సర్టిఫికెట్',
    upload: 'అప్‌లోడ్', checking: 'AI చెక్ చేస్తోంది…', recheck: 'మళ్లీ చెక్', certFailed: 'అప్‌లోడ్ కాలేదు',
    k_kind: 'పత్రం', k_number: 'నంబర్', k_number_missing: 'నంబర్ ఇవ్వలేదు', k_valid: 'గడువు', k_name: 'పేరు', aiApproved: 'AI ఆమోదించింది ✓',
    camera: '📷 కెమెరా', gallery: '🖼️ గ్యాలరీ', files: '📁 ఫైల్స్', install: '📲 యాప్ ఇన్‌స్టాల్', download: '⬇ డౌన్‌లోడ్', dropHere: '⬇ ఇక్కడ వదలండి', shared: 'షేర్ చేసిన ఫైల్', badFile: 'ఫోటో లేదా PDF మాత్రమే',
    asRx: '📄 ప్రిస్క్రిప్షన్', asPbill: '🧾 కొనుగోలు బిల్లు', discard: '✕ వద్దు',
  },
  en: {
    h_rx: 'Prescription photos', h_pbill: 'Purchase bill photos', r_pbill: 'Bill photo / PDF', r_aiBill: 'Stock in from bill photo (AI)',
    takePhoto: '📷 Take photo', pickFile: '📷 Photo / PDF', patient: 'Patient', choosePatient: 'Patient name / phone',
    readRx: '📖 Read medicines', reading: 'Reading…', readAgain: 'Read again', toBill: '🧾 Put on bill',
    st_auto: '✓', st_review: '?', st_manual: '✎', openPdf: 'Open PDF', delete: 'Delete', photoSaved: 'Photo saved',
    rxChips: 'Prescription', tooBig: 'File is larger than 4 MB', days_s: 'days', photos: 'Photos',
    certs: 'Certificates', c_gst: 'GST certificate', c_dl20: 'Drug licence 20B certificate', c_dl21: 'Drug licence 21B certificate',
    upload: 'Upload', checking: 'AI checking…', recheck: 'Check again', certFailed: 'Upload failed',
    k_kind: 'Document', k_number: 'Number', k_number_missing: 'Number not given', k_valid: 'Validity', k_name: 'Name', aiApproved: 'Approved by AI ✓',
    camera: '📷 Camera', gallery: '🖼️ Gallery', files: '📁 Files', install: '📲 Install app', download: '⬇ Download', dropHere: '⬇ Drop here', shared: 'Shared file', badFile: 'Photo or PDF only',
    asRx: '📄 Prescription', asPbill: '🧾 Purchase bill', discard: '✕ Discard',
  },
};

// Shrink a camera photo to at most 1600 px on the long side (JPEG). PDFs pass through.
function isPdf(file) { return file.type === 'application/pdf' || (!file.type && /\.pdf$/i.test(file.name || '')); }
function fileAllowed(file) { return isPdf(file) || /^image\//.test(file.type) || (!file.type && /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name || '')); }

async function compressPhoto(file) {
  if (isPdf(file)) return { blob: file, mime: 'application/pdf', ext: 'pdf' };
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch { return { blob: file, mime: file.type || 'image/jpeg', ext: 'jpg' }; }
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  for (const q of [0.82, 0.7, 0.55]) {
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', q));
    if (blob && blob.size <= PHOTO_MAX_BYTES) return { blob, mime: 'image/jpeg', ext: 'jpg' };
  }
  return { blob: file, mime: file.type, ext: 'jpg' };
}

async function signedUrls(paths) {
  if (!paths.length) return {};
  const { data } = await db.storage.from(PHOTO_BUCKET).createSignedUrls(paths, 600);
  const out = {};
  for (const r of data || []) if (r.signedUrl) out[r.path] = r.signedUrl;
  return out;
}

function photoThumbs(rows, urls, customersById = {}) {
  return `<div class="thumbs">${rows.map((r) => `<button type="button" class="thumb" data-photo="${esc(r.id)}">
      ${r.mime === 'application/pdf' ? '<span class="pdf">PDF</span>' : `<img alt="" loading="lazy" src="${esc(urls[r.path] || '')}">`}
      <small>${esc(dateIST(r.created_at).slice(0, 5))}${r.customer_id && customersById[r.customer_id] ? ' · ' + esc(customersById[r.customer_id]) : ''}</small>
      ${r.ai_read_at ? '<span class="ok">✓</span>' : ''}
    </button>`).join('')}</div>`;
}
function wireThumbs(back) {
  app.querySelectorAll('[data-photo]').forEach((el) => el.addEventListener('click', () => {
    state.photoId = el.dataset.photo;
    state.photoBack = back;
    state.view = 'photo';
    render();
  }));
}

// ---------------------------------------------------------------------------
// List + add
// ---------------------------------------------------------------------------
async function renderPhotos() {
  const ctx = hubCtx(); if (!ctx) return;
  const ps = state.photos || (state.photos = { kind: 'prescription' });
  const rx = ps.kind === 'prescription';
  const uploadActions = canBill(ctx.b) ? `<div class="row3"><label class="btn">${esc(t('camera'))}
      <input type="file" id="phCam" accept="image/*" capture="environment" hidden></label>
      <label class="btn secondary">${esc(t('gallery'))}
      <input type="file" id="phGal" accept="image/*" ${rx ? '' : 'multiple'} hidden></label>
      <label class="btn secondary">${esc(t('files'))}
      <input type="file" id="phFile" accept="image/*,application/pdf" ${rx ? '' : 'multiple'} hidden></label></div>${installSlot()}` : '';
  app.innerHTML = `${hubHead(t(rx ? 'h_rx' : 'h_pbill'), ps.back || (rx ? 'business' : 'purchase'))}
    ${MATRIX_STAGE ? '' : uploadActions}
    <div id="phNew"></div>
    <div id="phList"><p class="muted">${esc(t('loading'))}</p></div>
    ${MATRIX_STAGE ? matrixActions(uploadActions) : ''}
    ${navBar(rx ? 'business' : 'stockhub')}`;
  finish();
  const loading = Promise.all([
    db.from('shop_photos').select('id,kind,path,mime,customer_id,note,ai_read_at,created_at').eq('business_id', ctx.b.id).eq('kind', ps.kind).order('created_at', { ascending: false }).limit(60),
    rx ? db.from('customers').select('id,name,phone,age,conditions,regular_medicines,refill_on').eq('business_id', ctx.b.id).order('name').limit(1000) : Promise.resolve({ data: [] }),
  ]);
  // Listen at once, so a file picked while the list is still loading is not lost.
  app.querySelectorAll('#phCam,#phGal,#phFile').forEach((inp) => inp.addEventListener('change', async () => {
    // Purchase bills: many picked at once go through the batch reader (up to
    // 50, one after another, with progress, duplicate check and Retry).
    if (!rx && inp.files.length > 1) { const files = Array.from(inp.files); inp.value = ''; return importSharedBills(ctx, files); }
    const f = inp.files[0]; if (!f) return;
    const [, c] = await loading; openNewPhoto(ctx, ps, f, c.data || []);
  }));
  const [list, cust] = await loading;
  const customers = cust.data || [];
  const byId = Object.fromEntries(customers.map((c) => [c.id, c.name]));
  if (state.pendingFile && canBill(ctx.b)) { const f = state.pendingFile; state.pendingFile = null; openNewPhoto(ctx, ps, f, customers); }
  const el = document.getElementById('phList'); if (!el) return;
  if (list.error) { el.innerHTML = `<div class="notice error">${esc(friendlyError(list.error))}</div>`; return; }
  const rows = list.data || [];
  const urls = await signedUrls(rows.filter((r) => r.mime !== 'application/pdf').map((r) => r.path));
  el.innerHTML = rows.length ? photoThumbs(rows, urls, byId) : `<p class="muted">${esc(t('nothing'))}</p>`;
  wireThumbs('photos');
}

async function openNewPhoto(ctx, ps, file, customers) {
  const box = app.querySelector('#phNew');
  if (!fileAllowed(file)) { box.innerHTML = `<div class="notice error">${esc(t('badFile'))}</div>`; return; }
  box.innerHTML = `<p class="muted">${esc(t('loading'))}</p>`;
  const c = await compressPhoto(file);
  if (c.blob.size > PHOTO_MAX_BYTES) { box.innerHTML = `<div class="notice error">${esc(t('tooBig'))}</div>`; return; }
  const preview = c.mime === 'application/pdf' ? '<div class="thumb"><span class="pdf">PDF</span></div>' : `<img class="preview" alt="" src="${esc(URL.createObjectURL(c.blob))}">`;
  const rx = ps.kind === 'prescription';
  const preset = ps.customerId ? customers.find((x) => x.id === ps.customerId) : null;
  box.innerHTML = `<div class="card">${preview}
    ${rx ? `<label for="phPatient">${esc(t('patient'))} <span class="opt">${esc(t('optional'))}</span></label>
      <input id="phPatient" list="phPatients" placeholder="${esc(t('choosePatient'))}" value="${esc(preset ? `${preset.name}${preset.phone ? ' · ' + preset.phone : ''}` : '')}">
      <datalist id="phPatients">${customers.map((x) => `<option value="${esc(`${x.name}${x.phone ? ' · ' + x.phone : ''}`)}"></option>`).join('')}</datalist>` : ''}
    <label for="phNote">${esc(t('note'))} <span class="opt">${esc(t('optional'))}</span></label><input id="phNote" maxlength="120">
    <div class="err" id="phErr"></div>
    <button class="btn" type="button" id="phSave">${esc(t('save'))}</button></div>`;
  box.querySelector('#phSave').addEventListener('click', async () => {
    const err = box.querySelector('#phErr');
    const btn = box.querySelector('#phSave');
    let customerId = null;
    const pv = rx ? box.querySelector('#phPatient').value.trim() : '';
    if (pv) {
      const hit = customers.find((x) => `${x.name}${x.phone ? ' · ' + x.phone : ''}` === pv) || customers.find((x) => x.name.toLowerCase() === pv.toLowerCase());
      if (!hit) { err.textContent = t('choosePatient'); return; }
      customerId = hit.id;
    }
    btn.disabled = true;
    const month = todayIST().slice(0, 7);
    const path = `${ctx.b.id}/${ps.kind}/${month}/${crypto.randomUUID()}.${c.ext}`;
    const up = await db.storage.from(PHOTO_BUCKET).upload(path, c.blob, { contentType: c.mime, upsert: false });
    if (up.error) { err.textContent = friendlyError(up.error); btn.disabled = false; return; }
    const { data: row, error } = await db.from('shop_photos').insert({ business_id: ctx.b.id, kind: ps.kind, customer_id: customerId, path, mime: c.mime, size_bytes: c.blob.size, note: box.querySelector('#phNote').value.trim() || null }).select('id').single();
    if (error) { await db.storage.from(PHOTO_BUCKET).remove([path]); err.textContent = friendlyError(error); btn.disabled = false; return; }
    state.flash = { kind: 'good', text: `✓ ${t('photoSaved')}` };
    state.photoId = row.id;
    state.photoBack = 'photos';
    state.view = 'photo';
    render();
  });
}

// ---------------------------------------------------------------------------
// One photo
// ---------------------------------------------------------------------------
async function renderPhoto() {
  const ctx = hubCtx(); if (!ctx) return;
  const { data: p } = await db.from('shop_photos').select('*').eq('id', state.photoId).maybeSingle();
  if (!p) { state.view = state.photoBack || 'photos'; return render(); }
  const rx = p.kind === 'prescription';
  const [urls, cust] = await Promise.all([
    signedUrls([p.path]),
    p.customer_id ? db.from('customers').select('id,name,phone,age,conditions,regular_medicines,refill_on').eq('id', p.customer_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const url = urls[p.path] || '';
  app.innerHTML = `${hubHead(t(rx ? 'h_rx' : 'h_pbill'), state.photoBack || 'photos')}
    ${p.mime === 'application/pdf' ? `<a class="btn secondary" style="display:block;text-align:center;text-decoration:none" target="_blank" rel="noopener" href="${esc(url)}">${esc(t('openPdf'))}</a>`
      : `<a href="${esc(url)}" target="_blank" rel="noopener"><img class="preview" alt="" src="${esc(url)}"></a>`}
    <div class="li"><span>${esc(dateIST(p.created_at))}</span>${cust.data ? `<button type="button" class="linkbtn" id="phPt">${esc(cust.data.name)}</button>` : ''}</div>
    ${p.note ? `<div class="li"><span>${esc(p.note)}</span></div>` : ''}
    <button class="btn secondary" type="button" id="phDown">${esc(t('download'))}</button>
    <div id="rxBox">${rx ? rxHtml(p) : pbActionsHtml(p, ctx)}</div>
    ${isOwner(ctx) ? `<button class="btn secondary" type="button" id="phDel">${esc(t('delete'))}</button>` : ''}
    ${navBar(rx ? 'business' : 'stockhub')}`;
  finish();
  const pt = app.querySelector('#phPt');
  if (pt) pt.addEventListener('click', () => { state.patientId = p.customer_id; state.view = 'patient'; render(); });
  if (rx) wireRx(ctx, p); else wirePbActions(p);
  app.querySelector('#phDown').addEventListener('click', () => downloadShopFile(p));
  const del = app.querySelector('#phDel');
  if (del) del.addEventListener('click', async () => {
    if (!confirm(t('delete') + '?')) return;
    const rm = await db.storage.from(PHOTO_BUCKET).remove([p.path]);
    if (rm.error) { state.flash = { kind: 'error', text: friendlyError(rm.error) }; return renderPhoto(); }
    await db.from('shop_photos').delete().eq('id', p.id);
    state.view = state.photoBack || 'photos';
    render();
  });
}

function rxHtml(p) {
  const ctx = bizCtx();
  const items = Array.isArray(p.ai_items) ? p.ai_items : null;
  const can = canBill(ctx.b);
  if (!items) return can ? `<button class="btn" type="button" id="rxRead">${esc(t('readRx'))}</button><div class="err" id="rxErr"></div>` : '';
  const st = (s) => (s === 'auto_matched' ? 'in' : s === 'needs_review' ? 'warn' : 'out');
  return `${items.map((i) => {
    const top = i.candidates && i.candidates[0];
    const name = i.selected_sku_id && top ? top.brand_name : (top ? top.brand_name : i.raw_drug_name);
    const dose = [i.frequency, i.duration_days ? `${i.duration_days} ${t('days_s')}` : '', i.calculated_units || i.prescribed_quantity || ''].filter(Boolean).join(' · ');
    return `<div class="li"><div>${esc(name)}${name !== i.raw_drug_name ? `<small>${esc(i.raw_drug_name)}${i.strength ? ' ' + esc(i.strength) : ''}</small>` : ''}<small>${esc(dose)}</small></div><b class="${st(i.status)}">${esc(t({ auto_matched: 'st_auto', needs_review: 'st_review', manual_required: 'st_manual' }[i.status] || 'st_manual'))}</b></div>`;
  }).join('') || `<p class="muted">${esc(t('nothing'))}</p>`}
    ${can && items.length && ctx.b.app_mode !== 'stock' ? `<button class="btn" type="button" id="rxBill">${esc(t('toBill'))}</button>` : ''}
    ${can ? `<button class="btn secondary" type="button" id="rxRead">${esc(t('readAgain'))}</button><div class="err" id="rxErr"></div>` : ''}`;
}

function wireRx(ctx, p) {
  const read = app.querySelector('#rxRead');
  if (read) read.addEventListener('click', async () => {
    read.disabled = true;
    read.textContent = t('reading');
    const { data, error } = await db.functions.invoke('extract-prescription', { body: { photo_id: p.id } });
    if (error) {
      let msg = error.message;
      try { const j = await error.context.json(); if (j && j.error) msg = j.error; } catch { /* keep message */ }
      app.querySelector('#rxErr').textContent = msg;
      read.disabled = false;
      read.textContent = t('readRx');
      return;
    }
    if (data && data.warnings && data.warnings.length) state.flash = { kind: 'warn', text: data.warnings.join(' ') };
    renderPhoto();
  });
  const toBill = app.querySelector('#rxBill');
  if (toBill) toBill.addEventListener('click', () => {
    state.bill = newBillState();
    state.bill.rx = (p.ai_items || []).map((i) => ({
      text: i.raw_drug_name,
      qty: i.calculated_units || i.prescribed_quantity || null,
      options: (i.selected_sku_id ? (i.candidates || []).filter((c) => c.sku_id === i.selected_sku_id) : (i.candidates || [])).map((c) => ({ id: c.sku_id, name: c.brand_name })),
      done: false,
    }));
    state.view = 'bill';
    render();
  });
}

// Chips on the bill page for medicines read from a prescription.
function rxChipsHtml(st) {
  if (!st.rx || !st.rx.length) return '';
  return `<div class="card"><h3>📖 ${esc(t('rxChips'))}</h3><div class="chips">${st.rx.map((r, n) => (r.options.length
    ? r.options.map((o) => `<button type="button" class="rxchip ${r.done ? 'done' : ''}" data-rx="${n}" data-sku="${esc(o.id)}">${esc(o.name)}${r.qty ? ' · ' + r.qty : ''}</button>`).join('')
    : `<button type="button" class="rxchip ${r.done ? 'done' : ''}" data-rx="${n}" data-text="${esc(r.text)}">✎ ${esc(r.text)}</button>`)).join('')}</div></div>`;
}
function wireRxChips(st, search) {
  app.querySelectorAll('[data-rx]').forEach((el) => el.addEventListener('click', async () => {
    const r = st.rx[Number(el.dataset.rx)];
    r.done = true;
    app.querySelectorAll(`[data-rx="${el.dataset.rx}"]`).forEach((x) => x.classList.add('done'));
    if (el.dataset.sku) {
      const { data: sku } = await db.from('medicine_master').select('id,brand_name,salt_composition,dosage_form,pack_size,pack_label,mrp,schedule,category,gst_rate,hsn,verified').eq('id', el.dataset.sku).maybeSingle();
      if (sku) openPicker(sku, search);
    } else {
      const input = app.querySelector('#skuSearch');
      input.value = el.dataset.text;
      input.dispatchEvent(new Event('input'));
      input.focus();
    }
  }));
}

// Patient page: that patient's prescription photos.
async function patientPhotosHtml(ctx, customerId) {
  const { data } = await db.from('shop_photos').select('id,kind,path,mime,customer_id,ai_read_at,created_at').eq('business_id', ctx.b.id).eq('customer_id', customerId).order('created_at', { ascending: false }).limit(12);
  const rows = data || [];
  const urls = await signedUrls(rows.filter((r) => r.mime !== 'application/pdf').map((r) => r.path));
  return `<div class="line-top" style="margin-top:12px"><h3 style="margin:0">${esc(t('photos'))}</h3>${canBill(ctx.b) ? `<button type="button" class="linkbtn" id="ptPhoto">${esc(t('takePhoto'))}</button>` : ''}</div>${photoThumbs(rows, urls)}`;
}

// ---------------------------------------------------------------------------
// Certificates (GST, drug licence 20B / 21B): upload, AI check, approval
// ---------------------------------------------------------------------------
const CERT_TYPES = ['gst', 'dl20', 'dl21'];

async function uploadShopFile(bizId, kind, file, extra = {}) {
  if (!fileAllowed(file)) return { error: { message: t('badFile') } };
  const c = await compressPhoto(file);
  if (c.blob.size > PHOTO_MAX_BYTES) return { error: { message: t('tooBig') } };
  const path = `${bizId}/${kind}/${todayIST().slice(0, 7)}/${crypto.randomUUID()}.${c.ext}`;
  const up = await db.storage.from(PHOTO_BUCKET).upload(path, c.blob, { contentType: c.mime, upsert: false });
  if (up.error) return { error: up.error };
  const { data, error } = await db.from('shop_photos').insert({ business_id: bizId, kind, path, mime: c.mime, size_bytes: c.blob.size, ...extra }).select('id').single();
  if (error) { await db.storage.from(PHOTO_BUCKET).remove([path]); return { error }; }
  return { id: data.id };
}

async function verifyCertificate(photoId) {
  const { data, error } = await db.functions.invoke('verify-certificate', { body: { photo_id: photoId } });
  if (error) {
    let msg = error.message;
    try { const j = await error.context.json(); if (j && j.error) msg = j.error; } catch { /* keep */ }
    return { error: msg };
  }
  return data;
}

function certInputsHtml() {
  return CERT_TYPES.map((d) => `<label for="cert_${d}">${esc(t('c_' + d))} <span class="opt">${esc(t('optional'))}</span></label>
    <input type="file" id="cert_${d}" data-cert="${d}" accept="image/*,application/pdf">`).join('');
}

// Upload every chosen certificate file, then let the AI check each one.
async function uploadAndVerifyCerts(bizId, onStep) {
  const failed = [];
  let status = null;
  for (const el of app.querySelectorAll('[data-cert]')) {
    const f = el.files && el.files[0];
    if (!f) continue;
    if (onStep) onStep(t('c_' + el.dataset.cert));
    const up = await uploadShopFile(bizId, 'certificate', f, { doc_type: el.dataset.cert });
    if (up.error) { failed.push(`${t('c_' + el.dataset.cert)}: ${friendlyError(up.error)}`); continue; }
    const v = await verifyCertificate(up.id);
    if (v.error) failed.push(`${t('c_' + el.dataset.cert)}: ${v.error}`);
    else if (v.status) status = v.status;
  }
  return { failed, status };
}

function certCheckHtml(c) {
  if (!c) return '';
  if (c.ok) return '<b class="in">✓</b>';
  const k = c.checks || {};
  const bad = [!k.kind && 'kind', k.number_missing ? 'number_missing' : !k.number && 'number', !k.valid && 'valid', !k.name && 'name'].filter(Boolean);
  return `<b class="out">✗</b> <small class="out">${bad.map((x) => esc(t('k_' + x))).join(' · ')}</small>`;
}

// Latest certificate of each type, with its AI result.
async function certRows(bizIds) {
  if (!bizIds.length) return {};
  const { data } = await db.from('shop_photos').select('id,business_id,doc_type,path,mime,ai_check,created_at').eq('kind', 'certificate').in('business_id', bizIds).order('created_at', { ascending: false });
  const rows = data || [];
  const urls = await signedUrls(rows.map((r) => r.path));
  const out = {};
  for (const r of rows) {
    const m = out[r.business_id] || (out[r.business_id] = {});
    if (!m[r.doc_type]) m[r.doc_type] = { ...r, url: urls[r.path] || '' };
  }
  return out;
}

function certListHtml(map, withRecheck) {
  return CERT_TYPES.map((d) => {
    const r = map && map[d];
    return `<div class="li"><div>${r ? `<a target="_blank" rel="noopener" href="${esc(r.url)}">${esc(t('c_' + d))}</a>` : `<span class="muted">${esc(t('c_' + d))}</span>`}</div>
      <div class="row" style="flex:0 0 auto;align-items:center">${r ? certCheckHtml(r.ai_check) : '—'}${r && withRecheck && !(r.ai_check && r.ai_check.ok) ? ` <button type="button" class="linkbtn" data-recheck="${esc(r.id)}">${esc(t('recheck'))}</button>` : ''}</div></div>`;
  }).join('');
}

// ---------------------------------------------------------------------------
// Files shared into the app (WhatsApp → Share → Bharose). The service worker
// keeps them in the "bharose-share" cache; the app picks them up once.
// ---------------------------------------------------------------------------
const SHARE_CACHE = 'bharose-share';

async function takeSharedFiles() {
  if (!('caches' in window)) return [];
  const cache = await caches.open(SHARE_CACHE);
  const files = [];
  for (const req of await cache.keys()) {
    const res = await cache.match(req);
    if (res) {
      const blob = await res.blob();
      const name = decodeURIComponent(res.headers.get('x-name') || 'file');
      files.push(new File([blob], name, { type: blob.type || res.headers.get('content-type') || '' }));
    }
    await cache.delete(req);
  }
  return files;
}

async function renderInbox() {
  const ctx = hubCtx(); if (!ctx) return;
  // PDFs from distributors: saved and read as purchase bills without asking.
  if (canBill(ctx.b) && !(state.pbBatch && state.pbBatch.running)) {
    const pdfs = state.inbox.filter((f) => isPdf(f) && fileAllowed(f) && !f.bhAsk);
    if (pdfs.length) { state.inbox = state.inbox.filter((f) => !pdfs.includes(f)); return importSharedBills(ctx, pdfs); }
  }
  const file = state.inbox[0];
  const owner = isOwner(ctx);
  const ok = fileAllowed(file);
  const preview = isPdf(file) ? '<div class="thumb"><span class="pdf">PDF</span></div>' : ok ? `<img class="preview" alt="" src="${esc(URL.createObjectURL(file))}">` : '';
  app.innerHTML = `${hubHead(`${t('shared')}${state.inbox.length > 1 ? ` (${state.inbox.length})` : ''}`, null)}
    ${preview}<small class="muted">${esc(file.name)}</small>
    ${!ok ? `<div class="notice error">${esc(t('badFile'))}</div>` : canBill(ctx.b) || owner ? `<div class="err" id="inErr"></div>
      ${canBill(ctx.b) ? `<button class="btn" type="button" data-as="prescription">${esc(t('asRx'))}</button>
      <button class="btn" type="button" data-as="purchase_bill">${esc(t('asPbill'))}</button>` : ''}
      ${owner ? CERT_TYPES.map((d) => `<button class="btn secondary" type="button" data-cert-as="${d}">${esc(t('c_' + d))}</button>`).join('') : ''}` : ''}
    <button class="btn secondary" type="button" id="inDrop">${esc(t('discard'))}</button>`;
  finish();
  const next = () => { state.inbox.shift(); };
  app.querySelector('#inDrop').addEventListener('click', () => { next(); state.view = 'business'; render(); });
  app.querySelectorAll('[data-as]').forEach((b) => b.addEventListener('click', () => {
    next();
    state.pendingFile = file;
    state.photos = { kind: b.dataset.as };
    state.view = 'photos';
    render();
  }));
  app.querySelectorAll('[data-cert-as]').forEach((b) => b.addEventListener('click', async () => {
    app.querySelectorAll('button').forEach((x) => { x.disabled = true; });
    b.textContent = t('checking');
    const up = await uploadShopFile(ctx.b.id, 'certificate', file, { doc_type: b.dataset.certAs });
    const v = up.error ? null : await verifyCertificate(up.id);
    if (up.error || v.error) {
      app.querySelectorAll('button').forEach((x) => { x.disabled = false; });
      b.textContent = t('c_' + b.dataset.certAs);
      app.querySelector('#inErr').textContent = up.error ? friendlyError(up.error) : v.error;
      return;
    }
    next();
    await loadMemberships();
    if (v.status === 'approved') state.flash = { kind: 'good', text: t('aiApproved') };
    state.view = 'ids';
    render();
  }));
}

// "Install app" button: once installed, Bharose shows in WhatsApp's Share list.
let installPrompt = null;
function installSlot() { return '<div id="installSlot"></div>'; }
function fillInstallSlot() {
  const el = document.getElementById('installSlot');
  if (!el) return;
  if (!installPrompt) { el.innerHTML = ''; return; }
  el.innerHTML = `<button class="btn secondary" type="button" id="installBtn">${esc(t('install'))}</button>`;
  el.querySelector('#installBtn').addEventListener('click', async () => {
    const p = installPrompt; installPrompt = null;
    p.prompt();
    try { await p.userChoice; } catch { /* ignore */ }
    fillInstallSlot();
  });
}
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; fillInstallSlot(); });
window.addEventListener('appinstalled', () => { installPrompt = null; fillInstallSlot(); });
new MutationObserver(() => { const el = document.getElementById('installSlot'); if (el && !el.firstChild && installPrompt) fillInstallSlot(); }).observe(document.getElementById('app'), { childList: true });

// Save a stored photo / PDF to this computer or phone.
async function downloadShopFile(p) {
  const { data, error } = await db.storage.from(PHOTO_BUCKET).download(p.path);
  if (error || !data) { state.flash = { kind: 'error', text: friendlyError(error || { message: 'download' }) }; return render(); }
  const ext = p.path.split('.').pop();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data);
  a.download = `${p.kind}-${(p.created_at || '').slice(0, 10)}-${p.id.slice(0, 8)}.${ext}`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

// Desktop: drag a file onto the app, or paste it (Ctrl+V); it goes to the same chooser as WhatsApp share.
function acceptDropped(files) {
  const list = Array.from(files || []).slice(0, 50);
  if (!list.length || !state.session || !state.selected) return false;
  state.inbox = state.inbox.concat(list);
  state.view = 'business';
  render();
  return true;
}
function dropTargetOk(e) { return !(e.target && e.target.closest && e.target.closest('input[type=file]')) && state.session && state.selected; }
let dropShade = null;
function showDrop(on) {
  if (on && !dropShade) { dropShade = document.createElement('div'); dropShade.className = 'dropshade'; dropShade.textContent = t('dropHere'); document.body.appendChild(dropShade); }
  if (!on && dropShade) { dropShade.remove(); dropShade = null; }
}
window.addEventListener('dragover', (e) => {
  if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files') || !dropTargetOk(e)) return;
  e.preventDefault(); showDrop(true);
});
window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) showDrop(false); });
window.addEventListener('drop', (e) => {
  showDrop(false);
  if (!e.dataTransfer || !e.dataTransfer.files.length || !dropTargetOk(e)) return;
  e.preventDefault();
  acceptDropped(e.dataTransfer.files);
});
window.addEventListener('paste', (e) => {
  if (e.target && e.target.closest && e.target.closest('input,textarea')) return;
  const files = e.clipboardData && e.clipboardData.files;
  if (files && files.length && acceptDropped(files)) e.preventDefault();
});
