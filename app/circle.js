'use strict';
/* Customer Circle.
 * Customer side: join a shop, send prescription (+ delivery location), stock search,
 * my orders, hospitals & emergency, my files, shop videos, shop map, profile.
 * Shop side: customer orders, circle settings (location, link), videos, hospitals list. */

const CIRCLE_BUCKET = 'circle-files';
const VIDEO_BUCKET = 'shop-videos';
const VIDEO_MAX_BYTES = 50 * 1024 * 1024;
const FOLDERS = ['prescription', 'hospital', 'personal', 'professional'];
const PLACE_KINDS = ['hospital', 'ambulance', 'blood_bank', 'doctor', 'pharmacy_24h', 'lab', 'other'];
const ORDER_STEPS = ['accepted', 'ready', 'out', 'delivered'];
const NATIONAL = [['108', 'n108'], ['112', 'n112'], ['102', 'n102'], ['100', 'n100'], ['101', 'n101']];

const CIRCLE_TEXT = {
  te: {
    iAmShop: '🏪 షాప్ / వ్యాపారం', iAmCustomer: '👤 కస్టమర్', h_circle: 'కస్టమర్ సర్కిల్', findShop: 'షాప్ ఫోన్ నంబర్', find: 'వెతకండి',
    join: 'చేరండి', yourName: 'మీ పేరు', yourPhone: 'మీ ఫోన్', acc_personal: 'వ్యక్తిగతం', acc_professional: 'ప్రొఫెషనల్', profession: 'వృత్తి',
    c_send: 'ప్రిస్క్రిప్షన్ పంపండి', c_search: 'మందు ఉందా?', c_orders: 'నా ఆర్డర్లు', c_er: 'హాస్పిటల్స్ / ఎమర్జెన్సీ', c_files: 'నా ఫైల్స్',
    c_videos: 'వీడియోలు', c_map: 'షాప్ మ్యాప్', c_profile: 'ప్రొఫైల్', c_more: '+ ఇంకో షాప్', send: 'పంపండి', delivery: 'ఇంటికి డెలివరీ',
    myLocation: '📍 నా లొకేషన్', locOk: '📍 ✓', locFail: 'లొకేషన్ రాలేదు', addressL: 'అడ్రస్', fromFiles: 'నా ఫైల్స్ నుంచి',
    o_new: 'కొత్తది', o_accepted: 'తీసుకున్నారు', o_ready: 'రెడీ', o_out: 'దారిలో', o_delivered: 'అందింది', o_cancelled: 'రద్దు',
    cancel: 'రద్దు', available: '✓ ఉంది', notAvailable: '✗ లేదు', request: 'తెప్పించండి', requested: '✓ చెప్పాం',
    f_prescription: 'ప్రిస్క్రిప్షన్లు', f_hospital: 'హాస్పిటల్ ఫైల్స్', f_personal: 'వ్యక్తిగతం', f_professional: 'ప్రొఫెషనల్', title: 'పేరు',
    n108: 'అంబులెన్స్', n112: 'ఎమర్జెన్సీ', n102: 'తల్లి-బిడ్డ అంబులెన్స్', n100: 'పోలీస్', n101: 'ఫైర్',
    k_hospital: 'హాస్పిటల్', k_ambulance: 'అంబులెన్స్', k_blood_bank: 'బ్లడ్ బ్యాంక్', k_doctor: 'డాక్టర్', k_pharmacy_24h: '24h మెడికల్', k_lab: 'ల్యాబ్', k_other: 'ఇతర',
    open24: '24 గంటలు', suggest: '+ సూచించండి', addPlace: '+ కలపండి', pending: 'ఆమోదం కోసం', approve: 'ఆమోదించు', nearest: '📍 దగ్గరలో',
    call: '📞', directions: '🧭 దారి', km: 'కి.మీ', ytLink: 'YouTube లింక్', videoFile: '🎬 వీడియో ఫైల్', addVideo: '+ వీడియో', badYt: 'YouTube లింక్ తప్పు',
    videoBig: 'వీడియో 50 MB కంటే పెద్దది', s_orders: 'కస్టమర్ ఆర్డర్లు', s_circle: 'కస్టమర్ సర్కిల్', shopLocation: 'షాప్ లొకేషన్', setHere: '📍 ఇక్కడే షాప్',
    joinLink: 'చేరే లింక్', copy: 'కాపీ', copied: '✓', circleOpen: 'కొత్త కస్టమర్లు చేరవచ్చు', members: 'సభ్యులు', leave: 'సర్కిల్ వదలండి',
    customerApp: '👤 కస్టమర్ యాప్', customerAppRow: 'కస్టమర్ యాప్', shopApp: '🏪 షాప్ యాప్', notOpen: 'ఈ షాప్ ఇప్పుడు కస్టమర్లను తీసుకోవడం లేదు', noLocation: 'లొకేషన్ పెట్టలేదు',
    videoCall: '📹 WhatsApp', joinMsg: 'మా షాప్ కస్టమర్ సర్కిల్‌లో చేరండి', status: 'స్థితి',
    ct_joined: 'చేరారు', ct_listed: 'ఇంకా చేరలేదు', ct_declined: 'వద్దన్నారు', fromContacts: '📇 కాంటాక్ట్స్', addNumber: '+ నంబర్', invite: 'ఆహ్వానం', invited: '✓ పంపాం',
    inviteMsg: 'మందుల ఆర్డర్, స్టాక్ ఉందా, రీఫిల్ గుర్తు, హాస్పిటల్ నంబర్లు, మీ ఫైల్స్: ఈ లింక్ తెరిచి మీ నంబర్‌తో లాగిన్ అవ్వండి', added: 'కొత్తవి', welcomeIn: 'సర్కిల్‌లో ఉన్నారు', stay: '✓ ఉండు', noThanks: '✗ వద్దు',
    agree: 'నేను ఒప్పుకుంటున్నాను: ఈ షాప్ నా పేరు, నంబర్ ఉంచుకొని, నా మందుల గురించి నాకు మెసేజ్ పంపవచ్చు.', agreeNeeded: 'ముందు ఒప్పుకోండి', delFilesToo: 'మీ ఫైల్స్ కూడా తీసేయాలా?',
  },
  en: {
    iAmShop: '🏪 Shop / business', iAmCustomer: '👤 Customer', h_circle: 'Customer circle', findShop: 'Shop phone number', find: 'Find',
    join: 'Join', yourName: 'Your name', yourPhone: 'Your phone', acc_personal: 'Personal', acc_professional: 'Professional', profession: 'Profession',
    c_send: 'Send prescription', c_search: 'Is it in stock?', c_orders: 'My orders', c_er: 'Hospitals / emergency', c_files: 'My files',
    c_videos: 'Videos', c_map: 'Shop map', c_profile: 'Profile', c_more: '+ Another shop', send: 'Send', delivery: 'Home delivery',
    myLocation: '📍 My location', locOk: '📍 ✓', locFail: 'Location not available', addressL: 'Address', fromFiles: 'From my files',
    o_new: 'New', o_accepted: 'Accepted', o_ready: 'Ready', o_out: 'On the way', o_delivered: 'Delivered', o_cancelled: 'Cancelled',
    cancel: 'Cancel', available: '✓ In stock', notAvailable: '✗ Not in stock', request: 'Please get it', requested: '✓ Requested',
    f_prescription: 'Prescriptions', f_hospital: 'Hospital files', f_personal: 'Personal', f_professional: 'Professional', title: 'Title',
    n108: 'Ambulance', n112: 'Emergency', n102: 'Mother & child ambulance', n100: 'Police', n101: 'Fire',
    k_hospital: 'Hospital', k_ambulance: 'Ambulance', k_blood_bank: 'Blood bank', k_doctor: 'Doctor', k_pharmacy_24h: '24h pharmacy', k_lab: 'Lab', k_other: 'Other',
    open24: '24 hours', suggest: '+ Suggest', addPlace: '+ Add', pending: 'Waiting for approval', approve: 'Approve', nearest: '📍 Nearest',
    call: '📞', directions: '🧭 Directions', km: 'km', ytLink: 'YouTube link', videoFile: '🎬 Video file', addVideo: '+ Video', badYt: 'Not a YouTube link',
    videoBig: 'Video is larger than 50 MB', s_orders: 'Customer orders', s_circle: 'Customer circle', shopLocation: 'Shop location', setHere: '📍 Shop is here',
    joinLink: 'Join link', copy: 'Copy', copied: '✓', circleOpen: 'New customers can join', members: 'Members', leave: 'Leave circle',
    customerApp: '👤 Customer app', customerAppRow: 'Customer app', shopApp: '🏪 Shop app', notOpen: 'This shop is not taking customers now', noLocation: 'Location not set',
    videoCall: '📹 WhatsApp', joinMsg: 'Join our shop customer circle', status: 'Status',
    ct_joined: 'Joined', ct_listed: 'Not joined', ct_declined: 'Said no', fromContacts: '📇 Contacts', addNumber: '+ Number', invite: 'Invite', invited: '✓ Sent',
    inviteMsg: 'Medicine orders, stock check, refill reminders, hospital numbers, your files: open this link and log in with your number', added: 'new', welcomeIn: 'You are in the circle', stay: '✓ Stay', noThanks: '✗ No thanks',
    agree: 'I agree: this shop can keep my name and number, and send me messages about my medicines.', agreeNeeded: 'Please tick "I agree" first', delFilesToo: 'Delete your files too?',
  },
};

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------
function cCtx() { return (state.circles || []).find((c) => c.id === state.circleShop) || (state.circles || [])[0] || null; }
function chead(title, back) { return `${flashHtml()}<div class="phead">${back ? `<button type="button" class="pback" data-cback="${back}" aria-label="${esc(t('back'))}">←</button>` : ''}<h2>${esc(title)}</h2></div>`; }
function cgo(view) { state.view = view; render(); }
function wireC() {
  app.querySelectorAll('[data-cback]').forEach((el) => el.addEventListener('click', () => cgo(el.dataset.cback)));
  app.querySelectorAll('[data-cgo]').forEach((el) => el.addEventListener('click', () => cgo(el.dataset.cgo)));
  wireBack();
}
function mapsDir(lat, lng) { return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`; }
function mapsAt(lat, lng) { return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`; }
function osmEmbed(lat, lng) {
  const d = 0.006;
  return `https://www.openstreetmap.org/export/embed.html?bbox=${lng - d},${lat - d},${lng + d},${lat + d}&layer=mapnik&marker=${lat},${lng}`;
}
function distKm(a, b) {
  if (!a || !b || a.lat == null || b.lat == null) return null;
  const R = 6371; const r = (x) => (x * Math.PI) / 180;
  const dLat = r(b.lat - a.lat); const dLng = r(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function getLocation() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition((p) => resolve({ lat: Math.round(p.coords.latitude * 1e6) / 1e6, lng: Math.round(p.coords.longitude * 1e6) / 1e6 }), () => resolve(null), { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  });
}
async function signedFrom(bucket, paths) {
  if (!paths.length) return {};
  const { data } = await db.storage.from(bucket).createSignedUrls(paths, 600);
  const out = {};
  for (const r of data || []) if (r.signedUrl) out[r.path] = r.signedUrl;
  return out;
}
function fileButtons(prefix) {
  return `<div class="row3"><label class="btn">${esc(t('camera'))}<input type="file" id="${prefix}Cam" accept="image/*" capture="environment" hidden></label>
    <label class="btn secondary">${esc(t('gallery'))}<input type="file" id="${prefix}Gal" accept="image/*" hidden></label>
    <label class="btn secondary">${esc(t('files'))}<input type="file" id="${prefix}File" accept="image/*,application/pdf" hidden></label></div>`;
}
function onFilePicked(prefix, fn) {
  for (const s of ['Cam', 'Gal', 'File']) {
    const el = app.querySelector(`#${prefix}${s}`);
    if (el) el.addEventListener('change', () => { if (el.files[0]) fn(el.files[0]); });
  }
}
// Upload a customer file to <uid>/<folder>/<uuid>.<ext> and record it.
async function saveCustomerFile(file, folder, title) {
  if (!fileAllowed(file)) return { error: { message: t('badFile') } };
  const c = await compressPhoto(file);
  if (c.blob.size > PHOTO_MAX_BYTES) return { error: { message: t('tooBig') } };
  const path = `${state.session.user.id}/${folder}/${crypto.randomUUID()}.${c.ext}`;
  const up = await db.storage.from(CIRCLE_BUCKET).upload(path, c.blob, { contentType: c.mime, upsert: false });
  if (up.error) return { error: up.error };
  const { data, error } = await db.from('customer_files').insert({ folder, title: title || null, path, mime: c.mime, size_bytes: c.blob.size }).select('*').single();
  if (error) { await db.storage.from(CIRCLE_BUCKET).remove([path]); return { error }; }
  return { row: data };
}
async function loadCircles() {
  const { data } = await db.rpc('my_circle_shops');
  state.circles = data || [];
}

// ---------------------------------------------------------------------------
// Start (no shop, no circle) / find / join
// ---------------------------------------------------------------------------
function renderStart() {
  app.innerHTML = `${flashHtml()}<div class="tiles">
    <button class="tile primary" type="button" id="stShop"><span class="ti">🏪</span><b>${esc(t('iAmShop').replace('🏪 ', ''))}</b></button>
    <button class="tile" type="button" data-cgo="cfind"><span class="ti">👤</span><b>${esc(t('iAmCustomer').replace('👤 ', ''))}</b></button></div>`;
  wireC();
  app.querySelector('#stShop').addEventListener('click', () => { state.view = 'register'; render(); });
}

function renderFind() {
  app.innerHTML = `${chead(t('h_circle'), (state.circles || []).length ? 'chome' : 'start')}
    <form class="card" id="fdForm"><label for="fdPhone">${esc(t('findShop'))}</label><input id="fdPhone" inputmode="numeric" maxlength="14">
    <button class="btn" type="submit">${esc(t('find'))}</button></form><div id="fdList"></div>`;
  wireC();
  app.querySelector('#fdForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const box = app.querySelector('#fdList');
    const { data, error } = await db.rpc('find_circle_shop', { p_phone: app.querySelector('#fdPhone').value.replace(/\D/g, '').slice(-10) });
    if (error) { box.innerHTML = `<div class="notice error">${esc(friendlyError(error))}</div>`; return; }
    box.innerHTML = (data || []).map((s) => `<button type="button" class="hrow" data-join="${esc(s.id)}"><span class="i">🏪</span><b>${esc(s.trade_name)}<small>${esc(s.address || '')}</small></b><span class="ch">›</span></button>`).join('') || `<p class="muted">${esc(t('nothing'))}</p>`;
    box.querySelectorAll('[data-join]').forEach((b) => b.addEventListener('click', () => { state.joinId = b.dataset.join; cgo('cjoin'); }));
  });
}

