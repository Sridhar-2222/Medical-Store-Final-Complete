'use strict';
/* Prescription and purchase-bill photos: save to the private "shop-photos" bucket,
 * view, link to a patient, read prescriptions with the extract-prescription
 * function (Gemini) and put the medicines on a new bill. */

const PHOTO_BUCKET = 'shop-photos';
const PHOTO_MAX_BYTES = 4 * 1024 * 1024;

const PHOTO_TEXT = {
  te: {
    h_rx: 'ప్రిస్క్రిప్షన్ ఫోటోలు', h_pbill: 'కొనుగోలు బిల్లు ఫోటోలు', r_pbill: 'బిల్లు ఫోటో / PDF',
    takePhoto: '📷 ఫోటో తీయండి', pickFile: '📷 ఫోటో / PDF', patient: 'రోగి', choosePatient: 'రోగి పేరు / ఫోన్',
    readRx: '📖 మందులు చదివించండి', reading: 'చదువుతోంది…', readAgain: 'మళ్లీ చదివించండి', toBill: '🧾 బిల్లులో వేయండి',
    st_auto: '✓', st_review: '?', st_manual: '✎', openPdf: 'PDF తెరవండి', delete: 'తీసేయండి', photoSaved: 'ఫోటో సేవ్ అయింది',
    rxChips: 'ప్రిస్క్రిప్షన్', tooBig: 'ఫైల్ 4 MB కంటే పెద్దది', days_s: 'రోజులు', photos: 'ఫోటోలు',
  },
  en: {
    h_rx: 'Prescription photos', h_pbill: 'Purchase bill photos', r_pbill: 'Bill photo / PDF',
    takePhoto: '📷 Take photo', pickFile: '📷 Photo / PDF', patient: 'Patient', choosePatient: 'Patient name / phone',
    readRx: '📖 Read medicines', reading: 'Reading…', readAgain: 'Read again', toBill: '🧾 Put on bill',
    st_auto: '✓', st_review: '?', st_manual: '✎', openPdf: 'Open PDF', delete: 'Delete', photoSaved: 'Photo saved',
    rxChips: 'Prescription', tooBig: 'File is larger than 4 MB', days_s: 'days', photos: 'Photos',
  },
};

// Shrink a camera photo to at most 1600 px on the long side (JPEG). PDFs pass through.
async function compressPhoto(file) {
  if (file.type === 'application/pdf') return { blob: file, mime: 'application/pdf', ext: 'pdf' };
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
  app.innerHTML = `${hubHead(t(rx ? 'h_rx' : 'h_pbill'), ps.back || (rx ? 'business' : 'purchase'))}
    ${canBill(ctx.b) ? `<label class="btn" style="display:block;text-align:center">${esc(t(rx ? 'takePhoto' : 'pickFile'))}
      <input type="file" id="phFile" accept="${rx ? 'image/*' : 'image/*,application/pdf'}" ${rx ? 'capture="environment"' : ''} hidden></label>` : ''}
    <div id="phNew"></div>
    <div id="phList"><p class="muted">${esc(t('loading'))}</p></div>
    ${navBar(rx ? 'business' : 'stockhub')}`;
  finish();
  const [list, cust] = await Promise.all([
    db.from('shop_photos').select('id,kind,path,mime,customer_id,note,ai_read_at,created_at').eq('business_id', ctx.b.id).eq('kind', ps.kind).order('created_at', { ascending: false }).limit(60),
    rx ? db.from('customers').select('id,name,phone,age,conditions,regular_medicines,refill_on').eq('business_id', ctx.b.id).order('name').limit(1000) : Promise.resolve({ data: [] }),
  ]);
  const customers = cust.data || [];
  const byId = Object.fromEntries(customers.map((c) => [c.id, c.name]));
  const fileInput = app.querySelector('#phFile');
  if (fileInput) fileInput.addEventListener('change', () => { if (fileInput.files[0]) openNewPhoto(ctx, ps, fileInput.files[0], customers); });
  const el = document.getElementById('phList'); if (!el) return;
  if (list.error) { el.innerHTML = `<div class="notice error">${esc(friendlyError(list.error))}</div>`; return; }
  const rows = list.data || [];
  const urls = await signedUrls(rows.filter((r) => r.mime !== 'application/pdf').map((r) => r.path));
  el.innerHTML = rows.length ? photoThumbs(rows, urls, byId) : `<p class="muted">${esc(t('nothing'))}</p>`;
  wireThumbs('photos');
}

async function openNewPhoto(ctx, ps, file, customers) {
  const box = app.querySelector('#phNew');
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
    <div id="rxBox">${rx ? rxHtml(p) : ''}</div>
    ${isOwner(ctx) ? `<button class="btn secondary" type="button" id="phDel">${esc(t('delete'))}</button>` : ''}
    ${navBar(rx ? 'business' : 'stockhub')}`;
  finish();
  const pt = app.querySelector('#phPt');
  if (pt) pt.addEventListener('click', () => { state.patientId = p.customer_id; state.view = 'patient'; render(); });
  if (rx) wireRx(ctx, p);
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
  if (!items) return can && p.mime !== 'application/pdf' ? `<button class="btn" type="button" id="rxRead">${esc(t('readRx'))}</button><div class="err" id="rxErr"></div>` : '';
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
