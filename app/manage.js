'use strict';
/* Alerts (expiry, special products, non-moving), stock count, stock & sales summary,
 * staff attendance + salary. Works in both app modes:
 *   full  = billing + stock,   stock = purchase entry, stock, alerts, summary (no billing).
 * Loaded after billing.js; uses globals from index.html and billing.js at call time. */

const MANAGE_TEXT = {
  te: {
    alerts: 'అలర్ట్స్', summary: 'స్టాక్ & అమ్మకాల లెక్క', staffSalary: 'స్టాఫ్ హాజరు & జీతం', settings: 'సెట్టింగ్‌లు',
    modeFull: 'బిల్లింగ్ + స్టాక్ (పూర్తి)', modeStock: 'స్టాక్ + అలర్ట్స్ మాత్రమే (బిల్లింగ్ లేకుండా)', modeLabel: 'యాప్ ఎలా వాడతారు?',
    modeStockHint: 'కొనుగోలు ఎంట్రీ, స్టాక్, expiry / ప్రత్యేక / కదలని మందుల అలర్ట్స్, అమ్మకాల లెక్క. బిల్లులు ఇక్కడ వేయరు.',
    modeSaved: 'యాప్ విధానం మార్చబడింది', billingOff: 'ఈ షాప్ "స్టాక్ మాత్రమే" విధానంలో ఉంది. బిల్లింగ్ కావాలంటే సెట్టింగ్‌లలో మార్చండి.',
    tabExpiry: 'Expiry', tabSpecial: 'ప్రత్యేక', tabNonMoving: 'కదలని', within: 'లోపు', days: 'రోజులు',
    noAlerts: 'అలర్ట్స్ ఏమీ లేవు. 👍', expiredOn: 'Expiry అయింది', expiresIn: 'Expiry కి', daysLeft: 'రోజులు మిగిలి',
    noMoveSince: 'చివరి కదలిక', neverMoved: 'కొన్నప్పటి నుండి ఒక్కటీ పోలేదు', lowStock: 'కనీసం కంటే తక్కువ', minimum: 'కనీసం',
    addSpecial: '+ ప్రత్యేక మందు చేర్చండి', specialHint: 'మీరు ఎప్పుడూ గమనించాల్సిన మందులు: ఫ్రిజ్ మందులు, ఖరీదైనవి, రెగ్యులర్ కస్టమర్ల మందులు, H1.',
    minPacks: 'కనీస స్టాక్ (ప్యాక్‌లు)', note: 'నోట్', save: 'సేవ్', removeSpecial: 'తీసివేయి', specialSaved: 'ప్రత్యేక మందు సేవ్ అయింది',
    stockNow: 'ఇప్పుడు స్టాక్', count: '✎ స్టాక్ లెక్క', countedPacks: 'లెక్కించిన ప్యాక్‌లు', countedLoose: '+ విడి', why: 'కారణం',
    r_adjustment: 'షెల్ఫ్‌లో లెక్కించాను', r_sale: 'బయట అమ్మాను', r_expiry: 'Expiry / పాడైంది', r_purchase_return: 'డిస్ట్రిబ్యూటర్‌కు తిరిగిచ్చాను',
    countSaved: 'స్టాక్ సరిచేయబడింది', thisMonth: 'ఈ నెల', lastMonth: 'గత నెల', last3: 'గత 3 నెలలు', custom: 'తేదీలు', from: 'నుండి', to: 'వరకు', show: 'చూపించు',
    formula: 'మొదటి స్టాక్ + కొనుగోళ్లు − చివరి స్టాక్ = అమ్మకాలు', s_purchase: 'కొనుగోళ్లు', s_sales: 'అమ్మకాలు (అంచనా)', s_closing: 'చివరి స్టాక్', s_excess: 'అధిక స్టాక్',
    s_billed: 'అందులో యాప్‌లో బిల్లు వేసినవి', atCost: 'కొనుగోలు ధరకు', atMrp: 'MRP విలువ', margin: 'అంచనా లాభం', medicines: 'మందులు',
    opening: 'మొదటి స్టాక్', bought: 'కొన్నవి', closing: 'చివరి స్టాక్', sold: 'అమ్మినవి', nextMonth: 'వచ్చే నెల అంచనా', order: 'ఆర్డర్ చేయండి',
    excessTag: 'అధికం', noSale90: '90 రోజుల్లో అమ్మకం లేదు', coverDays: 'రోజులకు సరిపడా', all: 'అన్నీ', toOrder: 'ఆర్డర్ చేయాల్సినవి',
    noData: 'ఈ కాలానికి స్టాక్ కదలికలు లేవు.', downloadCsv: 'Excel (CSV) డౌన్‌లోడ్', costMissing: 'కొనుగోలు ధర ఇవ్వని మందులకు విలువ 0 గా చూపిస్తుంది.',
    sumLine1: 'ఈ కాలంలో {n} రకాల మందులు కొన్నారు, విలువ {v}.', sumLine2: 'అమ్మకాలు సుమారు {v} (MRP) — కొనుగోలు ధరకు {c}.',
    sumLine3: 'ఇప్పుడు షాప్‌లో {v} విలువ స్టాక్ ఉంది (కొనుగోలు ధరకు).', sumLine4: '{n} మందులు 3 నెలల అమ్మకానికి మించి ఉన్నాయి — {v} విలువ.',
    staffTitle: 'స్టాఫ్ హాజరు & జీతం', month: 'నెల', workingDays: 'పని రోజులు', present: 'హాజరు రోజులు', paidLeave: 'జీతంతో సెలవు',
    additions: 'కలపడం (బోనస్/OT) ₹', deductions: 'తగ్గింపు (అడ్వాన్స్) ₹', perDay: 'రోజు జీతం', earned: 'సంపాదన', net: 'చేతికి', totalNet: 'ఈ నెల మొత్తం జీతాలు',
    addStaff: '+ స్టాఫ్ చేర్చండి', staffName: 'పేరు', staffRole: 'పని', monthlySalary: 'నెల జీతం ₹', saveMonth: 'ఈ నెల హాజరు సేవ్ చేయి', monthSaved: 'హాజరు, జీతం సేవ్ అయ్యాయి',
    pasteTitle: 'రిజిస్టర్ / వేరే సిస్టమ్ నుండి అతికించండి', pasteHint: 'పేరు, హాజరు, సెలవు, బోనస్, అడ్వాన్స్',
    fill: 'నింపండి', notMatched: 'ఈ పేర్లు స్టాఫ్ జాబితాలో లేవు:', badLines: 'అర్థం కాని లైన్లు:', payslip: 'జీతం స్లిప్', markPaid: 'చెల్లించాను', paid: 'చెల్లించారు',
    noStaff: 'ఇంకా స్టాఫ్ చేర్చలేదు.', inactive: 'పని మానేశారు', sundaysNote: 'ఈ నెలలో రోజులు − ఆదివారాలు', ownerOnly: 'జీతాలు యజమానికి మాత్రమే కనిపిస్తాయి.',
    source: 'హాజరు ఎక్కడి నుండి', src_register: 'రిజిస్టర్ బుక్', src_other_system: 'వేరే సిస్టమ్', src_manual: 'నేరుగా',
  },
  en: {
    alerts: 'Alerts', summary: 'Stock & sales summary', staffSalary: 'Staff attendance & salary', settings: 'Settings',
    modeFull: 'Billing + stock (full)', modeStock: 'Stock + alerts only (no billing)', modeLabel: 'How will you use the app?',
    modeStockHint: 'Purchase entry, stock, expiry / special / non-moving alerts, sales summary. No bills are made here.',
    modeSaved: 'App mode changed', billingOff: 'This shop uses "stock only". Turn billing on in Settings.',
    tabExpiry: 'Expiry', tabSpecial: 'Special', tabNonMoving: 'Non-moving', within: 'within', days: 'days',
    noAlerts: 'No alerts. 👍', expiredOn: 'Expired', expiresIn: 'Expires in', daysLeft: 'days left',
    noMoveSince: 'Last movement', neverMoved: 'Nothing went out since purchase', lowStock: 'Below minimum', minimum: 'Minimum',
    addSpecial: '+ Add a special product', specialHint: 'Products you always watch: fridge items, costly ones, regular customers\' medicines, H1.',
    minPacks: 'Minimum stock (packs)', note: 'Note', save: 'Save', removeSpecial: 'Remove', specialSaved: 'Special product saved',
    stockNow: 'In stock', count: '✎ Count stock', countedPacks: 'Counted packs', countedLoose: '+ loose', why: 'Reason',
    r_adjustment: 'Counted on the shelf', r_sale: 'Sold outside the app', r_expiry: 'Expired / damaged', r_purchase_return: 'Returned to distributor',
    countSaved: 'Stock corrected', thisMonth: 'This month', lastMonth: 'Last month', last3: 'Last 3 months', custom: 'Dates', from: 'From', to: 'To', show: 'Show',
    formula: 'Opening stock + Purchases − Closing stock = Sales', s_purchase: 'Purchases', s_sales: 'Sales (estimated)', s_closing: 'Closing stock', s_excess: 'Excess stock',
    s_billed: 'of which billed in the app', atCost: 'at cost', atMrp: 'MRP value', margin: 'Estimated profit', medicines: 'medicines',
    opening: 'Opening', bought: 'Bought', closing: 'Closing', sold: 'Sold', nextMonth: 'Next month (est.)', order: 'Order',
    excessTag: 'Excess', noSale90: 'No sale in 90 days', coverDays: 'days of stock', all: 'All', toOrder: 'To order',
    noData: 'No stock movement in this period.', downloadCsv: 'Download Excel (CSV)', costMissing: 'Medicines without a purchase rate show 0 value.',
    sumLine1: 'You bought {n} medicines in this period, worth {v}.', sumLine2: 'Sales were about {v} (MRP) — {c} at cost.',
    sumLine3: 'The shop now holds stock worth {v} (at cost).', sumLine4: '{n} medicines have more than 3 months of stock — worth {v}.',
    staffTitle: 'Staff attendance & salary', month: 'Month', workingDays: 'Working days', present: 'Days present', paidLeave: 'Paid leave',
    additions: 'Add (bonus/OT) ₹', deductions: 'Deduct (advance) ₹', perDay: 'Per day', earned: 'Earned', net: 'Net pay', totalNet: 'Total salaries this month',
    addStaff: '+ Add staff', staffName: 'Name', staffRole: 'Work', monthlySalary: 'Monthly salary ₹', saveMonth: 'Save this month', monthSaved: 'Attendance and salary saved',
    pasteTitle: 'Paste from the register / another system', pasteHint: 'name, present, leave, bonus, advance',
    fill: 'Fill in', notMatched: 'Not in the staff list:', badLines: 'Lines not understood:', payslip: 'Payslip', markPaid: 'Mark paid', paid: 'Paid',
    noStaff: 'No staff added yet.', inactive: 'Left', sundaysNote: 'days in month − Sundays', ownerOnly: 'Salaries are visible to the owner only.',
    source: 'Attendance from', src_register: 'Register book', src_other_system: 'Another system', src_manual: 'Typed here',
  },
};

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
function fmt(s, vals) { return String(s).replace(/\{(\w+)\}/g, (_, k) => vals[k]); }
function packsOf(units, pack) { return packsLabel(units, pack || 1); }
function shopDay(offsetDays = 0) { return new Date(Date.now() + 330 * 60000 + offsetDays * 86400000).toISOString().slice(0, 10); }
function monthStart(iso) { return `${iso.slice(0, 7)}-01`; }
function monthEnd(iso) { const [y, m] = iso.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); }
function addMonths(iso, n) { const [y, m] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10); }
function daysBetween(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 86400000); }
function isOwner(ctx) { return ctx && ctx.m.role === 'owner'; }
function downloadCsv(name, rows) {
  const csv = rows.map((r) => r.map((c) => { const s = String(c ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// ---------------------------------------------------------------------------
// Alerts
// ---------------------------------------------------------------------------
async function renderAlerts() {
  const ctx = bizCtx();
  if (!ctx) { state.view = 'home'; return render(); }
  const a = state.alerts || (state.alerts = { tab: 'expiry', expiryDays: 90, moveDays: 90 });
  app.innerHTML = `
    ${flashHtml()}
    ${backButton('business')}
    <h2>${esc(t('alerts'))}</h2>
    <div class="tabs">
      ${['expiry', 'low', 'excess', 'nonmoving', 'special'].map((k) => `<button type="button" data-atab="${k}" class="${a.tab === k ? 'active' : ''}">${esc(t({ expiry: 'tabExpiry', low: 't_low', excess: 't_excess', special: 'tabSpecial', nonmoving: 'tabNonMoving' }[k]))} <span id="cnt_${k}"></span></button>`).join('')}
    </div>
    ${a.tab === 'expiry' ? `<div class="seg">${[30, 60, 90].map((d) => `<button type="button" data-ed="${d}" class="${a.expiryDays === d ? 'active' : ''}">${d} ${esc(t('days'))}</button>`).join('')}</div>` : ''}
    ${a.tab === 'nonmoving' ? `<div class="seg">${[60, 90, 180].map((d) => `<button type="button" data-md="${d}" class="${a.moveDays === d ? 'active' : ''}">${d} ${esc(t('days'))}</button>`).join('')}</div>` : ''}
    ${a.tab === 'special' ? `<div class="card" id="addSpecialBox"><button type="button" class="linkbtn" id="addSpecialBtn">${esc(t('addSpecial'))}</button></div>` : ''}
    <div id="alertList"><p class="muted">${esc(t('loading'))}</p></div>
    ${navBar('stockhub')}`;
  wireBack();
  wireNav();
  app.querySelectorAll('[data-atab]').forEach((el) => el.addEventListener('click', () => { a.tab = el.dataset.atab; renderAlerts(); }));
  app.querySelectorAll('[data-ed]').forEach((el) => el.addEventListener('click', () => { a.expiryDays = Number(el.dataset.ed); renderAlerts(); }));
  app.querySelectorAll('[data-md]').forEach((el) => el.addEventListener('click', () => { a.moveDays = Number(el.dataset.md); renderAlerts(); }));
  const addBtn = app.querySelector('#addSpecialBtn');
  if (addBtn) addBtn.addEventListener('click', () => openAddSpecial(ctx));

  const [al, watch] = await Promise.all([
    db.rpc('business_alerts', { p_business: ctx.b.id, p_expiry_days: a.expiryDays, p_nonmoving_days: a.moveDays }),
    db.from('business_watch').select('sku_id,min_units,note,sku:medicine_master(brand_name,pack_size,pack_label)').eq('business_id', ctx.b.id),
  ]);
  const list = document.getElementById('alertList');
  if (!list) return;
  if (al.error) { list.innerHTML = `<div class="notice error">${esc(friendlyError(al.error))}</div>`; return; }
  const rows = al.data || [];
  const expiry = rows.filter((r) => r.kind === 'expired' || r.kind === 'near_expiry').sort((x, y) => String(x.expiry).localeCompare(String(y.expiry)));
  const special = rows.filter((r) => r.kind === 'special_low' || r.kind === 'special_expiry');
  const moving = rows.filter((r) => r.kind === 'non_moving');
  const setCnt = (k, n) => { const el = document.getElementById('cnt_' + k); if (el) el.textContent = n ? `(${n})` : ''; };
  setCnt('expiry', expiry.length);
  setCnt('special', special.length);
  setCnt('nonmoving', moving.length);
  const today = shopDay();
  const card = (r, extra) => `
    <div class="card slim">
      <div class="line-top"><b>${esc(r.brand_name)}</b>${extra.badge || ''}</div>
      ${r.batch_no != null ? `<div class="muted">B:${esc(r.batch_no || '-')} · Exp ${esc(mmyy(r.expiry))} · ${esc(t('stockNow'))} ${esc(packsOf(r.stock_units, r.pack_size))}</div>` : ''}
      <div>${extra.line || ''}</div>
    </div>`;
  let html = '';
  if (a.tab === 'low' || a.tab === 'excess') {
    const le = await lowAndExcess(ctx.b.id);
    if (le.error) { list.innerHTML = `<div class="notice error">${esc(friendlyError(le.error))}</div>`; return; }
    setCnt('low', le.low.length);
    setCnt('excess', le.excess.length);
    if (a.tab === 'low') {
      html = le.low.map((r) => `<div class="card slim">
        <div class="line-top"><b>${esc(r.brand_name)}</b><b class="warn">+${r.a.orderPacks}</b></div>
        <div class="muted">${esc(t('stockNow'))} ${esc(packsOf(r.closing_units, r.pack_size))} · 30d ${esc(packsOf(Math.round(r.a.monthly), r.pack_size))}</div>
        <button type="button" class="linkbtn" data-short="${esc(r.sku_id)}">${esc(t('toShortage'))} →</button>
      </div>`).join('');
    } else {
      html = le.excess.map((r) => `<div class="card slim">
        <div class="line-top"><b>${esc(r.brand_name)}</b><b class="out">${r.a.cover === null ? '∞' : r.a.cover + ' ' + esc(t('days'))}</b></div>
        <div class="muted">${esc(t('stockNow'))} ${esc(packsOf(r.closing_units, r.pack_size))} · 30d ${esc(packsOf(Math.round(r.a.monthly), r.pack_size))}</div>
      </div>`).join('');
    }
    list.innerHTML = html || `<p class="muted">${esc(t('noAlerts'))}</p>`;
    list.querySelectorAll('[data-short]').forEach((el) => el.addEventListener('click', async () => {
      const r = le.low.find((x) => x.sku_id === el.dataset.short);
      const { error } = await shopFn('addShortage', { skuId: r.sku_id, name: r.brand_name, qty: r.a.orderPacks, source: 'low' });
      el.outerHTML = error ? `<span class="warn-text">${esc(friendlyError(error))}</span>` : `<span class="in">✓ ${esc(t('addedShort'))}</span>`;
    }));
    return;
  }
  if (a.tab === 'expiry') {
    html = expiry.map((r) => {
      const left = daysBetween(today, r.expiry);
      return card(r, {
        badge: left < 0 ? `<span class="badge b-rejected">${esc(t('expiredOn'))}</span>` : `<span class="badge b-pending">${left} ${esc(t('daysLeft'))}</span>`,
        line: left < 0 ? `<span class="warn-text">${esc(t('r_expiry'))} → ${esc(t('count'))}</span>` : '',
      });
    }).join('');
  } else if (a.tab === 'nonmoving') {
    html = moving.map((r) => card(r, {
      badge: `<span class="badge b-suspended">${esc(t('tabNonMoving'))}</span>`,
      line: `<span class="muted">${r.last_out ? `${esc(t('noMoveSince'))}: ${esc(dateIST(r.last_out))}` : `${esc(t('neverMoved'))} (${esc(dateIST(r.received_at))})`}</span>`,
    })).join('');
  } else {
    const w = watch.data || [];
    html = w.map((x) => {
      const alertsFor = special.filter((r) => r.sku_id === x.sku_id);
      const low = alertsFor.find((r) => r.kind === 'special_low');
      const exp = alertsFor.filter((r) => r.kind === 'special_expiry');
      const pack = x.sku ? x.sku.pack_size : 1;
      return `<div class="card slim">
        <div class="line-top"><b>⭐ ${esc(x.sku ? x.sku.brand_name : '-')}</b>
          ${low ? `<span class="badge b-rejected">${esc(t('lowStock'))}</span>` : exp.length ? `<span class="badge b-pending">${esc(t('tabExpiry'))}</span>` : '<span class="badge b-approved">✓</span>'}</div>
        <div class="muted">${x.min_units != null ? `${esc(t('minimum'))}: ${esc(packsOf(x.min_units, pack))}` : ''}${low ? ` · ${esc(t('stockNow'))}: ${esc(packsOf(low.stock_units, pack))}` : ''}${x.note ? ` · ${esc(x.note)}` : ''}</div>
        ${exp.map((r) => `<div class="warn-text">B:${esc(r.batch_no || '-')} · Exp ${esc(mmyy(r.expiry))} · ${esc(packsOf(r.stock_units, pack))}</div>`).join('')}
        <button type="button" class="linkbtn" data-unwatch="${esc(x.sku_id)}">${esc(t('removeSpecial'))}</button>
      </div>`;
    }).join('');
  }
  list.innerHTML = html || `<p class="muted">${esc(t('noAlerts'))}</p>`;
  list.querySelectorAll('[data-unwatch]').forEach((el) => el.addEventListener('click', async () => {
    const { error } = await db.from('business_watch').delete().eq('business_id', ctx.b.id).eq('sku_id', el.dataset.unwatch);
    if (error) { state.flash = { kind: 'error', text: friendlyError(error) }; }
    renderAlerts();
  }));
}

function openAddSpecial(ctx) {
  const box = app.querySelector('#addSpecialBox');
  box.innerHTML = '<div id="spSearch"></div><div id="spForm"></div>';
  const search = mountSearch(box.querySelector('#spSearch'), {
    withStock: true,
    businessId: ctx.b.id,
    onPick: (sku) => {
      box.querySelector('#spForm').innerHTML = `
        <h3>⭐ ${esc(sku.brand_name)} <span class="muted">${esc(sku.pack_label)}</span></h3>
        <div class="row">
          <div><label for="spMin">${esc(t('minPacks'))} <span class="opt">${esc(t('optional'))}</span></label><input id="spMin" inputmode="numeric"></div>
          <div><label for="spNote">${esc(t('note'))} <span class="opt">${esc(t('optional'))}</span></label><input id="spNote" maxlength="120"></div>
        </div>
        <div class="err" id="spErr"></div>
        <button class="btn" type="button" id="spSave">${esc(t('save'))}</button>`;
      box.querySelector('#spSave').addEventListener('click', async () => {
        const minText = box.querySelector('#spMin').value.trim();
        const min = minText === '' ? null : Number(minText);
        if (min !== null && !(Number.isInteger(min) && min >= 0)) { box.querySelector('#spErr').textContent = t('badPacks'); return; }
        const row = { business_id: ctx.b.id, sku_id: sku.id, min_units: min === null ? null : min * sku.pack_size, note: box.querySelector('#spNote').value.trim() || null };
        const { error } = await db.from('business_watch').insert(row);
        if (error && error.code === '23505') {
          const u = await db.from('business_watch').update({ min_units: row.min_units, note: row.note }).eq('business_id', ctx.b.id).eq('sku_id', sku.id);
          if (u.error) { box.querySelector('#spErr').textContent = friendlyError(u.error); return; }
        } else if (error) { box.querySelector('#spErr').textContent = friendlyError(error); return; }
        state.flash = { kind: 'good', text: `${t('specialSaved')} ✓ ${sku.brand_name}` };
        renderAlerts();
      });
    },
  });
  search.focus();
}

// ---------------------------------------------------------------------------
// Stock count (used by the stock list in billing.js)
// ---------------------------------------------------------------------------
function countFormHtml(r) {
  const pack = r.sku ? r.sku.pack_size : 1;
  return `<div class="picker" data-countform="${esc(r.id)}">
    <div class="row">
      <div><label>${esc(t('countedPacks'))}</label><input data-cp inputmode="numeric" value="${Math.trunc(Math.max(r.stock_units, 0) / pack)}"></div>
      ${pack > 1 ? `<div><label>${esc(t('countedLoose'))}</label><input data-cl inputmode="numeric" value="${Math.max(r.stock_units, 0) % pack}"></div>` : ''}
    </div>
    <label>${esc(t('why'))}</label>
    <select data-cr>${['adjustment', 'sale', 'expiry', 'purchase_return'].map((k) => `<option value="${k}">${esc(t('r_' + k))}</option>`).join('')}</select>
    <div class="err" data-ce></div>
    <button class="btn" type="button" data-cs>${esc(t('save'))}</button>
  </div>`;
}
function wireCountForms(container, rowsById, businessId, onDone) {
  container.querySelectorAll('[data-count]').forEach((btn) => btn.addEventListener('click', () => {
    const r = rowsById[btn.dataset.count];
    const host = btn.closest('.card');
    if (host.querySelector('[data-countform]')) return;
    host.insertAdjacentHTML('beforeend', countFormHtml(r));
    const f = host.querySelector('[data-countform]');
    f.querySelector('[data-cs]').addEventListener('click', async () => {
      const pack = r.sku ? r.sku.pack_size : 1;
      const p = Number(f.querySelector('[data-cp]').value || 0);
      const l = Number((f.querySelector('[data-cl]') || { value: 0 }).value || 0);
      if (!Number.isInteger(p) || p < 0 || !Number.isInteger(l) || l < 0) { f.querySelector('[data-ce]').textContent = t('badPacks'); return; }
      const { error } = await db.rpc('adjust_stock', { p_business: businessId, p_batch: r.id, p_counted_units: p * pack + l, p_reason: f.querySelector('[data-cr]').value });
      if (error) { f.querySelector('[data-ce]').textContent = friendlyError(error); return; }
      state.flash = { kind: 'good', text: `${t('countSaved')} ✓ ${r.sku ? r.sku.brand_name : ''}` };
      onDone();
    });
  }));
}

// ---------------------------------------------------------------------------
// Stock & sales summary: Opening + Purchases − Closing = Sales
// ---------------------------------------------------------------------------
function summaryRange(s) {
  const today = shopDay();
  if (s.period === 'this') return [monthStart(today), today];
  if (s.period === 'last') { const f = addMonths(monthStart(today), -1); return [f, monthEnd(f)]; }
  if (s.period === 'last3') return [addMonths(monthStart(today), -3), monthEnd(addMonths(monthStart(today), -1))];
  return [s.from || monthStart(today), s.to || today];
}

function analyse(r) { return BharoseFn.stockCover(r); }

async function renderSummary() {
  const ctx = bizCtx();
  if (!ctx) { state.view = 'home'; return render(); }
  const s = state.summary || (state.summary = { period: 'this', tab: 'all' });
  const [from, to] = summaryRange(s);
  app.innerHTML = `
    ${backButton('business')}
    <h2>${esc(t('summary'))}</h2>
    <div class="seg">${['this', 'last', 'last3', 'custom'].map((k) => `<button type="button" data-per="${k}" class="${s.period === k ? 'active' : ''}">${esc(t({ this: 'thisMonth', last: 'lastMonth', last3: 'last3', custom: 'custom' }[k]))}</button>`).join('')}</div>
    ${s.period === 'custom' ? `<div class="row"><div><label for="sFrom">${esc(t('from'))}</label><input id="sFrom" type="date" value="${esc(from)}"></div><div><label for="sTo">${esc(t('to'))}</label><input id="sTo" type="date" value="${esc(to)}"></div></div><button class="btn secondary" type="button" id="sGo">${esc(t('show'))}</button>` : ''}
    <p class="muted">${esc(dateIST(from + 'T00:00:00+05:30'))} → ${esc(dateIST(to + 'T00:00:00+05:30'))}</p>
    <div id="sumBody"><p class="muted">${esc(t('loading'))}</p></div>`;
  wireBack();
  app.querySelectorAll('[data-per]').forEach((el) => el.addEventListener('click', () => { s.period = el.dataset.per; renderSummary(); }));
  const go = app.querySelector('#sGo');
  if (go) go.addEventListener('click', () => { s.from = app.querySelector('#sFrom').value; s.to = app.querySelector('#sTo').value; renderSummary(); });

  const { data, error } = await db.rpc('stock_sales_summary', { p_business: ctx.b.id, p_from: from, p_to: to });
  const body = document.getElementById('sumBody');
  if (!body) return;
  if (error) { body.innerHTML = `<div class="notice error">${esc(friendlyError(error))}</div>`; return; }
  const rows = (data || []).map((r) => ({ ...r, a: analyse(r) }));
  if (!rows.length) { body.innerHTML = `<p class="muted">${esc(t('noData'))}</p>`; return; }
  const sum = (k) => rows.reduce((x, r) => x + Number(r[k] || 0), 0);
  const excessRows = rows.filter((r) => r.a.excess);
  const orderRows = rows.filter((r) => r.a.orderPacks > 0);
  const bought = rows.filter((r) => r.purchased_units > 0).length;
  const soldMrp = sum('sold_mrp_paise');
  const soldCost = sum('sold_cost_paise');
  const billed = rows.reduce((x, r) => x + Math.max(0, r.billed_units), 0);
  const shown = (s.tab === 'excess' ? excessRows : s.tab === 'order' ? orderRows : rows)
    .slice().sort((x, y) => Number(y.sold_mrp_paise) - Number(x.sold_mrp_paise) || Number(y.closing_cost_paise) - Number(x.closing_cost_paise));
  body.innerHTML = `
    <div class="card">
      <div class="notice info">${esc(t('formula'))}</div>
      <p>${esc(fmt(t('sumLine1'), { n: bought, v: rupees(sum('purchased_cost_paise')) }))}</p>
      <p>${esc(fmt(t('sumLine2'), { v: rupees(soldMrp), c: rupees(soldCost) }))}</p>
      <p>${esc(fmt(t('sumLine3'), { v: rupees(sum('closing_cost_paise')) }))}</p>
      ${excessRows.length ? `<p class="warn-text">${esc(fmt(t('sumLine4'), { n: excessRows.length, v: rupees(excessRows.reduce((x, r) => x + Number(r.closing_cost_paise), 0)) }))}</p>` : ''}
      <div class="stats">
        <div class="stat"><b id="sumPurchase">${esc(rupees(sum('purchased_cost_paise')))}</b><span>${esc(t('s_purchase'))} · ${esc(t('atCost'))}</span></div>
        <div class="stat"><b id="sumSales">${esc(rupees(soldMrp))}</b><span>${esc(t('s_sales'))} · ${esc(t('atMrp'))}</span></div>
        <div class="stat"><b id="sumClosing">${esc(rupees(sum('closing_cost_paise')))}</b><span>${esc(t('s_closing'))} · ${esc(t('atCost'))}</span></div>
        <div class="stat"><b>${esc(rupees(soldMrp - soldCost))}</b><span>${esc(t('margin'))}</span></div>
      </div>
      ${billed ? `<p class="muted">${esc(t('s_billed'))}: ${billed} ${esc(t('units'))}</p>` : ''}
    </div>
    <div class="tabs">
      <button type="button" data-stab="all" class="${s.tab === 'all' ? 'active' : ''}">${esc(t('all'))} (${rows.length})</button>
      <button type="button" data-stab="excess" class="${s.tab === 'excess' ? 'active' : ''}">${esc(t('s_excess'))} (${excessRows.length})</button>
      <button type="button" data-stab="order" class="${s.tab === 'order' ? 'active' : ''}">${esc(t('toOrder'))} (${orderRows.length})</button>
    </div>
    ${shown.map((r) => `
      <div class="card slim">
        <div class="line-top"><b>${esc(r.brand_name)}</b>${r.a.excess ? `<span class="badge b-pending">${esc(r.a.noSale ? t('noSale90') : t('excessTag'))}</span>` : ''}</div>
        <div class="muted">${esc(t('opening'))} ${esc(packsOf(r.opening_units, r.pack_size))} + ${esc(t('bought'))} ${esc(packsOf(r.purchased_units, r.pack_size))} − ${esc(t('closing'))} ${esc(packsOf(r.closing_units, r.pack_size))} = <b>${esc(t('sold'))} ${esc(packsOf(r.sold_units, r.pack_size))}</b></div>
        <div>${esc(t('sold'))}: <b>${esc(rupees(r.sold_mrp_paise))}</b> · ${esc(t('closing'))}: ${esc(rupees(r.closing_cost_paise))}${r.a.cover !== null ? ` · ${r.a.cover} ${esc(t('coverDays'))}` : ''}</div>
        <div class="muted">${esc(t('nextMonth'))}: ${esc(packsOf(Math.round(r.a.monthly), r.pack_size))}${r.a.orderPacks ? ` · <b class="warn-text">${esc(t('order'))}: ${r.a.orderPacks}</b>` : ''}</div>
      </div>`).join('') || `<p class="muted">${esc(t('noAlerts'))}</p>`}
    <button class="btn secondary" type="button" id="csvBtn">${esc(t('downloadCsv'))}</button>`;
  body.querySelectorAll('[data-stab]').forEach((el) => el.addEventListener('click', () => { s.tab = el.dataset.stab; renderSummary(); }));
  body.querySelector('#csvBtn').addEventListener('click', () => {
    downloadCsv(`stock-sales-${from}-to-${to}.csv`, [
      ['Medicine', 'Pack size', 'Opening units', 'Purchased units', 'Closing units', 'Sold units', 'Billed units', 'Purchase value (cost)', 'Sales value (MRP)', 'Sales value (cost)', 'Closing value (cost)', 'Closing value (MRP)', 'Next month estimate (units)', 'Days of stock', 'Excess', 'Order packs'],
      ...rows.map((r) => [r.brand_name, r.pack_size, r.opening_units, r.purchased_units, r.closing_units, r.sold_units, r.billed_units,
        (r.purchased_cost_paise / 100).toFixed(2), (r.sold_mrp_paise / 100).toFixed(2), (r.sold_cost_paise / 100).toFixed(2),
        (r.closing_cost_paise / 100).toFixed(2), (r.closing_mrp_paise / 100).toFixed(2), Math.round(r.a.monthly), r.a.cover ?? '', r.a.excess ? 'yes' : '', r.a.orderPacks || '']),
    ]);
  });
}

// ---------------------------------------------------------------------------
// Staff attendance + salary (owner only)
// ---------------------------------------------------------------------------
async function renderStaff() {
  const ctx = bizCtx();
  if (!ctx || !isOwner(ctx)) { state.view = 'business'; return render(); }
  const S = window.Salary;
  const st = state.staff || (state.staff = { month: addMonths(monthStart(shopDay()), -1).slice(0, 7), adding: false });
  const defaultWd = S.daysInMonth(st.month) - S.sundaysInMonth(st.month);
  app.innerHTML = `
    ${flashHtml()}
    ${backButton('business')}
    <h2>${esc(t('staffTitle'))}</h2>
    <div class="card">
      <div class="row">
        <div><label for="stMonth">${esc(t('month'))}</label><input id="stMonth" type="month" value="${esc(st.month)}"></div>
        <div><label for="stWd">${esc(t('workingDays'))}</label><input id="stWd" inputmode="decimal" value="${esc(String(defaultWd))}"></div>
      </div>
      <label for="stSrc">${esc(t('source'))}</label>
      <select id="stSrc">${['register', 'other_system', 'manual'].map((k) => `<option value="${k}">${esc(t('src_' + k))}</option>`).join('')}</select>
    </div>
    <div id="staffBody"><p class="muted">${esc(t('loading'))}</p></div>
    <details class="card"><summary><b>${esc(t('pasteTitle'))}</b></summary>
      <textarea id="pasteBox" rows="5" placeholder="${esc(t('pasteHint'))}"></textarea>
      <div class="err" id="pasteErr"></div>
      <button class="btn secondary" type="button" id="pasteBtn">${esc(t('fill'))}</button>
    </details>
    <div class="card" id="addStaffCard">
      ${st.adding ? `
        <h3>${esc(t('addStaff'))}</h3>
        <label for="nsName">${esc(t('staffName'))}</label><input id="nsName" maxlength="80">
        <div class="row">
          <div><label for="nsSalary">${esc(t('monthlySalary'))}</label><input id="nsSalary" inputmode="decimal"></div>
          <div><label for="nsRole">${esc(t('staffRole'))} <span class="opt">${esc(t('optional'))}</span></label><input id="nsRole" maxlength="40"></div>
        </div>
        <label for="nsPhone">${esc(t('phone'))} <span class="opt">${esc(t('optional'))}</span></label><input id="nsPhone" type="tel" inputmode="numeric" maxlength="16">
        <div class="err" id="nsErr"></div>
        <button class="btn" type="button" id="nsSave">${esc(t('save'))}</button>`
      : `<button type="button" class="linkbtn" id="nsOpen">${esc(t('addStaff'))}</button>`}
    </div>`;
  wireBack();
  const $ = (id) => app.querySelector('#' + id);
  $('stMonth').addEventListener('change', () => { if ($('stMonth').value) { st.month = $('stMonth').value; renderStaff(); } });
  if ($('nsOpen')) $('nsOpen').addEventListener('click', () => { st.adding = true; renderStaff(); });
  if ($('nsSave')) $('nsSave').addEventListener('click', async () => {
    const name = $('nsName').value.trim();
    const salary = parsePaise($('nsSalary').value);
    const phoneRaw = $('nsPhone').value.trim();
    let phone = null;
    if (name.length < 2) { $('nsErr').textContent = t('staffName'); return; }
    if (salary === null) { $('nsErr').textContent = `${t('monthlySalary')}: ${t('badAmount')}`; return; }
    if (phoneRaw) { const p = R.validateIndianMobile(phoneRaw); if (!p.ok) { $('nsErr').textContent = p.message; return; } phone = p.phone; }
    const { error } = await db.from('staff').insert({ business_id: ctx.b.id, name, phone, role_title: $('nsRole').value.trim() || null, monthly_salary_paise: salary });
    if (error) { $('nsErr').textContent = friendlyError(error); return; }
    st.adding = false;
    renderStaff();
  });

  const monthIso = `${st.month}-01`;
  const [staffRes, monthRes] = await Promise.all([
    db.from('staff').select('*').eq('business_id', ctx.b.id).order('name'),
    db.from('salary_months').select('*').eq('business_id', ctx.b.id).eq('month', monthIso),
  ]);
  const body = document.getElementById('staffBody');
  if (!body) return;
  if (staffRes.error || monthRes.error) { body.innerHTML = `<div class="notice error">${esc(friendlyError(staffRes.error || monthRes.error))}</div>`; return; }
  const saved = Object.fromEntries((monthRes.data || []).map((r) => [r.staff_id, r]));
  const people = (staffRes.data || []).filter((p) => p.active || saved[p.id]);
  if (!people.length) { body.innerHTML = `<p class="muted">${esc(t('noStaff'))}</p>`; return; }
  if (monthRes.data && monthRes.data[0]) {
    $('stWd').value = String(Number(monthRes.data[0].working_days));
    $('stSrc').value = monthRes.data[0].source;
  }
  const rupeeText = (p) => (p ? (p / 100).toFixed(2).replace(/\.00$/, '') : '');
  body.innerHTML = people.map((p) => {
    const r = saved[p.id];
    return `<div class="card slim" data-staff="${esc(p.id)}">
      <div class="line-top"><b>${esc(p.name)}</b><span class="muted">${esc(p.role_title || '')} · ${esc(rupees(r ? r.monthly_salary_paise : p.monthly_salary_paise))}</span></div>
      <div class="row">
        <div><label>${esc(t('present'))}</label><input data-f="present" inputmode="decimal" value="${r ? Number(r.present_days) : ''}"></div>
        <div><label>${esc(t('paidLeave'))}</label><input data-f="leave" inputmode="decimal" value="${r ? Number(r.paid_leave_days) : 0}"></div>
      </div>
      <div class="row">
        <div><label>${esc(t('additions'))}</label><input data-f="add" inputmode="decimal" value="${r ? rupeeText(r.additions_paise) : ''}"></div>
        <div><label>${esc(t('deductions'))}</label><input data-f="ded" inputmode="decimal" value="${r ? rupeeText(r.deductions_paise) : ''}"></div>
      </div>
      <div class="muted" data-calc></div>
      ${r ? `<div class="row"><button type="button" class="linkbtn" data-slip="${esc(p.id)}">🧾 ${esc(t('payslip'))}</button>${r.paid_on ? `<span class="badge b-approved">${esc(t('paid'))} ${esc(dateIST(r.paid_on + 'T00:00:00+05:30'))}</span>` : `<button type="button" class="linkbtn" data-pay="${esc(r.id)}">✓ ${esc(t('markPaid'))}</button>`}</div>` : ''}
    </div>`;
  }).join('') + `<div class="card"><div class="muted">${esc(t('totalNet'))}</div><div class="tot big"><b id="totalNet">-</b></div><div class="err" id="stErr"></div><button class="btn" type="button" id="stSave">${esc(t('saveMonth'))}</button></div>`;

  const rowInput = (card) => {
    const v = (f) => card.querySelector(`[data-f=${f}]`).value.trim();
    const p = people.find((x) => x.id === card.dataset.staff);
    const r = saved[p.id];
    return {
      person: p,
      calc: S.calculateSalary({
        monthlySalaryPaise: r ? r.monthly_salary_paise : p.monthly_salary_paise,
        workingDays: Number($('stWd').value),
        presentDays: v('present') === '' ? NaN : Number(v('present')),
        paidLeaveDays: Number(v('leave') || 0),
        additionsPaise: v('add') ? parsePaise(v('add')) ?? -1 : 0,
        deductionsPaise: v('ded') ? parsePaise(v('ded')) ?? -1 : 0,
      }),
      raw: { present: v('present'), leave: Number(v('leave') || 0), add: v('add') ? parsePaise(v('add')) : 0, ded: v('ded') ? parsePaise(v('ded')) : 0 },
    };
  };
  const recalc = () => {
    let total = 0;
    body.querySelectorAll('[data-staff]').forEach((card) => {
      const { calc, raw } = rowInput(card);
      const out = card.querySelector('[data-calc]');
      if (raw.present === '') { out.textContent = ''; return; }
      if (!calc.ok) { out.innerHTML = `<span class="warn-text">${esc(Object.values(calc.errors)[0])}</span>`; return; }
      total += calc.netPaise;
      out.innerHTML = `${esc(t('perDay'))} ${esc(rupees(calc.perDayPaise))} × ${calc.paidDays} = ${esc(t('earned'))} ${esc(rupees(calc.earnedPaise))} → <b>${esc(t('net'))} ${esc(rupees(calc.netPaise))}</b>`;
    });
    const el = document.getElementById('totalNet');
    if (el) el.textContent = rupees(total);
  };
  body.querySelectorAll('input').forEach((el) => el.addEventListener('input', recalc));
  $('stWd').addEventListener('input', recalc);
  recalc();

  $('pasteBtn').addEventListener('click', () => {
    const { rows, problems } = S.parseAttendanceText($('pasteBox').value);
    const missing = [];
    for (const r of rows) {
      const p = people.find((x) => x.name.trim().toLowerCase() === r.name.trim().toLowerCase());
      if (!p) { missing.push(r.name); continue; }
      const card = body.querySelector(`[data-staff="${p.id}"]`);
      card.querySelector('[data-f=present]').value = r.presentDays;
      card.querySelector('[data-f=leave]').value = r.paidLeaveDays;
      card.querySelector('[data-f=add]').value = r.additionsPaise ? r.additionsPaise / 100 : '';
      card.querySelector('[data-f=ded]').value = r.deductionsPaise ? r.deductionsPaise / 100 : '';
    }
    $('pasteErr').textContent = [missing.length ? `${t('notMatched')} ${missing.join(', ')}` : '', problems.length ? `${t('badLines')} ${problems.map((x) => x.line).join(', ')}` : ''].filter(Boolean).join(' · ');
    if (rows.length && $('stSrc').value === 'register') $('stSrc').value = 'other_system';
    recalc();
  });

  $('stSave').addEventListener('click', async () => {
    const err = $('stErr');
    err.textContent = '';
    const wd = Number($('stWd').value);
    const inserts = [];
    const updates = [];
    for (const card of body.querySelectorAll('[data-staff]')) {
      const { person, calc, raw } = rowInput(card);
      if (raw.present === '') continue;
      if (!calc.ok) { err.textContent = `${person.name}: ${Object.values(calc.errors)[0]}`; return; }
      const values = { working_days: wd, present_days: Number(raw.present), paid_leave_days: raw.leave, additions_paise: raw.add, deductions_paise: raw.ded, source: $('stSrc').value };
      if (saved[person.id]) updates.push({ id: saved[person.id].id, values });
      else inserts.push({ business_id: ctx.b.id, staff_id: person.id, month: monthIso, monthly_salary_paise: person.monthly_salary_paise, ...values });
    }
    const btn = $('stSave');
    btn.disabled = true;
    if (inserts.length) {
      const { error } = await db.from('salary_months').insert(inserts);
      if (error) { err.textContent = friendlyError(error); btn.disabled = false; return; }
    }
    for (const u of updates) {
      const { error } = await db.from('salary_months').update(u.values).eq('id', u.id);
      if (error) { err.textContent = friendlyError(error); btn.disabled = false; return; }
    }
    state.flash = { kind: 'good', text: `${t('monthSaved')} ✓` };
    renderStaff();
  });

  body.querySelectorAll('[data-pay]').forEach((el) => el.addEventListener('click', async () => {
    const { error } = await db.from('salary_months').update({ paid_on: shopDay(), payment_mode: 'cash' }).eq('id', el.dataset.pay);
    if (error) state.flash = { kind: 'error', text: friendlyError(error) };
    renderStaff();
  }));
  body.querySelectorAll('[data-slip]').forEach((el) => el.addEventListener('click', () => {
    const p = people.find((x) => x.id === el.dataset.slip);
    const r = saved[p.id];
    const lines = [
      ctx.b.trade_name, `${t('payslip')} · ${st.month}`, '',
      `${t('staffName')}: ${p.name}${p.role_title ? ` (${p.role_title})` : ''}`,
      `${t('monthlySalary').replace(' ₹', '')}: ${rupees(r.monthly_salary_paise)}`,
      `${t('workingDays')}: ${Number(r.working_days)}`,
      `${t('present')}: ${Number(r.present_days)} · ${t('paidLeave')}: ${Number(r.paid_leave_days)}`,
      `${t('perDay')}: ${rupees(r.per_day_paise)}`,
      `${t('earned')}: ${rupees(r.earned_paise)}`,
      r.additions_paise ? `+ ${rupees(r.additions_paise)}` : '',
      r.deductions_paise ? `− ${rupees(r.deductions_paise)}` : '',
      `${t('net')}: ${rupees(r.net_paise)}`,
      r.paid_on ? `${t('paid')}: ${r.paid_on}` : '',
    ].filter((x) => x !== '');
    const text = lines.join('\n');
    const card = el.closest('.card');
    const old = card.querySelector('pre.receipt');
    if (old) { old.remove(); return; }
    card.insertAdjacentHTML('beforeend', `<pre class="receipt">${esc(text)}</pre><a class="btn secondary" style="text-align:center;text-decoration:none" target="_blank" rel="noopener" href="https://wa.me/${p.phone ? '91' + esc(p.phone) : ''}?text=${encodeURIComponent(text)}">${esc(t('shareWa'))}</a>`);
  }));
}

// ---------------------------------------------------------------------------
// Settings: app mode (owner)
// ---------------------------------------------------------------------------
function renderSettings() {
  const ctx = bizCtx();
  if (!ctx || !isOwner(ctx)) { state.view = 'business'; return render(); }
  const mode = ctx.b.app_mode || 'full';
  const branding = readBranding(ctx.b.id, ctx.b.trade_name);
  app.innerHTML = `
    ${backButton('business')}
    <h2>${esc(t('settings'))} · ${esc(ctx.b.trade_name)}</h2>
    <div class="card">
      <h3>Header branding · హెడ్డర్ పేరు / లోగో</h3>
      <label for="brandNameInput">Business name · వ్యాపారం పేరు</label>
      <input id="brandNameInput" maxlength="120" value="${esc(branding.name)}" placeholder="Mega Pharmacy">
      <label for="brandTaglineInput">Small line · క్రింద చిన్న లైన్</label>
      <input id="brandTaglineInput" maxlength="120" value="${esc(branding.tagline)}">
      <label for="brandLogoInput">Header logo · హెడ్డర్ లోగో</label>
      <input id="brandLogoInput" type="file" accept="image/*">
      <div id="brandPreview" class="brand-preview ${branding.logo ? '' : 'hidden'}"><img src="${esc(branding.logo)}" alt="Current header logo"></div>
      <div class="err" id="brandErr"></div>
      <button class="btn" type="button" id="brandSave">Save header · హెడ్డర్ సేవ్ చేయి</button>
      <button class="btn secondary" type="button" id="brandReset">Reset logo · లోగో తొలగించు</button>
    </div>
    <div class="card">
      <h3>${esc(t('modeLabel'))}</h3>
      <label class="check"><input type="radio" name="mode" value="full" ${mode === 'full' ? 'checked' : ''}><span>${esc(t('modeFull'))}</span></label>
      <label class="check"><input type="radio" name="mode" value="stock" ${mode === 'stock' ? 'checked' : ''}><span>${esc(t('modeStock'))}</span></label>
      <div class="err" id="modeErr"></div>
      <button class="btn" type="button" id="modeSave">${esc(t('save'))}</button>
    </div>
    <div class="card">
      <dl class="kv">
        <dt>${esc(t('gstin'))}</dt><dd>${esc(ctx.b.gstin || '-')}</dd>
        <dt>${esc(t('dl1'))}</dt><dd>${esc(ctx.b.drug_licence_1 || '-')}</dd>
        ${ctx.b.drug_licence_2 ? `<dt>${esc(t('dl2'))}</dt><dd>${esc(ctx.b.drug_licence_2)}</dd>` : ''}
        <dt>${esc(t('gstNote'))}</dt><dd>${esc(ctx.b.gst_billing ? t('taxInvoice') : t('composition'))}</dd>
        ${ctx.b.status === 'trial' ? `<dt>${esc(t('trialDays'))}</dt><dd>${trialDaysLeft(ctx.b)}</dd>` : ''}
        <dt>${esc(t('phone'))}</dt><dd>${esc(ctx.b.phone)}</dd>
        <dt>${esc(t('address'))}</dt><dd>${esc(ctx.b.address)}</dd>
      </dl>
      <button class="btn secondary" type="button" id="idsBtn">✎ ${esc(t('idsTitle'))}${!ctx.b.gstin || !ctx.b.drug_licence_1 ? ' ❗' : ''}</button>
    </div>
    <button class="btn secondary" type="button" id="addBtn">${esc(t('addBusiness'))}</button>`;
  wireBack();
  app.querySelector('#idsBtn').addEventListener('click', () => { state.view = 'ids'; render(); });
  app.querySelector('#addBtn').addEventListener('click', () => { state.view = 'register'; render(); });
  const logoInput = app.querySelector('#brandLogoInput');
  const preview = app.querySelector('#brandPreview');
  logoInput.addEventListener('change', () => {
    const file = logoInput.files && logoInput.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { app.querySelector('#brandErr').textContent = 'Image file only · ఇమేజ్ ఫైల్ మాత్రమే'; logoInput.value = ''; return; }
    if (file.size > 1024 * 1024) { app.querySelector('#brandErr').textContent = 'Logo must be under 1 MB · 1 MB లోపు లోగో ఇవ్వండి'; logoInput.value = ''; return; }
    const reader = new FileReader();
    reader.onload = () => { preview.innerHTML = `<img src="${esc(reader.result)}" alt="Logo preview">`; preview.classList.remove('hidden'); };
    reader.readAsDataURL(file);
  });
  app.querySelector('#brandSave').addEventListener('click', async () => {
    const button = app.querySelector('#brandSave');
    const err = app.querySelector('#brandErr');
    const name = app.querySelector('#brandNameInput').value.trim();
    const tagline = app.querySelector('#brandTaglineInput').value.trim();
    if (name.length < 3) { err.textContent = 'Enter at least 3 letters · కనీసం 3 అక్షరాలు ఇవ్వండి'; return; }
    button.disabled = true;
    try {
      const file = logoInput.files && logoInput.files[0];
      let logo = branding.logo;
      if (file) logo = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Logo could not be read'));
        reader.readAsDataURL(file);
      });
      const { error } = await db.from('businesses').update({ trade_name: name }).eq('id', ctx.b.id);
      if (error) throw error;
      saveBranding(ctx.b.id, { name, tagline, logo });
      await loadMemberships();
      state.flash = { kind: 'good', text: 'Header branding saved · హెడ్డర్ సేవ్ అయింది ✓' };
      state.view = 'business';
      render();
    } catch (e) {
      err.textContent = friendlyError(e);
      button.disabled = false;
    }
  });
  app.querySelector('#brandReset').addEventListener('click', () => {
    saveBranding(ctx.b.id, { name: branding.name, tagline: branding.tagline, logo: '' });
    render();
  });
  app.querySelector('#modeSave').addEventListener('click', async () => {
    const v = (app.querySelector('input[name=mode]:checked') || {}).value;
    const { error } = await db.from('businesses').update({ app_mode: v }).eq('id', ctx.b.id);
    if (error) { app.querySelector('#modeErr').textContent = friendlyError(error); return; }
    await loadMemberships();
    state.flash = { kind: 'good', text: `${t('modeSaved')} ✓` };
    state.view = 'business';
    render();
  });
}