async function renderJoin() {
  app.innerHTML = `<p class="muted">${esc(t('loading'))}</p>`;
  const { data } = await db.rpc('circle_shop', { p_business: state.joinId });
  const s = (data || [])[0];
  const mine = (state.circles || []).find((c) => c.id === state.joinId);
  if (!s) { state.joinId = null; state.flash = { kind: 'error', text: t('nothing') }; return cgo((state.circles || []).length ? 'chome' : 'start'); }
  const back = (state.circles || []).length ? 'chome' : 'start';
  app.innerHTML = `${chead(s.trade_name, back)}
    ${s.address ? `<div class="li"><span>${esc(s.address)}</span></div>` : ''}
    ${!s.open ? `<div class="notice error">${esc(t('notOpen'))}</div>` : `<form class="card" id="jnForm" novalidate>
      <label for="jnName">${esc(t('yourName'))}</label><input id="jnName" maxlength="80" value="${esc(mine ? mine.name : '')}">
      <label for="jnPhone">${esc(t('yourPhone'))} <span class="opt">${esc(t('optional'))}</span></label><input id="jnPhone" inputmode="numeric" maxlength="14" value="${esc(mine ? mine.member_phone || '' : (state.session.user.phone || '').slice(-10))}">
      <div class="seg"><label class="check"><input type="radio" name="jnType" value="personal" ${!mine || mine.account_type === 'personal' ? 'checked' : ''}> ${esc(t('acc_personal'))}</label>
      <label class="check"><input type="radio" name="jnType" value="professional" ${mine && mine.account_type === 'professional' ? 'checked' : ''}> ${esc(t('acc_professional'))}</label></div>
      <div id="jnProfRow" class="${mine && mine.account_type === 'professional' ? '' : 'hidden'}"><label for="jnProf">${esc(t('profession'))}</label><input id="jnProf" maxlength="80" value="${esc(mine ? mine.profession || '' : '')}"></div>
      <label class="check"><input type="checkbox" id="jnAgree" ${mine ? 'checked' : ''}> ${esc(t('agree'))}</label>
      <div class="err" id="jnErr"></div><button class="btn" type="submit">${esc(t('join'))}</button></form>`}`;
  wireC();
  const f = app.querySelector('#jnForm'); if (!f) return;
  f.querySelectorAll('input[name=jnType]').forEach((r) => r.addEventListener('change', () => app.querySelector('#jnProfRow').classList.toggle('hidden', r.value !== 'professional' || !r.checked)));
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = app.querySelector('#jnErr');
    const name = app.querySelector('#jnName').value.trim();
    const phone = app.querySelector('#jnPhone').value.replace(/\D/g, '').slice(-10);
    if (name.length < 2) { err.textContent = t('yourName'); return; }
    if (phone && !/^[6-9]\d{9}$/.test(phone)) { err.textContent = vmsg('Enter a 10-digit mobile number'); return; }
    if (!app.querySelector('#jnAgree').checked) { err.textContent = t('agreeNeeded'); return; }
    const type = f.querySelector('input[name=jnType]:checked').value;
    const { error } = await db.rpc('join_circle', { p_business: s.id, p_name: name, p_phone: phone || null, p_account_type: type, p_profession: type === 'professional' ? app.querySelector('#jnProf').value.trim() : null });
    if (error) { err.textContent = friendlyError(error); return; }
    await loadCircles();
    state.circleShop = s.id; state.joinId = null;
    history.replaceState(null, '', location.pathname);
    cgo('chome');
  });
}

