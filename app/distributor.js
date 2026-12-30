// Distributor daily stock list (handover plan step 4).
// Two screens:
//  - distmine: a chemist sees the latest dated list from each distributor that shares with them.
//  - distshare: a distributor uploads a list (Excel / CSV), checks it, publishes it,
//    and chooses which shops may see it.
// Lists are dated snapshots, never live inventory. Prices never reach chemists.

const DIST_TEXT = { te: {
  dsLine: 'లైన్', h_distMenu: 'డిస్ట్రిబ్యూటర్ మెనూ', h_myQr: 'నా QR', h_distOrders: 'వచ్చిన ఆర్డర్లు',
  dsDownload: 'స్టాక్ Excel డౌన్‌లోడ్', dsFromApp: 'యాప్ స్టాక్ నుంచి పంపు', dsFromAppName: 'యాప్ స్టాక్',
  dsExpiredLeft: 'ఎక్స్‌పైరీ బ్యాచ్‌లు వదిలేశాం', dsNoAppStock: 'యాప్‌లో ఇంకా స్టాక్ లేదు', dsOr: 'లేదా ఫైల్ ఎంచుకోండి',
  h_distStock: 'డిస్ట్రిబ్యూటర్ స్టాక్', h_distShare: 'నా స్టాక్ లిస్ట్ పంపు',
  dsNote: 'డిస్ట్రిబ్యూటర్లు రోజుకోసారి పంపే లిస్ట్. ఇది లైవ్ స్టాక్ కాదు.',
  dsEmpty: 'ఇంకా ఏ డిస్ట్రిబ్యూటర్ మీతో స్టాక్ షేర్ చేయలేదు.',
  dsOutdated: 'పాత లిస్ట్. డిస్ట్రిబ్యూటర్‌ను తాజా లిస్ట్ అడగండి.',
  dsAsOf: 'స్టాక్ తేదీ', dsSharedOn: 'పంపిన తేదీ', dsSearch: 'మందు వెతుకు',
  dsAddShort: '+ షార్టేజ్', dsAdded: 'షార్టేజ్ బుక్‌లో చేర్చాం',
  dsIn: 'ఉంది', dsLow: 'తక్కువ', dsOut: 'లేదు', dsUnknown: 'చెప్పలేదు',
  dsPick: 'ఫైల్ ఎంచుకోండి (Excel లేదా CSV)', dsFileBig: 'ఫైల్ 4 MB కంటే పెద్దది',
  dsFileBad: 'Excel (.xlsx) లేదా CSV (.csv) మాత్రమే', dsNoExcel: 'Excel చదవడానికి ఈ యాప్ సిద్ధంగా లేదు. CSV లో సేవ్ చేయండి.',
  dsNoName: 'Product / name కాలమ్ కనబడలేదు', dsLines: 'లైన్లు', dsDupes: 'డూప్లికేట్లు (వదిలేశాం)',
  dsBadLines: 'సరిగా లేని లైన్లు', dsAsOfLabel: 'ఈ లిస్ట్ తేదీ', dsPublish: 'పంపు', dsPublished: 'లిస్ట్ పంపాం',
  dsConfirmPublish: 'లిస్ట్ పంపాలా? అనుమతి ఉన్న షాపులు దీన్ని చూస్తారు.',
  dsShops: 'స్టాక్ చూడగల షాపులు', dsMyShops: 'నా షాపులు', dsOther: 'వేరే షాప్', dsShopHint: 'షాప్ కోడ్ లేదా మొబైల్ నంబర్', dsShare: 'షేర్ చెయ్యి',
  dsShared: 'షేర్ చేశాం', dsStop: 'ఆపు', dsStopped: 'ఆపేశాం', dsConfirmStop: 'ఈ షాపుతో షేరింగ్ ఆపాలా?',
  dsOwnerOnly: 'స్టాక్ పంపడానికి యజమాని లేదా అనుమతి ఉన్న వ్యక్తి మాత్రమే', dsNotDist: 'ఇది డిస్ట్రిబ్యూటర్ షాప్ కాదు',
  dsCsvHelp: 'కాలమ్‌లు: Product, Strength, Pack, Qty, Status (Rate ఐచ్ఛికం; నా QR లో ధరలు ఆన్ చేస్తేనే షాపులకు కనబడుతుంది)',
}, en: {
  dsLine: 'Line', h_distMenu: 'Distributor menu', h_myQr: 'My QR', h_distOrders: 'Orders received',
  dsDownload: 'Download stock as Excel', dsFromApp: 'Share from my app stock', dsFromAppName: 'App stock',
  dsExpiredLeft: 'expired batches left out', dsNoAppStock: 'No stock in the app yet', dsOr: 'or pick a file',
  h_distStock: 'Distributor stock', h_distShare: 'Share my stock list',
  dsNote: 'Distributors send a list once a day. This is not live stock.',
  dsEmpty: 'No distributor has shared stock with you yet.',
  dsOutdated: 'Old list. Ask the distributor for today’s list.',
  dsAsOf: 'Stock as of', dsSharedOn: 'Shared on', dsSearch: 'Search medicine',
  dsAddShort: '+ Shortage', dsAdded: 'Added to shortage book',
  dsIn: 'In stock', dsLow: 'Low', dsOut: 'Out', dsUnknown: 'Not stated',
  dsPick: 'Choose a file (Excel or CSV)', dsFileBig: 'File is bigger than 4 MB',
  dsFileBad: 'Only Excel (.xlsx) or CSV (.csv)', dsNoExcel: 'Excel reading is not ready in this app. Save the file as CSV.',
  dsNoName: 'No Product / name column found', dsLines: 'lines', dsDupes: 'duplicates (skipped)',
  dsBadLines: 'lines with problems', dsAsOfLabel: 'Date of this list', dsPublish: 'Publish', dsPublished: 'List published',
  dsConfirmPublish: 'Publish this list? Shops with access will see it.',
  dsShops: 'Shops that can see my stock', dsMyShops: 'My own shops', dsOther: 'Another shop', dsShopHint: 'Shop code or mobile number', dsShare: 'Share',
  dsShared: 'Shared', dsStop: 'Stop', dsStopped: 'Stopped', dsConfirmStop: 'Stop sharing with this shop?',
  dsOwnerOnly: 'Only the owner or a staff member who can operate may publish', dsNotDist: 'This is not a distributor shop',
  dsCsvHelp: 'Columns: Product, Strength, Pack, Qty, Status (Rate optional; shops see it only if you turn on prices in My QR)',
} };