// ---------------------------------------------------------------------------
// Customer home
// ---------------------------------------------------------------------------
function renderCHome() {
  const s = cCtx(); if (!s) return cgo('cfind');
  state.circleShop = s.id;
  const many = state.circles.length > 1;
  const tile = (go, icon, key, cls = '') => `<button class="tile ${cls}" type="button" data-cgo="${go}"><span class="ti">${icon}</span><b>${esc(t(key))}</b></button>`;
  app.innerHTML = `${flashHtml()}
    <div class="shopline">${state.memberships.length ? `<button type="button" class="pback" id="toShop" aria-label="shop">🏪</button>` : ''}<b>${esc(s.trade_name)}</b></div>
    ${many ? `<div class="chips">${state.circles.map((c) => `<button type="button" class="rxchip ${c.id === s.id ? 'done' : ''}" data-shop="${esc(c.id)}">${esc(c.trade_name)}</button>`).join('')}</div>` : ''}
    ${!s.open ? `<div class="notice error">${esc(t('notOpen'))}</div>` : ''}
    ${(state.newCircles || []).some((c) => c.business_id === s.id) ? `<div class="card" id="chWelcome"><b>🤝 ${esc(s.trade_name)} · ${esc(t('welcomeIn'))}</b>
      <div class="row2"><button class="btn" type="button" id="chStay">${esc(t('stay'))}</button><button class="btn secondary" type="button" id="chNo">${esc(t('noThanks'))}</button></div></div>` : ''}
    <div class="tiles">
      ${tile('csend', '📄', 'c_send', 'primary')}${tile('csearch', '🔍', 'c_search')}${tile('corders', '📦', 'c_orders')}${tile('cer', '🏥', 'c_er')}
      ${tile('cfiles', '🗂️', 'c_files')}${tile('cvideos', '▶️', 'c_videos')}${tile('cmap', '📍', 'c_map')}${tile('cprofile', '👤', 'c_profile')}
    </div>
    <button class="btn secondary" type="button" data-cgo="cfind">${esc(t('c_more'))}</button>${installSlot()}`;
  wireC();
  app.querySelectorAll('[data-shop]').forEach((b) => b.addEventListener('click', () => { state.circleShop = b.dataset.shop; renderCHome(); }));
  const ts = app.querySelector('#toShop'); if (ts) ts.addEventListener('click', () => { state.view = 'home'; render(); });
  const forget = () => { state.newCircles = (state.newCircles || []).filter((c) => c.business_id !== s.id); };
  const stay = app.querySelector('#chStay'); if (stay) stay.addEventListener('click', async () => { forget(); await db.rpc('circle_consent', { p_business: s.id }); renderCHome(); });
  const no = app.querySelector('#chNo');
  if (no) no.addEventListener('click', async () => {
    forget();
    await db.from('circle_members').delete().eq('business_id', s.id).eq('user_id', state.session.user.id);
    await loadCircles(); state.circleShop = null;
    cgo(state.circles.length ? 'chome' : (state.memberships.length ? 'home' : 'start'));
  });
}

// Right after login: numbers on a shop's list join that shop's circle.
async function claimCircles() {
  const { data, error } = await db.rpc('claim_circle_contacts');
  if (!error && data && data.length) state.newCircles = data;
}

// Send prescription / order
async function renderCSend() {
  const s = cCtx(); if (!s) return cgo('cfind');
  const st = state.csend || (state.csend = { file: null, fileRow: null, loc: null });
  const { data: pres } = await db.from('customer_files').select('id,path,mime,title,created_at').eq('folder', 'prescription').order('created_at', { ascending: false }).limit(12);
  const urls = await signedFrom(CIRCLE_BUCKET, (pres || []).filter((r) => r.mime !== 'application/pdf').map((r) => r.path));
  const chosen = st.fileRow ? st.fileRow.id : null;
  app.innerHTML = `${chead(t('c_send'), 'chome')}
    ${fileButtons('cs')}
    <div id="csPrev">${st.file ? (isPdf(st.file) ? '<div class="thumb"><span class="pdf">PDF</span></div>' : `<img class="preview" alt="" src="${esc(URL.createObjectURL(st.file))}">`) : ''}</div>
    ${(pres || []).length ? `<h3>${esc(t('fromFiles'))}</h3><div class="thumbs">${pres.map((r) => `<button type="button" class="thumb ${r.id === chosen ? 'sel' : ''}" data-pick="${esc(r.id)}">${r.mime === 'application/pdf' ? '<span class="pdf">PDF</span>' : `<img alt="" src="${esc(urls[r.path] || '')}">`}<small>${esc(r.title || dateIST(r.created_at).slice(0, 5))}</small></button>`).join('')}</div>` : ''}
    <form class="card" id="csForm" novalidate>
      <label for="csNote">${esc(t('note'))} <span class="opt">${esc(t('optional'))}</span></label><textarea id="csNote" maxlength="300" rows="2"></textarea>
      <label class="check"><input type="checkbox" id="csDel"> ${esc(t('delivery'))}</label>
      <div id="csDelBox" class="hidden"><button class="btn secondary" type="button" id="csLoc">${esc(st.loc ? t('locOk') : t('myLocation'))}</button>
        <label for="csAddr">${esc(t('addressL'))}</label><input id="csAddr" maxlength="200"></div>
      <div class="err" id="csErr"></div><button class="btn" type="submit" ${s.open ? '' : 'disabled'}>${esc(t('send'))}</button></form>`;
  wireC();
  onFilePicked('cs', (f) => { if (!fileAllowed(f)) { app.querySelector('#csErr').textContent = t('badFile'); return; } st.file = f; st.fileRow = null; renderCSend(); });
  app.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => { st.fileRow = (pres || []).find((r) => r.id === b.dataset.pick); st.file = null; renderCSend(); }));
  const del = app.querySelector('#csDel');
  del.addEventListener('change', () => app.querySelector('#csDelBox').classList.toggle('hidden', !del.checked));
  app.querySelector('#csLoc').addEventListener('click', async () => {
    const b = app.querySelector('#csLoc'); b.disabled = true;
    st.loc = await getLocation(); b.disabled = false;
    b.textContent = st.loc ? t('locOk') : t('locFail');
  });
  app.querySelector('#csForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = app.querySelector('#csErr');
    const btn = e.target.querySelector('button[type=submit]');
    const note = app.querySelector('#csNote').value.trim();
    if (!st.file && !st.fileRow && !note) { err.textContent = t('c_send'); return; }
    btn.disabled = true;
    let row = st.fileRow;
    if (st.file) {
      const r = await saveCustomerFile(st.file, 'prescription', null);
      if (r.error) { err.textContent = friendlyError(r.error); btn.disabled = false; return; }
      row = r.row;
    }
    const delivery = del.checked;
    const { error } = await db.from('circle_orders').insert({
      business_id: s.id, note: note || null, photo_path: row ? row.path : null, photo_mime: row ? row.mime : null,
      delivery, lat: delivery && st.loc ? st.loc.lat : null, lng: delivery && st.loc ? st.loc.lng : null,
      address: delivery ? app.querySelector('#csAddr').value.trim() || null : null,
    });
    if (error) { err.textContent = friendlyError(error); btn.disabled = false; return; }
    state.csend = null;
    state.flash = { kind: 'good', text: `✓ ${t('o_new')}` };
    cgo('corders');
  });
}

async function renderCOrders() {
  const s = cCtx(); if (!s) return cgo('cfind');
  app.innerHTML = `${chead(t('c_orders'), 'chome')}<div id="coList"><p class="muted">${esc(t('loading'))}</p></div>`;
  wireC();
  const { data } = await db.from('circle_orders').select('*').eq('business_id', s.id).order('created_at', { ascending: false }).limit(50);
  const rows = data || [];
  const urls = await signedFrom(CIRCLE_BUCKET, rows.filter((r) => r.photo_path && r.photo_mime !== 'application/pdf').map((r) => r.photo_path));
  const el = document.getElementById('coList'); if (!el) return;
  el.innerHTML = rows.map((o) => `<div class="li">${o.photo_path ? (o.photo_mime === 'application/pdf' ? '<span class="pdf">PDF</span>' : `<img class="mini" alt="" src="${esc(urls[o.photo_path] || '')}">`) : ''}
      <div>${esc(dateIST(o.created_at))}${o.delivery ? ' · 🛵' : ''}${o.note ? `<small>${esc(o.note)}</small>` : ''}${o.shop_note ? `<small>🏪 ${esc(o.shop_note)}</small>` : ''}</div>
      <b class="${o.status === 'cancelled' ? 'out' : o.status === 'delivered' ? 'in' : 'warn'}">${esc(t('o_' + o.status))}</b>
      ${o.status === 'new' ? `<button type="button" class="x" data-cancel="${esc(o.id)}">${esc(t('cancel'))}</button>` : ''}</div>`).join('') || `<p class="muted">${esc(t('nothing'))}</p>`;
  el.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', async () => {
    const { error } = await db.rpc('set_order_status', { p_order: b.dataset.cancel, p_status: 'cancelled' });
    if (error) state.flash = { kind: 'error', text: friendlyError(error) };
    renderCOrders();
  }));
}

function renderCSearch() {
  const s = cCtx(); if (!s) return cgo('cfind');
  app.innerHTML = `${chead(t('c_search'), 'chome')}<input id="cqInput" placeholder="${esc(t('c_search'))}" autocomplete="off"><div id="cqList"></div>`;
  wireC();
  const input = app.querySelector('#cqInput');
  let timer = null; let seq = 0;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const my = ++seq; const q = input.value.trim();
      const box = app.querySelector('#cqList'); if (!box) return;
      if (q.length < 2) { box.innerHTML = ''; return; }
      const { data, error } = await db.rpc('circle_stock_search', { p_business: s.id, p_query: q });
      if (my !== seq) return;
      if (error) { box.innerHTML = `<div class="notice error">${esc(friendlyError(error))}</div>`; return; }
      const rows = data || [];
      box.innerHTML = rows.map((r) => `<div class="li"><div>${esc(r.brand_name)}<small>${esc(r.pack_label || '')}</small></div>
        <b class="${r.available ? 'in' : 'out'}">${esc(t(r.available ? 'available' : 'notAvailable'))}</b>
        ${r.available ? '' : `<button type="button" class="x" data-req="${esc(r.sku_id)}">${esc(t('request'))}</button>`}</div>`).join('')
        + `<button type="button" class="btn secondary" id="cqReqText">${esc(t('request'))}: ${esc(q)}</button>`;
      const ask = async (b, sku, name) => {
        b.disabled = true;
        const { error: e2 } = await db.rpc('circle_request_medicine', { p_business: s.id, p_sku: sku, p_name: name, p_qty: 1 });
        b.textContent = e2 ? friendlyError(e2) : t('requested');
      };
      box.querySelectorAll('[data-req]').forEach((b) => b.addEventListener('click', () => ask(b, b.dataset.req, null)));
      box.querySelector('#cqReqText').addEventListener('click', (e) => ask(e.currentTarget, null, q));
    }, 250);
  });
  input.focus();
}