// ---------------------------------------------------------------------------
// The distributor QR menu is its own light page (menu.html). These open it for the shop on
// screen, and bring a person back to it after they signed in or registered here.
// ---------------------------------------------------------------------------
function openMenuPage(my) {
  localStorage.setItem('bharose_lang', lang);
  location.href = `menu.html?${my ? `my=${my}&` : ''}b=${encodeURIComponent(state.selected)}`;
}
function menuTiles(b) {
  const one = (my, icon, key) => `<button class="tile" type="button" data-menu="${my}"><span class="ti" aria-hidden="true">${icon}</span><b>${esc(t(key))}</b></button>`;
  return b.business_type === 'distributor' ? one('qr', '🔳', 'h_myQr') + one('orders', '📥', 'h_distOrders') : b.business_type === 'pharmacy' ? one('', '🔳', 'h_distMenu') : '';
}
function wireMenuTiles() { app.querySelectorAll('[data-menu]').forEach((el) => el.addEventListener('click', () => openMenuPage(el.dataset.menu))); }
// True when it leaves for the menu. Kept for a day: email sign-up needs a confirmation first.
function menuReturn() {
  let k = null;
  try { k = JSON.parse(localStorage.getItem('bhMenuBack') || 'null'); } catch (_) { /* not ours */ }
  if (!k) return false;
  const ok = Date.now() - k.at < 24 * 3600 * 1000 && /^(\?d=[0-9a-f]{32}|\?my=(qr|orders))?$/.test(k.q);
  if (ok && !(state.memberships || []).some((m) => ['pharmacy', 'distributor'].includes(m.business.business_type) && canBill(m.business))) return false;
  localStorage.removeItem('bhMenuBack');
  if (ok) location.replace(`menu.html${k.q}`);
  return ok;
}

const DS_MAX_BYTES = 4 * 1024 * 1024;
const dsState = { preview: null, msg: '', err: '' };

function dsAvail(a) { return t({ in: 'dsIn', low: 'dsLow', out: 'dsOut', unknown: 'dsUnknown' }[a] || 'dsUnknown'); }
function dsChip(a) {
  const cls = a === 'in' ? 'b-approved' : a === 'low' ? 'b-pending' : a === 'out' ? 'b-suspended' : '';
  return `<span class="badge ${cls}">${esc(dsAvail(a))}</span>`;
}
function dsDateLabel(iso) { return iso ? iso.split('-').reverse().join('-') : '—'; }

// Read an Excel or CSV file into a table (array of rows). Throws a message key on failure.
async function dsReadFile(file) {
  if (file.size > DS_MAX_BYTES) throw new Error('dsFileBig');
  const name = file.name.toLowerCase();
  if (/\.(csv|txt)$/.test(name)) {
    return { table: DistStock.parseCsv(await file.text()), source: 'csv' };
  }
  if (/\.xlsx$/.test(name)) {
    if (!window.XLSX) throw new Error('dsNoExcel');
    const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    return { table: XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' }), source: 'excel' };
  }
  throw new Error('dsFileBad');
}

// The shop's own stock in the app (stock_batches), up to DistStock.MAX_ROWS batches.
// The purchase rate (cost_paise) is asked for only when withCost is true (the owner).
async function dsFetchAppStock(bizId, withCost) {
  const cols = `batch_no,expiry,mrp_paise,stock_units${withCost ? ',cost_paise' : ''},sku:medicine_master(brand_name,pack_label,pack_size)`;
  const all = [];
  for (let from = 0; from < DistStock.MAX_ROWS; from += 1000) {
    const { data, error } = await db.from('stock_batches').select(cols).eq('business_id', bizId).neq('stock_units', 0)
      .order('id', { ascending: true }).range(from, from + 999);
    if (error) return { error };
    all.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return { data: all };
}

// Save the shop's stock on the phone as an .xlsx file. Rates only for the owner.
async function dsDownloadStock(ctx) {
  if (!window.XLSX) { alert(t('dsNoExcel')); return; }
  const owner = isOwner(ctx);
  const { data, error } = await dsFetchAppStock(ctx.b.id, owner);
  if (error) { alert(friendlyError(error)); return; }
  const rows = DistStock.stockSheetRows(data, { withRates: owner });
  if (rows.length < 2) { alert(t('dsNoAppStock')); return; }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Stock');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = `stock-${String(ctx.b.trade_name || 'shop').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'shop'}-${DistStock.istToday()}.xlsx`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

function dsErrText(e) {
  const m = e && e.message;
  return m && /^ds[A-Z]/.test(m) ? t(m) : friendlyError(e);
}

// ---------------------------------------------------------------------------
// Chemist: distributor stock (read only)
// ---------------------------------------------------------------------------
async function renderDistMine() {
  const ctx = hubCtx(); if (!ctx) return;
  app.innerHTML = `${hubHead(t('h_distStock'), 'stockhub')}
    <p class="muted">${esc(t('dsNote'))}</p>
    <input id="dmSearch" placeholder="🔍 ${esc(t('dsSearch'))}" value="${esc(state.dmQuery || '')}">
    <div id="dmList"><p class="muted">${esc(t('loading'))}</p></div>
    ${navBar('stockhub')}`;
  finish();
  const { data, error } = await shopFn('chemistDistributorStock');
  const el = document.getElementById('dmList'); if (!el) return;
  if (error) { el.innerHTML = `<div class="notice error">${esc(friendlyError(error))}</div>`; return; }
  const rows = data || [];
  if (!rows.length) { el.innerHTML = `<p class="muted">${esc(t('dsEmpty'))}</p>`; return; }
  // Group by distributor, keep the server's order.
  const groups = new Map();
  for (const r of rows) {
    if (!groups.has(r.distributor_id)) groups.set(r.distributor_id, { name: r.distributor_name, as_of: r.as_of, shared: r.shared_at, items: [] });
    groups.get(r.distributor_id).items.push(r);
  }
  const draw = () => {
    const q = (document.getElementById('dmSearch').value || '').trim().toLowerCase();
    state.dmQuery = q;
    el.innerHTML = [...groups.values()].map((g) => {
      const f = DistStock.freshness(g.as_of);
      const items = g.items.filter((i) => !q || `${i.name} ${i.strength || ''} ${i.pack || ''}`.toLowerCase().includes(q));
      return `<div class="card" style="margin-top:10px">
        <div class="row"><b>${esc(g.name)}</b><span class="muted">${esc(t('dsAsOf'))} ${esc(dsDateLabel(g.as_of))} · ${esc(f.label)}</span></div>
        ${f.outdated ? `<div class="notice warn">${esc(t('dsOutdated'))}</div>` : ''}
        <small class="muted">${esc(t('dsSharedOn'))} ${esc(dateIST(g.shared))}</small>
        ${items.map((i) => `<div class="li"><div>${esc(i.name)}<small>${esc([i.strength, i.pack].filter(Boolean).join(' · '))}</small></div>
          <div class="row" style="flex:0 0 auto;align-items:center">${dsChip(i.availability)}
          <button type="button" class="linkbtn" data-dshort="${esc(i.name)}" data-dsstr="${esc([i.strength, i.pack].filter(Boolean).join(' '))}">${esc(t('dsAddShort'))}</button></div></div>`).join('')
          || `<p class="muted">${esc(t('nothing'))}</p>`}
      </div>`;
    }).join('');
    el.querySelectorAll('[data-dshort]').forEach((b) => b.addEventListener('click', async () => {
      const name = b.dataset.dshort, str = b.dataset.dsstr;
      const { error: e } = await shopFn('addShortage', { name: str ? `${name} ${str}` : name, qty: 1, source: 'manual' });
      b.outerHTML = e ? `<span class="warn-text">${esc(friendlyError(e))}</span>` : `<span class="in">✓ ${esc(t('dsAdded'))}</span>`;
    }));
  };
  document.getElementById('dmSearch').addEventListener('input', draw);
  draw();
}

// ---------------------------------------------------------------------------
// Distributor: share a list and choose the shops that see it
// ---------------------------------------------------------------------------
async function renderDistShare() {
  const ctx = hubCtx(); if (!ctx) return;
  if (ctx.b.business_type !== 'distributor') {
    app.innerHTML = `${hubHead(t('h_distShare'), 'stockhub')}<div class="notice warn">${esc(t('dsNotDist'))}</div>${navBar('stockhub')}`;
    return finish();
  }
  const canPublish = canBill(ctx.b);
  const p = dsState.preview;
  // Pilot: the same login often owns test chemist shops too; share with them in one tap.
  const ownShops = (state.memberships || []).filter((m) => m.role === 'owner' && m.business.business_type === 'pharmacy' && ['approved', 'trial'].includes(m.business.status));
  app.innerHTML = `${hubHead(t('h_distShare'), 'stockhub')}
    <p class="muted">${esc(t('dsNote'))}</p>
    ${dsState.msg ? `<div class="notice good">${esc(dsState.msg)}</div>` : ''}
    ${dsState.err ? `<div class="notice error">${esc(dsState.err)}</div>` : ''}
    ${!canPublish ? `<div class="notice warn">${esc(t('dsOwnerOnly'))}</div>` : `
    <div class="card">
      <button type="button" class="btn" id="dsFromApp">${esc(t('dsFromApp'))}</button>
      <label for="dsFile">${esc(t('dsOr'))}</label>
      <input id="dsFile" type="file" accept=".xlsx,.csv,.txt">
      <small class="muted">${esc(t('dsCsvHelp'))}</small>
      <div id="dsPreview">${p ? dsPreviewHtml(p) : ''}</div>
      <button type="button" class="btn secondary" id="dsXlsx" style="margin-top:10px">⬇ ${esc(t('dsDownload'))}</button>
    </div>`}
    <div class="card" style="margin-top:12px">
      <b>${esc(t('dsShops'))}</b>
      ${canPublish && ownShops.length ? `<p class="muted" style="margin:8px 0 4px">${esc(t('dsMyShops'))}</p>${ownShops.map((m) => `<div class="li"><div>${esc(m.business.trade_name)}</div><button type="button" class="linkbtn" data-dsown="${esc(m.business.id)}">${esc(t('dsShare'))}</button></div>`).join('')}<p class="muted" style="margin:8px 0 4px">${esc(t('dsOther'))}</p>` : ''}
      <div class="row"><input id="dsCode" placeholder="${esc(t('dsShopHint'))}" style="flex:1"><button type="button" class="btn" id="dsShareBtn" style="width:auto">${esc(t('dsShare'))}</button></div>
      <div id="dsGrants"><p class="muted">${esc(t('loading'))}</p></div>
    </div>
    ${navBar('stockhub')}`;
  finish();
  if (canPublish) wireDistUpload(ctx);
  app.querySelector('#dsShareBtn').addEventListener('click', async () => {
    const code = app.querySelector('#dsCode').value.trim();
    if (!code) return;
    const { data, error } = await shopFn('grantChemist', { code });
    dsState.err = error ? friendlyError(error) : ''; dsState.msg = error ? '' : `${t('dsShared')}: ${data}`;
    renderDistShare();
  });
  app.querySelectorAll('[data-dsown]').forEach((b) => b.addEventListener('click', async () => {
    const { data: n, error: e } = await shopFn('grantOwnShop', { chemistId: b.dataset.dsown });
    dsState.err = e ? friendlyError(e) : ''; dsState.msg = e ? '' : `${t('dsShared')}: ${n}`;
    renderDistShare();
  }));
  const { data, error } = await shopFn('distributorGrants');
  const el = document.getElementById('dsGrants'); if (!el) return;
  if (error) { el.innerHTML = `<div class="notice error">${esc(friendlyError(error))}</div>`; return; }
  el.innerHTML = (data || []).map((g) => `<div class="li"><div>${esc(g.chemist_name)}<small>${esc(dateIST(g.granted_at))}</small></div>
    ${g.revoked_at ? `<span class="muted">${esc(t('dsStopped'))}</span>` : canPublish ? `<button type="button" class="linkbtn" data-dsstop="${esc(g.chemist_id)}">${esc(t('dsStop'))}</button>` : ''}</div>`).join('')
    || `<p class="muted">${esc(t('nothing'))}</p>`;
  el.querySelectorAll('[data-dsstop]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm(t('dsConfirmStop'))) return;
    const { error: e } = await shopFn('revokeChemist', { chemistId: b.dataset.dsstop });
    dsState.err = e ? friendlyError(e) : ''; dsState.msg = e ? '' : t('dsStopped');
    renderDistShare();
  }));
}

function dsPreviewHtml(p) {
  const tot = p.totals;
  const errs = p.errors.slice(0, 8).map((e) => `<li>${esc(t('dsLine'))} ${esc(e.line)}: ${esc(e.message === 'no_name' ? t('dsNoName') : e.message)}</li>`).join('');
  return `<p><b>${esc(p.fileName)}</b> · ${esc(tot.lines)} ${esc(t('dsLines'))} · ${esc(tot.in)} ${esc(t('dsIn'))} · ${esc(tot.low)} ${esc(t('dsLow'))} · ${esc(tot.out)} ${esc(t('dsOut'))}</p>
    ${p.duplicates.length ? `<p class="muted">${esc(p.duplicates.length)} ${esc(t('dsDupes'))}</p>` : ''}
    ${p.skipped && p.skipped.expired ? `<p class="muted">${esc(p.skipped.expired)} ${esc(t('dsExpiredLeft'))}</p>` : ''}
    ${p.errors.length ? `<p class="warn-text">${esc(p.errors.length)} ${esc(t('dsBadLines'))}</p><ul>${errs}</ul>` : ''}
    <table class="tbl"><thead><tr><th>Product</th><th>Strength</th><th>Pack</th><th>Batch</th><th>Qty</th><th>Status</th></tr></thead><tbody>
      ${p.items.slice(0, 15).map((i) => `<tr><td>${esc(i.name)}</td><td>${esc(i.strength)}</td><td>${esc(i.pack)}</td><td>${esc(i.batch || '')}</td><td>${esc(i.qty ?? '')}</td><td>${esc(dsAvail(i.availability))}</td></tr>`).join('')}
    </tbody></table>
    ${p.items.length > 15 ? `<small class="muted">… ${esc(p.items.length - 15)}</small>` : ''}
    <label for="dsAsOfInput">${esc(t('dsAsOfLabel'))}</label>
    <input id="dsAsOfInput" type="date" value="${esc(p.asOf)}" max="${esc(DistStock.istToday())}">
    <button type="button" class="btn" id="dsPublishBtn">${esc(t('dsPublish'))} · ${esc(p.items.length)}</button>`;
}

function wireDistUpload(ctx) {
  app.querySelector('#dsXlsx').addEventListener('click', () => dsDownloadStock(ctx));
  // Today's list straight from the stock kept in the app: no file. Sent as source 'api'
  // (software, not a file), the same path later desktop sync will use. No rates are sent.
  app.querySelector('#dsFromApp').addEventListener('click', async () => {
    dsState.err = ''; dsState.msg = '';
    const { data, error } = await dsFetchAppStock(ctx.b.id, false);
    if (error) { dsState.preview = null; dsState.err = friendlyError(error); return renderDistShare(); }
    const r = DistStock.fromAppStock(data);
    if (!r.items.length) { dsState.preview = null; dsState.err = t('dsNoAppStock'); return renderDistShare(); }
    dsState.preview = { ...r, fileName: t('dsFromAppName'), source: 'api', asOf: DistStock.istToday() };
    renderDistShare();
  });
  const input = app.querySelector('#dsFile');
  input.addEventListener('change', async () => {
    const file = input.files[0]; if (!file) return;
    dsState.err = ''; dsState.msg = '';
    try {
      const { table, source } = await dsReadFile(file);
      const r = DistStock.toItems(table);
      if (r.errors.length && r.errors[0].message === 'no_name_column') throw new Error('dsNoName');
      dsState.preview = { ...r, fileName: file.name, source, asOf: DistStock.istToday() };
    } catch (e) {
      dsState.preview = null; dsState.err = dsErrText(e);
    }
    renderDistShare();
  });
  const pub = app.querySelector('#dsPublishBtn');
  if (!pub) return;
  pub.addEventListener('click', async () => {
    const p = dsState.preview; if (!p) return;
    const asOf = app.querySelector('#dsAsOfInput').value || p.asOf;
    if (!confirm(t('dsConfirmPublish'))) return;
    const items = p.items.map((i) => ({ name: i.name, strength: i.strength, pack: i.pack, batch: i.batch, qty: i.qty, availability: i.availability, rate_paise: i.rate_paise, sku_key: i.sku_key }));
    const { error } = await shopFn('publishDistributorStock', { asOf, source: p.source, fileName: p.fileName, items }, ctx.b.id);
    if (error) { dsState.err = friendlyError(error); renderDistShare(); return; }
    dsState.preview = null; dsState.err = ''; dsState.msg = `${t('dsPublished')} · ${items.length}`;
    renderDistShare();
  });
}