// Hospitals and emergency (customer and shop share this list screen)
async function placesHtml(rows, me, canApprove) {
  const list = rows.map((p) => ({ ...p, d: distKm(me, p) })).sort((a, b) => (a.d ?? 1e9) - (b.d ?? 1e9) || a.name.localeCompare(b.name));
  return list.map((p) => `<div class="li"><div>${esc(p.name)}<small>${esc(t('k_' + p.kind))}${p.open_24h ? ' · ' + esc(t('open24')) : ''}${p.d != null ? ` · ${p.d.toFixed(1)} ${esc(t('km'))}` : ''}${!p.approved ? ' · ' + esc(t('pending')) : ''}</small>${p.address ? `<small>${esc(p.address)}</small>` : ''}</div>
    ${p.phone ? `<a class="x" href="tel:${esc(p.phone.replace(/[^0-9+]/g, ''))}">${esc(t('call'))}</a>` : ''}
    ${p.lat != null ? `<a class="x" target="_blank" rel="noopener" href="${esc(mapsDir(p.lat, p.lng))}">🧭</a>` : ''}
    ${canApprove && !p.approved ? `<button type="button" class="x" data-approve="${esc(p.id)}">${esc(t('approve'))}</button>` : ''}
    ${canApprove ? `<button type="button" class="x" data-delplace="${esc(p.id)}">✕</button>` : ''}</div>`).join('') || `<p class="muted">${esc(t('nothing'))}</p>`;
}
function placeFormHtml(btnKey) {
  return `<details class="card"><summary>${esc(t(btnKey))}</summary><form id="plForm" novalidate>
    <label for="plName">${esc(t('title'))}</label><input id="plName" maxlength="120">
    <label for="plKind">${esc(t('k_other'))}</label><select id="plKind">${PLACE_KINDS.map((k) => `<option value="${k}">${esc(t('k_' + k))}</option>`).join('')}</select>
    <label for="plPhone">📞</label><input id="plPhone" inputmode="tel" maxlength="20">
    <label for="plAddr">${esc(t('addressL'))}</label><input id="plAddr" maxlength="200">
    <label class="check"><input type="checkbox" id="pl24"> ${esc(t('open24'))}</label>
    <button class="btn secondary" type="button" id="plLoc">${esc(t('myLocation'))}</button>
    <div class="err" id="plErr"></div><button class="btn" type="submit">${esc(t('save'))}</button></form></details>`;
}
function wirePlaceForm(businessId, done) {
  let loc = null;
  const f = app.querySelector('#plForm'); if (!f) return;
  app.querySelector('#plLoc').addEventListener('click', async (e) => { const b = e.currentTarget; b.disabled = true; loc = await getLocation(); b.disabled = false; b.textContent = loc ? t('locOk') : t('locFail'); });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = app.querySelector('#plErr');
    const name = app.querySelector('#plName').value.trim();
    const phone = app.querySelector('#plPhone').value.trim();
    if (name.length < 2) { err.textContent = t('title'); return; }
    if (phone && !/^[0-9+ -]{3,20}$/.test(phone)) { err.textContent = '📞'; return; }
    const { error } = await db.from('emergency_places').insert({ business_id: businessId, name, kind: app.querySelector('#plKind').value, phone: phone || null, address: app.querySelector('#plAddr').value.trim() || null, open_24h: app.querySelector('#pl24').checked, lat: loc ? loc.lat : null, lng: loc ? loc.lng : null });
    if (error) { err.textContent = friendlyError(error); return; }
    done();
  });
}
async function renderCEr() {
  const s = cCtx(); if (!s) return cgo('cfind');
  app.innerHTML = `${chead(t('c_er'), 'chome')}
    <div class="sos">${NATIONAL.map(([n, k]) => `<a class="btn ${n === '108' ? '' : 'secondary'}" href="tel:${n}"><b>${n}</b> ${esc(t(k))}</a>`).join('')}</div>
    <button class="btn secondary" type="button" id="erNear">${esc(t('nearest'))}</button>
    <div id="erList"><p class="muted">${esc(t('loading'))}</p></div>${placeFormHtml('suggest')}`;
  wireC();
  const show = async () => {
    const { data } = await db.from('emergency_places').select('*').or(`business_id.eq.${s.id},source.eq.govt`).limit(300);
    const el = document.getElementById('erList'); if (el) el.innerHTML = await placesHtml(data || [], state.myLoc, false);
  };
  app.querySelector('#erNear').addEventListener('click', async (e) => { e.currentTarget.disabled = true; state.myLoc = await getLocation(); if (!state.myLoc) state.flash = { kind: 'warn', text: t('locFail') }; renderCEr(); });
  wirePlaceForm(s.id, () => { state.flash = { kind: 'good', text: t('pending') }; renderCEr(); });
  show();
}

// My files (prescriptions, hospital files, personal, professional)
async function renderCFiles() {
  const folder = state.cfolder || 'prescription';
  app.innerHTML = `${chead(t('c_files'), 'chome')}
    <div class="tabs">${FOLDERS.map((f) => `<button type="button" data-folder="${f}" class="${f === folder ? 'active' : ''}">${esc(t('f_' + f))}</button>`).join('')}</div>
    ${fileButtons('cf')}<input id="cfTitle" maxlength="120" placeholder="${esc(t('title'))}"><div class="err" id="cfErr"></div>
    <div id="cfList"><p class="muted">${esc(t('loading'))}</p></div>`;
  wireC();
  app.querySelectorAll('[data-folder]').forEach((b) => b.addEventListener('click', () => { state.cfolder = b.dataset.folder; renderCFiles(); }));
  onFilePicked('cf', async (f) => {
    const err = app.querySelector('#cfErr'); err.textContent = t('loading');
    const r = await saveCustomerFile(f, folder, app.querySelector('#cfTitle').value.trim());
    if (r.error) { err.textContent = friendlyError(r.error); return; }
    renderCFiles();
  });
  const { data } = await db.from('customer_files').select('*').eq('folder', folder).order('created_at', { ascending: false }).limit(100);
  const rows = data || [];
  const urls = await signedFrom(CIRCLE_BUCKET, rows.map((r) => r.path));
  const el = document.getElementById('cfList'); if (!el) return;
  el.innerHTML = rows.length ? `<div class="thumbs">${rows.map((r) => `<div class="thumb">${r.mime === 'application/pdf' ? `<a href="${esc(urls[r.path] || '')}" target="_blank" rel="noopener" class="pdf">PDF</a>` : `<a href="${esc(urls[r.path] || '')}" target="_blank" rel="noopener"><img alt="" src="${esc(urls[r.path] || '')}"></a>`}
      <small>${esc(r.title || dateIST(r.created_at))}</small>
      <span class="tacts"><button type="button" class="x" data-dl="${esc(r.id)}">⬇</button><button type="button" class="x" data-del="${esc(r.id)}">✕</button></span></div>`).join('')}</div>` : `<p class="muted">${esc(t('nothing'))}</p>`;
  el.querySelectorAll('[data-dl]').forEach((b) => b.addEventListener('click', async () => {
    const r = rows.find((x) => x.id === b.dataset.dl);
    const { data: blob } = await db.storage.from(CIRCLE_BUCKET).download(r.path);
    if (!blob) return;
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${r.folder}-${(r.title || r.created_at.slice(0, 10)).replace(/[^\w.-]+/g, '_')}.${r.path.split('.').pop()}`;
    document.body.appendChild(a); a.click(); a.remove();
  }));
  el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm(t('delete') + '?')) return;
    const r = rows.find((x) => x.id === b.dataset.del);
    await db.storage.from(CIRCLE_BUCKET).remove([r.path]);
    await db.from('customer_files').delete().eq('id', r.id);
    renderCFiles();
  }));
}

// Leaving the last shop: the patient can take their files out too.
async function deleteAllMyFiles() {
  for (;;) {
    const { data } = await db.from('customer_files').select('id, path').limit(100);
    const rows = data || []; if (!rows.length) return;
    await db.storage.from(CIRCLE_BUCKET).remove(rows.map((r) => r.path));
    const { error } = await db.from('customer_files').delete().in('id', rows.map((r) => r.id));
    if (error) return;
  }
}

// Videos (customer and shop)
async function videosHtml(businessId, canDelete) {
  const { data } = await db.from('shop_videos').select('*').eq('business_id', businessId).order('created_at', { ascending: false }).limit(50);
  const rows = data || [];
  const urls = await signedFrom(VIDEO_BUCKET, rows.filter((r) => r.path).map((r) => r.path));
  return rows.map((v) => `<div class="card vcard"><h3>${esc(v.title)}</h3>
    ${v.youtube_id ? `<div class="vbox"><iframe src="https://www.youtube-nocookie.com/embed/${esc(v.youtube_id)}" title="${esc(v.title)}" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`
      : `<video controls preload="metadata" playsinline src="${esc(urls[v.path] || '')}"></video>`}
    ${canDelete ? `<button type="button" class="x" data-delvid="${esc(v.id)}">✕</button>` : ''}</div>`).join('') || `<p class="muted">${esc(t('nothing'))}</p>`;
}
async function renderCVideos() {
  const s = cCtx(); if (!s) return cgo('cfind');
  app.innerHTML = `${chead(t('c_videos'), 'chome')}<div id="cvList"><p class="muted">${esc(t('loading'))}</p></div>`;
  wireC();
  const html = await videosHtml(s.id, false);
  const el = document.getElementById('cvList'); if (el) el.innerHTML = html;
}

// Shop map + nearest shop
async function renderCMap() {
  const s = cCtx(); if (!s) return cgo('cfind');
  const me = state.myLoc;
  const others = state.circles.map((c) => ({ ...c, d: distKm(me, c) })).sort((a, b) => (a.d ?? 1e9) - (b.d ?? 1e9));
  app.innerHTML = `${chead(t('c_map'), 'chome')}
    ${s.lat != null ? `<iframe class="map" title="map" loading="lazy" src="${esc(osmEmbed(s.lat, s.lng))}"></iframe>
      <div class="row2"><a class="btn" target="_blank" rel="noopener" href="${esc(mapsDir(s.lat, s.lng))}">${esc(t('directions'))}</a>
      <a class="btn secondary" target="_blank" rel="noopener" href="${esc(mapsAt(s.lat, s.lng))}">Google Maps</a></div>` : `<p class="muted">${esc(t('noLocation'))}</p>`}
    <div class="row2">${s.phone ? `<a class="btn secondary" href="tel:${esc(s.phone)}">📞 ${esc(s.phone)}</a><a class="btn secondary" target="_blank" rel="noopener" href="${esc(waLink(s.phone, ''))}">${esc(t('videoCall'))}</a>` : ''}</div>
    ${s.address ? `<div class="li"><span>${esc(s.address)}</span></div>` : ''}
    ${state.circles.length > 1 ? `<button class="btn secondary" type="button" id="mpNear">${esc(t('nearest'))}</button>
      ${others.map((c) => `<button type="button" class="hrow" data-shop="${esc(c.id)}"><span class="i">🏪</span><b>${esc(c.trade_name)}${c.d != null ? `<small>${c.d.toFixed(1)} ${esc(t('km'))}</small>` : ''}</b><span class="ch">›</span></button>`).join('')}` : ''}`;
  wireC();
  const near = app.querySelector('#mpNear');
  if (near) near.addEventListener('click', async () => { near.disabled = true; state.myLoc = await getLocation(); renderCMap(); });
  app.querySelectorAll('[data-shop]').forEach((b) => b.addEventListener('click', () => { state.circleShop = b.dataset.shop; renderCMap(); }));
}

function renderCProfile() {
  const s = cCtx(); if (!s) return cgo('cfind');
  state.joinId = s.id;
  renderJoin().then(() => {
    const f = app.querySelector('#jnForm'); if (!f) return;
    f.insertAdjacentHTML('afterend', `<button class="btn secondary" type="button" id="pfLeave">${esc(t('leave'))}</button>`);
    app.querySelector('#pfLeave').addEventListener('click', async () => {
      if (!confirm(t('leave') + '?')) return;
      await db.from('circle_members').delete().eq('business_id', s.id).eq('user_id', state.session.user.id);
      await loadCircles(); state.circleShop = null; state.joinId = null;
      if (!state.circles.length && confirm(t('delFilesToo'))) await deleteAllMyFiles();
      cgo(state.circles.length ? 'chome' : (state.memberships.length ? 'home' : 'start'));
    });
  });
}

// ---------------------------------------------------------------------------
// Shop side
// ---------------------------------------------------------------------------
async function renderSOrders() {
  const ctx = hubCtx(); if (!ctx) return;
  const tab = state.soTab || 'open';
  app.innerHTML = `${hubHead(t('s_orders'), 'business')}
    <div class="tabs">${['open', 'done'].map((x) => `<button type="button" data-sot="${x}" class="${x === tab ? 'active' : ''}">${esc(x === 'open' ? t('o_new') : t('o_delivered'))}</button>`).join('')}</div>
    <div id="soList"><p class="muted">${esc(t('loading'))}</p></div>${navBar('business')}`;
  finish();
  app.querySelectorAll('[data-sot]').forEach((b) => b.addEventListener('click', () => { state.soTab = b.dataset.sot; renderSOrders(); }));
  const statuses = tab === 'open' ? ['new', 'accepted', 'ready', 'out'] : ['delivered', 'cancelled'];
  const [o, m] = await Promise.all([
    db.from('circle_orders').select('*').eq('business_id', ctx.b.id).in('status', statuses).order('created_at', { ascending: false }).limit(100),
    db.from('circle_members').select('user_id,name,phone,account_type,profession').eq('business_id', ctx.b.id),
  ]);
  const rows = o.data || [];
  const who = Object.fromEntries((m.data || []).map((x) => [x.user_id, x]));
  const urls = await signedFrom(CIRCLE_BUCKET, rows.filter((r) => r.photo_path).map((r) => r.photo_path));
  const el = document.getElementById('soList'); if (!el) return;
  el.innerHTML = rows.map((r) => {
    const c = who[r.user_id] || {};
    const next = ORDER_STEPS[ORDER_STEPS.indexOf(r.status) + 1] || (r.status === 'new' ? 'accepted' : null);
    return `<div class="card">
      <div class="line-top"><b>${esc(c.name || '-')}${c.account_type === 'professional' && c.profession ? ` · ${esc(c.profession)}` : ''}</b><span class="badge">${esc(t('o_' + r.status))}</span></div>
      <small class="muted">${esc(dateIST(r.created_at))} ${esc(new Date(r.created_at).toTimeString().slice(0, 5))}${r.delivery ? ' · 🛵 ' + esc(t('delivery')) : ''}</small>
      ${r.photo_path ? (r.photo_mime === 'application/pdf' ? `<a class="btn secondary" target="_blank" rel="noopener" href="${esc(urls[r.photo_path] || '')}">${esc(t('openPdf'))}</a>` : `<a target="_blank" rel="noopener" href="${esc(urls[r.photo_path] || '')}"><img class="preview" alt="" src="${esc(urls[r.photo_path] || '')}"></a>`) : ''}
      ${r.note ? `<div class="li"><span>${esc(r.note)}</span></div>` : ''}
      ${r.address ? `<div class="li"><span>🏠 ${esc(r.address)}</span></div>` : ''}
      <div class="row2">${r.lat != null ? `<a class="btn secondary" target="_blank" rel="noopener" href="${esc(mapsDir(r.lat, r.lng))}">${esc(t('directions'))}</a>` : ''}
        ${c.phone ? `<a class="btn secondary" target="_blank" rel="noopener" href="${esc(waLink(c.phone, ''))}">WhatsApp</a>` : ''}</div>
      ${tab === 'open' ? `<div class="row2">${next ? `<button class="btn" type="button" data-step="${esc(r.id)}" data-to="${next}">${esc(t('o_' + next))}</button>` : ''}
        <button class="btn secondary" type="button" data-step="${esc(r.id)}" data-to="cancelled">${esc(t('cancel'))}</button></div>` : ''}
    </div>`;
  }).join('') || `<p class="muted">${esc(t('nothing'))}</p>`;
  el.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    const { error } = await db.rpc('set_order_status', { p_order: b.dataset.step, p_status: b.dataset.to });
    if (error) state.flash = { kind: 'error', text: friendlyError(error) };
    renderSOrders();
  }));
}

function joinUrl(b) { return `${location.origin}${location.pathname}?join=${b.id}`; }

async function renderSCircle() {
  const ctx = hubCtx(); if (!ctx) return;
  const b = ctx.b; const owner = isOwner(ctx);
  const link = joinUrl(b);
  app.innerHTML = `${hubHead(t('s_circle'), 'more')}
    <div class="card"><h3>${esc(t('joinLink'))}</h3><input id="scLink" readonly value="${esc(link)}">
      <div class="row2"><button class="btn secondary" type="button" id="scCopy">${esc(t('copy'))}</button>
      <a class="btn" target="_blank" rel="noopener" href="${esc(waLink('', `${t('joinMsg')}: ${b.trade_name}\n${link}`))}">WhatsApp</a></div></div>
    <div class="card"><h3>${esc(t('shopLocation'))}</h3>
      ${b.lat != null ? `<iframe class="map" title="map" loading="lazy" src="${esc(osmEmbed(b.lat, b.lng))}"></iframe>` : `<p class="muted">${esc(t('noLocation'))}</p>`}
      ${owner ? `<button class="btn secondary" type="button" id="scHere">${esc(t('setHere'))}</button>
      <label class="check"><input type="checkbox" id="scOpen" ${b.circle_open !== false ? 'checked' : ''}> ${esc(t('circleOpen'))}</label>` : ''}<div class="err" id="scErr"></div></div>
    ${hrow('svideos', '▶️', 'c_videos')}${hrow('splaces', '🏥', 'c_er')}
    <h3>${esc(t('members'))}</h3>
    <div class="seg" id="scTabs">${['joined', 'listed', 'declined'].map((k) => `<button type="button" class="rxchip ${(state.scTab || 'listed') === k ? 'on' : ''}" data-cttab="${k}">${esc(t('ct_' + k))} <span data-ctn="${k}"></span></button>`).join('')}</div>
    <div class="row2"><button class="btn secondary ${'contacts' in navigator && 'select' in (navigator.contacts || {}) ? '' : 'hidden'}" type="button" id="scContacts">${esc(t('fromContacts'))}</button>
      <button class="btn secondary" type="button" id="scAddOpen">${esc(t('addNumber'))}</button></div>
    <form class="card hidden" id="scAddForm" novalidate><div class="row"><div><label for="scAddName">${esc(t('name'))}</label><input id="scAddName" maxlength="80"></div>
      <div><label for="scAddPhone">${esc(t('phone'))}</label><input id="scAddPhone" type="tel" inputmode="numeric" maxlength="16"></div></div><button class="btn" type="submit">${esc(t('save'))}</button></form>
    <div class="err" id="scCtErr"></div><div id="scMembers"></div>
    <button class="btn secondary" type="button" id="scMe">${esc(t('customerApp'))}</button>
    ${navBar('more')}`;
  finish();
  app.querySelector('#scCopy').addEventListener('click', async (e) => { try { await navigator.clipboard.writeText(link); e.currentTarget.textContent = t('copied'); } catch { app.querySelector('#scLink').select(); } });
  const saveLoc = async (lat, lng) => {
    const { error } = await db.rpc('set_shop_location', { p_business: b.id, p_lat: lat, p_lng: lng, p_circle_open: app.querySelector('#scOpen').checked });
    if (error) { app.querySelector('#scErr').textContent = friendlyError(error); return; }
    await loadMemberships(); renderSCircle();
  };
  const here = app.querySelector('#scHere');
  if (here) here.addEventListener('click', async () => { here.disabled = true; const l = await getLocation(); if (!l) { here.disabled = false; app.querySelector('#scErr').textContent = t('locFail'); return; } saveLoc(l.lat, l.lng); });
  const open = app.querySelector('#scOpen');
  if (open) open.addEventListener('change', () => saveLoc(b.lat, b.lng));
  app.querySelector('#scMe').addEventListener('click', async () => { await loadCircles(); cgo(state.circles.length ? 'chome' : 'cfind'); });
  const ctErr = app.querySelector('#scCtErr');
  const addContacts = async (list, source) => {
    const { data: n, error } = await db.rpc('add_circle_contacts', { p_business: b.id, p_contacts: list, p_source: source });
    if (error) { ctErr.textContent = friendlyError(error); return; }
    state.flash = { kind: 'good', text: `✓ ${n || 0} ${t('added')}` }; state.scTab = 'listed'; renderSCircle();
  };
  app.querySelector('#scAddOpen').addEventListener('click', () => app.querySelector('#scAddForm').classList.toggle('hidden'));
  app.querySelector('#scAddForm').addEventListener('submit', (e) => {
    e.preventDefault(); ctErr.textContent = '';
    const phone = app.querySelector('#scAddPhone').value.replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(phone)) { ctErr.textContent = vmsg('Enter a 10-digit mobile number'); return; }
    addContacts([{ name: app.querySelector('#scAddName').value.trim(), phone }], 'manual');
  });
  app.querySelector('#scContacts').addEventListener('click', async () => {
    try {
      const picked = await navigator.contacts.select(['name', 'tel'], { multiple: true });
      const list = [];
      for (const c of picked || []) for (const tel of c.tel || []) list.push({ name: (c.name || [])[0] || '', phone: tel });
      if (list.length) addContacts(list.slice(0, 2000), 'contact');
    } catch { /* cancelled */ }
  });
  app.querySelectorAll('[data-cttab]').forEach((x) => x.addEventListener('click', () => { state.scTab = x.dataset.cttab; renderSCircle(); }));
  const [{ data: mem }, { data: cts }] = await Promise.all([
    db.from('circle_members').select('name,phone,account_type,profession,created_at').eq('business_id', b.id).order('created_at', { ascending: false }).limit(500),
    db.from('circle_contacts').select('phone,name,source,status,invited_at').eq('business_id', b.id).neq('status', 'joined').order('created_at', { ascending: false }).limit(2000),
  ]);
  const members = mem || []; const contacts = cts || [];
  const listed = contacts.filter((c) => c.status === 'listed'); const declined = contacts.filter((c) => c.status === 'declined');
  const counts = { joined: members.length, listed: listed.length, declined: declined.length };
  app.querySelectorAll('[data-ctn]').forEach((x) => { x.textContent = `(${counts[x.dataset.ctn]})`; });
  const el = document.getElementById('scMembers'); if (!el) return;
  const tab = state.scTab || 'listed';
  if (tab === 'joined') {
    el.innerHTML = members.map((m) => `<div class="li"><div>${esc(m.name)}<small>${esc(m.phone || '')}${m.account_type === 'professional' ? ` · ${esc(m.profession || t('acc_professional'))}` : ''}</small></div></div>`).join('');
    return;
  }
  const rows = tab === 'listed' ? listed : declined;
  const msg = `${b.trade_name}: ${t('inviteMsg')}\n${link}`;
  el.innerHTML = rows.map((c) => `<div class="li"><div>${esc(c.name || c.phone)}<small>${esc(c.phone)}</small></div>
    ${tab === 'listed' ? (c.invited_at ? `<small class="in">${esc(t('invited'))}</small>` : `<a class="btn secondary" target="_blank" rel="noopener" data-invite="${esc(c.phone)}" href="${esc(waLink(c.phone, msg))}">${esc(t('invite'))}</a>`) : ''}</div>`).join('');
  el.querySelectorAll('[data-invite]').forEach((a) => a.addEventListener('click', () => {
    db.rpc('mark_circle_invited', { p_business: b.id, p_phone: a.dataset.invite }).then(() => { a.outerHTML = `<small class="in">${esc(t('invited'))}</small>`; });
  }));
}

function youtubeId(url) {
  const s = String(url || '').trim();
  const m = s.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : (/^[A-Za-z0-9_-]{11}$/.test(s) ? s : null);
}

async function renderSVideos() {
  const ctx = hubCtx(); if (!ctx) return;
  const can = canBill(ctx.b); const owner = isOwner(ctx);
  app.innerHTML = `${hubHead(t('c_videos'), 'scircle')}
    ${can ? `<form class="card" id="svForm" novalidate><label for="svTitle">${esc(t('title'))}</label><input id="svTitle" maxlength="120">
      <label for="svYt">${esc(t('ytLink'))}</label><input id="svYt" inputmode="url" placeholder="https://youtu.be/…">
      <label class="btn secondary">${esc(t('videoFile'))}<input type="file" id="svFile" accept="video/mp4,video/webm,video/quicktime" hidden></label><small id="svFileName" class="muted"></small>
      <div class="err" id="svErr"></div><button class="btn" type="submit">${esc(t('addVideo'))}</button></form>` : ''}
    <div id="svList"><p class="muted">${esc(t('loading'))}</p></div>${navBar('more')}`;
  finish();
  const fileIn = app.querySelector('#svFile');
  if (fileIn) fileIn.addEventListener('change', () => { setText('svFileName', fileIn.files[0] ? fileIn.files[0].name : ''); });
  const f = app.querySelector('#svForm');
  if (f) f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = app.querySelector('#svErr'); const btn = f.querySelector('button[type=submit]');
    const title = app.querySelector('#svTitle').value.trim();
    if (title.length < 2) { err.textContent = t('title'); return; }
    const file = fileIn.files[0]; const yt = app.querySelector('#svYt').value.trim();
    btn.disabled = true;
    let row;
    if (file) {
      if (file.size > VIDEO_MAX_BYTES) { err.textContent = t('videoBig'); btn.disabled = false; return; }
      const mime = file.type || 'video/mp4';
      const ext = mime === 'video/webm' ? 'webm' : mime === 'video/quicktime' ? 'mov' : 'mp4';
      const path = `${ctx.b.id}/video/${crypto.randomUUID()}.${ext}`;
      btn.textContent = t('loading');
      const up = await db.storage.from(VIDEO_BUCKET).upload(path, file, { contentType: mime, upsert: false });
      if (up.error) { err.textContent = friendlyError(up.error); btn.disabled = false; btn.textContent = t('addVideo'); return; }
      row = { business_id: ctx.b.id, title, path, mime };
    } else {
      const id = youtubeId(yt);
      if (!id) { err.textContent = t('badYt'); btn.disabled = false; return; }
      row = { business_id: ctx.b.id, title, youtube_id: id };
    }
    const { error } = await db.from('shop_videos').insert(row);
    if (error) { if (row.path) await db.storage.from(VIDEO_BUCKET).remove([row.path]); err.textContent = friendlyError(error); btn.disabled = false; btn.textContent = t('addVideo'); return; }
    renderSVideos();
  });
  const html = await videosHtml(ctx.b.id, owner);
  const el = document.getElementById('svList'); if (!el) return;
  el.innerHTML = html;
  el.querySelectorAll('[data-delvid]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm(t('delete') + '?')) return;
    const { data: v } = await db.from('shop_videos').select('path').eq('id', b.dataset.delvid).maybeSingle();
    if (v && v.path) await db.storage.from(VIDEO_BUCKET).remove([v.path]);
    await db.from('shop_videos').delete().eq('id', b.dataset.delvid);
    renderSVideos();
  }));
}

async function renderSPlaces() {
  const ctx = hubCtx(); if (!ctx) return;
  const can = canBill(ctx.b);
  app.innerHTML = `${hubHead(t('c_er'), 'scircle')}<div id="spList"><p class="muted">${esc(t('loading'))}</p></div>${can ? placeFormHtml('addPlace') : ''}${navBar('more')}`;
  finish();
  if (can) wirePlaceForm(ctx.b.id, () => renderSPlaces());
  const { data } = await db.from('emergency_places').select('*').eq('business_id', ctx.b.id).order('approved').limit(300);
  const el = document.getElementById('spList'); if (!el) return;
  el.innerHTML = await placesHtml(data || [], null, can);
  el.querySelectorAll('[data-approve]').forEach((b) => b.addEventListener('click', async () => { await db.from('emergency_places').update({ approved: true }).eq('id', b.dataset.approve); renderSPlaces(); }));
  el.querySelectorAll('[data-delplace]').forEach((b) => b.addEventListener('click', async () => { if (!confirm(t('delete') + '?')) return; await db.from('emergency_places').delete().eq('id', b.dataset.delplace); renderSPlaces(); }));
}

const CIRCLE_VIEWS = { start: renderStart, cfind: renderFind, cjoin: renderJoin, chome: renderCHome, csend: renderCSend, corders: renderCOrders, csearch: renderCSearch, cer: renderCEr, cfiles: renderCFiles, cvideos: renderCVideos, cmap: renderCMap, cprofile: renderCProfile };
const SHOP_CIRCLE_VIEWS = { sorders: renderSOrders, scircle: renderSCircle, svideos: renderSVideos, splaces: renderSPlaces };
