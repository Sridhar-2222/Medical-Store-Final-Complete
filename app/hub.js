'use strict';
/* Hub pages (sales, purchases, stock, accounts, more), bottom bar, shortage book,
 * cash book, customer / distributor dues, expenses, patients, schedule register.
 * Screens carry names, numbers and buttons only. */

const HUB_TEXT = {
  te: {
    nav_home: 'హోమ్', nav_sales: 'అమ్మకాలు', nav_stock: 'స్టాక్', nav_accounts: 'అకౌంట్స్', nav_patients: 'రోగులు', nav_more: 'మరిన్ని', setPin: 'నా లాగిన్ PIN పెట్టండి', setPinAsk: 'కొత్త 6 అంకెల PIN', setPinAgain: 'అదే PIN మళ్లీ', pinWeak: '6 అంకెలు ఇవ్వండి; 111111, 123456 లాంటివి వద్దు.', pinMismatch: 'రెండు PINలు ఒకటి కాలేదు.', pinSaved: 'PIN సేవ్ అయింది. మొబైల్ నంబర్ + PINతో లాగిన్ అవ్వండి.',
    h_sales: 'అమ్మకాల బిల్లులు', h_purchase: 'కొనుగోలు బిల్లులు', h_shortage: 'షార్టేజ్ బుక్', h_stock: 'స్టాక్ / ఇన్వెంటరీ', h_alerts: 'స్టాక్ అలర్ట్స్',
    h_accounts: 'అకౌంట్ బుక్', h_patients: 'రోగుల వివరాలు', h_schedule: 'షెడ్యూల్ మందులు', h_more: 'మరిన్ని',
    r_newBill: 'కొత్త బిల్లు', r_oldBills: 'పాత బిల్లులు', r_manualEntry: 'చేత్తో ఎంట్రీ', r_distributors: 'డిస్ట్రిబ్యూటర్లు', r_shopStock: 'షాపులో ఉన్న స్టాక్',
    r_newMed: 'కొత్త మందు చేర్చండి', r_cashBook: 'క్యాష్ బుక్', r_custDues: 'కస్టమర్ బాకీలు', r_distDues: 'డిస్ట్రిబ్యూటర్ బాకీలు', r_expenses: 'ఖర్చులు',
    r_salesSummary: 'అమ్మకాల లెక్క', r_licence: 'GSTIN / లైసెన్స్',
    todayIn: 'ఈ రోజు వచ్చింది', todayOut: 'ఈ రోజు ఖర్చు', custOwe: 'కస్టమర్ల నుండి రావాలి', distOwe: 'డిస్ట్రిబ్యూటర్లకు ఇవ్వాలి',
    stockValue: 'స్టాక్ విలువ', batchCount: 'బ్యాచ్‌లు',
    sh_open: 'ఆర్డర్ చేయాలి', sh_ordered: 'ఆర్డర్ పంపాను', sh_received: 'వచ్చింది', sh_add: '+ మందు చేర్చండి', sh_import: 'షార్టేజ్ లిస్టు / ఫైల్', sh_fromLow: '+ తక్కువ స్టాక్',
    sh_send: 'WhatsApp లో ఆర్డర్ పంపండి', sh_got: 'వచ్చింది ✓', sh_tell: '💬 పేషెంట్‌కు చెప్పండి', lastBuy: 'చివరిగా', sh_told: '✓ చెప్పాం', sh_rcvd: 'వచ్చినవి', sh_pend: 'ఇంకా రావాలి', sh_howMany: 'ఎన్ని వచ్చాయి?', sh_sentQ: 'మెసేజ్ పంపారా?', sh_sentYes: 'పంపాను', sh_sentNo: 'పంపలేదు', sh_asked: 'అడిగారు', sh_arrived: 'వచ్చింది', ss_low: 'తక్కువ', ss_customer: 'కస్టమర్', qtyShort: 'సంఖ్య',
    customer: 'కస్టమర్', distributor: 'డిస్ట్రిబ్యూటర్', chooseDist: 'డిస్ట్రిబ్యూటర్ ఎంచుకోండి', nothing: '—',
    openingCash: 'తెరిచిన క్యాష్', cashSales: 'క్యాష్ అమ్మకాలు', upiCard: 'UPI / కార్డ్', creditSales: 'అప్పు అమ్మకాలు', collected: 'బాకీ వసూలు',
    spent: 'ఖర్చులు', distPaid: 'డిస్ట్రిబ్యూటర్ చెల్లింపు', drawer: 'డ్రాయర్‌లో ఉండాల్సిన క్యాష్', counted: 'లెక్కించిన క్యాష్', difference: 'తేడా', dayClose: 'రోజు ముగించండి',
    collect: 'వసూలు', remind: 'WhatsApp', due: 'బాకీ', amount: 'మొత్తం ₹', mode: 'పద్ధతి', bank: 'బ్యాంక్', addDist: '+ డిస్ట్రిబ్యూటర్',
    distBill: 'బిల్లు', distPay: 'చెల్లింపు', invoiceNo: 'బిల్లు నంబర్', name: 'పేరు', date: 'తేదీ', category: 'రకం',
    c_rent: 'అద్దె', c_power: 'కరెంట్', c_salary: 'జీతాలు', c_transport: 'రవాణా', c_other: 'ఇతర', total: 'మొత్తం',
    newPatient: '+ కొత్త రోగి', searchPatient: 'పేరు / ఫోన్', age: 'వయసు', conditions: 'జబ్బులు', regularMeds: 'రెగ్యులర్ మందులు', refillOn: 'రీఫిల్ తేదీ',
    refill: 'రీఫిల్', bills: 'బిల్లులు', register: 'రిజిస్టర్', regAlerts: 'అలర్ట్స్', repeat7: '7 రోజుల్లో మళ్లీ', download: 'Excel డౌన్‌లోడ్',
    t_low: 'తక్కువ', t_excess: 'ఎక్కువ', addedShort: 'షార్టేజ్ బుక్‌లో చేర్చాను', toShortage: 'షార్టేజ్ బుక్‌కు', logoutRow: 'లాగౌట్',
  },
  en: {
    nav_home: 'Home', nav_sales: 'Sales', nav_stock: 'Stock', nav_accounts: 'Accounts', nav_patients: 'Patients', nav_more: 'More', setPin: 'Set my sign-in PIN', setPinAsk: 'New 6-digit PIN', setPinAgain: 'Same PIN again', pinWeak: 'Use 6 digits, not 111111 or 123456.', pinMismatch: 'The two PINs do not match.', pinSaved: 'PIN saved. Sign in with mobile number + PIN.',
    h_sales: 'Sales bills', h_purchase: 'Purchase bills', h_shortage: 'Shortage book', h_stock: 'Stock / inventory', h_alerts: 'Stock alerts',
    h_accounts: 'Account book', h_patients: 'Patients', h_schedule: 'Schedule drugs', h_more: 'More',
    r_newBill: 'New bill', r_oldBills: 'Old bills', r_manualEntry: 'Manual entry', r_distributors: 'Distributors', r_shopStock: 'Stock in shop',
    r_newMed: 'Add new medicine', r_cashBook: 'Cash book', r_custDues: 'Customer dues', r_distDues: 'Distributor dues', r_expenses: 'Expenses',
    r_salesSummary: 'Sales summary', r_licence: 'GSTIN / licence',
    todayIn: 'In today', todayOut: 'Out today', custOwe: 'Customers owe', distOwe: 'Owed to distributors',
    stockValue: 'Stock value', batchCount: 'Batches',
    sh_open: 'To order', sh_ordered: 'Ordered', sh_received: 'Received', sh_add: '+ Add medicine', sh_import: 'Shortage list / file', sh_fromLow: '+ Low stock',
    sh_send: 'Send order on WhatsApp', sh_got: 'Received ✓', sh_tell: '💬 Tell patient', lastBuy: 'Last bought', sh_told: '✓ Told', sh_rcvd: 'Received', sh_pend: 'pending', sh_howMany: 'How many came?', sh_sentQ: 'Did you send it?', sh_sentYes: 'Sent', sh_sentNo: 'Not sent', sh_asked: 'asked', sh_arrived: 'arrived', ss_low: 'Low', ss_customer: 'Customer', qtyShort: 'Qty',
    customer: 'Customer', distributor: 'Distributor', chooseDist: 'Choose distributor', nothing: '—',
    openingCash: 'Opening cash', cashSales: 'Cash sales', upiCard: 'UPI / card', creditSales: 'Credit sales', collected: 'Dues collected',
    spent: 'Expenses', distPaid: 'Distributor paid', drawer: 'Cash in drawer', counted: 'Counted cash', difference: 'Difference', dayClose: 'Close day',
    collect: 'Collect', remind: 'WhatsApp', due: 'Due', amount: 'Amount ₹', mode: 'Mode', bank: 'Bank', addDist: '+ Distributor',
    distBill: 'Bill', distPay: 'Payment', invoiceNo: 'Bill number', name: 'Name', date: 'Date', category: 'Type',
    c_rent: 'Rent', c_power: 'Electricity', c_salary: 'Salaries', c_transport: 'Transport', c_other: 'Other', total: 'Total',
    newPatient: '+ New patient', searchPatient: 'Name / phone', age: 'Age', conditions: 'Conditions', regularMeds: 'Regular medicines', refillOn: 'Refill date',
    refill: 'Refill', bills: 'Bills', register: 'Register', regAlerts: 'Alerts', repeat7: 'Again within 7 days', download: 'Download Excel',
    t_low: 'Low', t_excess: 'Excess', addedShort: 'Added to shortage book', toShortage: 'To shortage book', logoutRow: 'Logout',
  },
};

// ---------------------------------------------------------------------------
// Building blocks
// ---------------------------------------------------------------------------
const NAV = [['business', '🏠', 'nav_home'], ['sales', '🧾', 'nav_sales'], ['stockhub', '📦', 'nav_stock'], ['accounts', '📒', 'nav_accounts'], ['patients', '👥', 'nav_patients'], ['more', '⋯', 'nav_more']];
function navBar(active) {
  const ctx = bizCtx();
  const items = NAV.filter(([v]) => !(v === 'sales' && ctx && ctx.b.app_mode === 'stock'));
  return `<nav class="bnav noprint">${items.map(([v, i, k]) => `<button type="button" data-nav="${v}" class="${v === active ? 'on' : ''}"><span>${i}</span>${esc(t(k))}</button>`).join('')}</nav>`;
}
function wireNav() {
  app.querySelectorAll('[data-nav]').forEach((el) => el.addEventListener('click', () => { state.view = el.dataset.nav; render(); }));
}
function matrixActions(body) {
  return MATRIX_STAGE ? '<section class="matrix-bottom-actions" aria-label="' + esc(lang === 'te' ? 'చర్యలు' : 'Actions') + '">' + body + '</section>' : body;
}
function matrixHubHead(title, back = 'business') {
  return hubHead(title, MATRIX_STAGE ? back : undefined);
}
function hubHead(title, back) {
  return `${flashHtml()}<div class="phead">${back ? `<button type="button" class="pback" data-back="${back}" aria-label="${esc(t('back'))}">←</button>` : ''}<h2>${esc(title)}</h2></div>`;
}
function hrow(go, icon, key, extra = '') {
  return `<button type="button" class="hrow" data-go="${go}"><span class="i">${icon}</span><b>${esc(t(key))}</b>${extra}<span class="ch">›</span></button>`;
}
function boxes(list) {
  return `<div class="boxes">${list.map(([id, label, cls = '']) => `<div><b id="${id}" class="${cls}">…</b><span>${esc(t(label))}</span></div>`).join('')}</div>`;
}
function wireGo() {
  app.querySelectorAll('[data-go]').forEach((el) => el.addEventListener('click', () => {
    const go = el.dataset.go;
    if (go === 'bill' && !state.bill) state.bill = newBillState();
    if (go === 'stockin') state.stockIn = null;
    if (go === 'newmed') state.newMed = { name: '', returnTo: 'stockhub' };
    if (go === 'pbills') { state.photos = { kind: 'purchase_bill', back: state.view === 'ddues' ? 'ddues' : MATRIX_STAGE && state.view === 'stockhub' ? 'stockhub' : undefined }; state.view = 'photos'; return render(); }
    state.view = go;
    render();
  }));
}
function setText(id, v) { const el = document.getElementById(id); if (el) el.textContent = v; }
function modeSelect(id) {
  return `<select id="${id}">${['cash', 'upi', 'card', 'bank'].map((m) => `<option value="${m}">${esc(t(m === 'bank' ? 'bank' : m))}</option>`).join('')}</select>`;
}
function waLink(phone, text) { return `https://wa.me/${phone ? '91' + phone : ''}?text=${encodeURIComponent(text)}`; }
function hubCtx() { const c = bizCtx(); if (!c) { state.view = 'home'; render(); } return c; }
function finish(container) { wireBack(); wireNav(); wireGo(); return container; }

// ---------------------------------------------------------------------------
// Hubs
// ---------------------------------------------------------------------------
async function renderSalesHub() {
  const ctx = hubCtx(); if (!ctx) return;
  app.innerHTML = `${matrixHubHead(t('h_sales'))}
    ${boxes([['hsBills', 'todayBills'], ['hsSales', 'todaySales']])}
    ${matrixActions((canBill(ctx.b) && ctx.b.app_mode !== 'stock' ? hrow('bill', '➕', 'r_newBill') : '') + hrow('history', '📚', 'r_oldBills'))}
    ${navBar('sales')}`;
  finish();
  const { data } = await db.from('sales_bills').select('payable_paise').eq('business_id', ctx.b.id).eq('business_date', todayIST()).eq('status', 'final');
  setText('hsBills', String((data || []).length));
  setText('hsSales', rupees((data || []).reduce((s, r) => s + r.payable_paise, 0)));
}

function renderPurchaseHub() {
  const ctx = hubCtx(); if (!ctx) return;
  app.innerHTML = `${matrixHubHead(t('h_purchase'), 'stockhub')}
    ${matrixActions((canBill(ctx.b) ? hrow('pbills', '📖', 'r_aiBill') : hrow('pbills', '📸', 'r_pbill')) + (canBill(ctx.b) ? hrow('stockin', '✍️', 'r_manualEntry') : '') + hrow('ddues', '🏢', 'r_distributors'))}
    ${navBar('stockhub')}`;
  finish();
}

async function renderStockHub() {
  const ctx = hubCtx(); if (!ctx) return;
  app.innerHTML = `${matrixHubHead(t('h_stock'))}
    ${boxes([['skValue', 'stockValue'], ['skBatches', 'batchCount']])}
    ${matrixActions((MATRIX_STAGE ? hrow('pbills', '📖', 'r_pbill') : '') + hrow('stock', '💊', 'r_shopStock') + (canBill(ctx.b) ? hrow('newmed', '➕', 'r_newMed') : '') + hrow('purchase', '🚚', 'h_purchase') + (ctx.b.business_type === 'distributor' ? hrow('distshare', '📤', 'h_distShare') : hrow('distmine', '🚚', 'h_distStock')) + hrow('shortage', '📝', 'h_shortage') + hrow('alerts', '🔔', 'h_alerts'))}
    ${navBar('stockhub')}`;
  finish();
  const { data } = await db.from('stock_batches').select('stock_units,cost_paise,sku:medicine_master(pack_size)').eq('business_id', ctx.b.id).gt('stock_units', 0);
  const rows = data || [];
  setText('skBatches', String(rows.length));
  setText('skValue', rupees(rows.reduce((s, r) => s + Math.round((r.stock_units * (r.cost_paise || 0)) / ((r.sku && r.sku.pack_size) || 1)), 0)));
}

async function renderAccountsHub() {
  const ctx = hubCtx(); if (!ctx) return;
  app.innerHTML = `${matrixHubHead(t('h_accounts'))}
    ${boxes([['acIn', 'todayIn', 'in'], ['acOut', 'todayOut', 'out'], ['acCust', 'custOwe', 'warn'], ['acDist', 'distOwe', 'out']])}
    ${matrixActions(hrow('cashbook', '💵', 'r_cashBook') + hrow('cdues', '🧍', 'r_custDues') + hrow('ddues', '🏢', 'r_distDues') + hrow('expenses', '🧾', 'r_expenses') + hrow('summary', '📊', 'r_salesSummary'))}
    ${navBar('accounts')}`;
  finish();
  const day = await loadDay(ctx.b.id, todayIST());
  setText('acIn', rupees(day.inTotal));
  setText('acOut', rupees(day.outTotal));
  const [cd, dd] = await Promise.all([db.rpc('customer_dues', { p_business: ctx.b.id }), db.rpc('distributor_dues', { p_business: ctx.b.id })]);
  setText('acCust', rupees((cd.data || []).reduce((s, r) => s + Math.max(0, Number(r.due_paise)), 0)));
  setText('acDist', rupees((dd.data || []).reduce((s, r) => s + Math.max(0, Number(r.due_paise)), 0)));
}

function renderMore() {
  const ctx = hubCtx(); if (!ctx) return;
  const owner = isOwner(ctx);
  app.innerHTML = `${hubHead(t('h_more'))}
    ${owner ? hrow('staff', '👥', 'staffSalary') : ''}
    ${owner ? hrow('settings', '⚙️', 'settings') : ''}
    ${owner ? hrow('ids', '🪪', 'r_licence', !ctx.b.gstin || !ctx.b.drug_licence_1 ? '<span class="cnt">!</span>' : '') : ''}
    ${hrow('scircle', '🤝', 's_circle')}
    ${state.circles && state.circles.length ? hrow('chome', '👤', 'customerAppRow') : ''}
    ${hrow('register', '🏪', 'addBusiness')}
    ${/^91\d{10}@phone\.rxfingertip\.app$/i.test((state.session && state.session.user.email) || '') ? `<button type="button" class="hrow" id="moreSetPin"><span class="i">🔢</span><b>${esc(t('setPin'))}</b><span class="ch">›</span></button>` : ''}
    <button type="button" class="hrow" id="moreLogout"><span class="i">🚪</span><b>${esc(t('logoutRow'))}</b><span class="ch">›</span></button>
    ${navBar('more')}`;
  finish();
  app.querySelector('#moreLogout').addEventListener('click', () => { if (confirm(t('confirmLogout'))) db.auth.signOut(); });
  // Mobile logins: a 6-digit PIN of their own, typed with the mobile number on sign-in.
  const sp = app.querySelector('#moreSetPin');
  if (sp) sp.addEventListener('click', async () => {
    const a = (prompt(t('setPinAsk')) || '').trim();
    if (!a) return;
    if (!/^\d{6}$/.test(a) || /^(\d)\1{5}$/.test(a) || '0123456789'.includes(a) || '9876543210'.includes(a)) { alert(t('pinWeak')); return; }
    if ((prompt(t('setPinAgain')) || '').trim() !== a) { alert(t('pinMismatch')); return; }
    const { error } = await db.auth.updateUser({ password: a });
    alert(error ? friendlyError(error) : t('pinSaved'));
  });
}

// ---------------------------------------------------------------------------
// Cash book
// ---------------------------------------------------------------------------
async function loadDay(businessId, day) {
  const [bills, money] = await Promise.all([
    db.from('sales_bills').select('id,invoice_number,billed_at,cash_paise,upi_paise,card_paise,credit_paise').eq('business_id', businessId).eq('business_date', day).eq('status', 'final'),
    db.from('money_entries').select('*').eq('business_id', businessId).eq('entry_date', day).order('created_at'),
  ]);
  const B = bills.data || [];
  const M = money.data || [];
  const sum = (arr, f) => arr.reduce((s, r) => s + (f(r) || 0), 0);
  const of = (kind, mode) => M.filter((m) => m.kind === kind && (!mode || m.mode === mode));
  const last = (kind) => { const x = of(kind); return x.length ? x[x.length - 1].amount_paise : null; };
  const d = {
    bills: B, money: M,
    cashSales: sum(B, (r) => r.cash_paise), upiCard: sum(B, (r) => r.upi_paise + r.card_paise), credit: sum(B, (r) => r.credit_paise),
    collected: sum(of('customer_payment'), (r) => r.amount_paise), collectedCash: sum(of('customer_payment', 'cash'), (r) => r.amount_paise),
    spent: sum(of('expense'), (r) => r.amount_paise), spentCash: sum(of('expense', 'cash'), (r) => r.amount_paise),
    distPaid: sum(of('distributor_payment'), (r) => r.amount_paise), distPaidCash: sum(of('distributor_payment', 'cash'), (r) => r.amount_paise),
    opening: last('cash_opening'), counted: last('cash_count'),
  };
  d.inTotal = d.cashSales + d.upiCard + d.collected;
  d.outTotal = d.spent + d.distPaid;
  d.drawer = (d.opening || 0) + d.cashSales + d.collectedCash - d.spentCash - d.distPaidCash;
  return d;
}

async function renderCashBook() {
  const ctx = hubCtx(); if (!ctx) return;
  const st = state.cash || (state.cash = { day: todayIST() });
  app.innerHTML = `${hubHead(t('r_cashBook'), 'accounts')}
    <input type="date" id="cbDay" value="${esc(st.day)}">
    <div id="cbBody"><p class="muted">${esc(t('loading'))}</p></div>
    ${navBar('accounts')}`;
  finish();
  app.querySelector('#cbDay').addEventListener('change', (e) => { if (e.target.value) { st.day = e.target.value; renderCashBook(); } });
  const d = await loadDay(ctx.b.id, st.day);
  const body = document.getElementById('cbBody'); if (!body) return;
  const cat = (m) => (m.kind === 'expense' ? t('c_' + m.category) : m.kind === 'customer_payment' ? t('collected') : m.kind === 'distributor_payment' ? t('distPaid') : '');
  const lines = [
    ...d.bills.map((b) => ({ at: b.billed_at, label: b.invoice_number, sub: [b.cash_paise && 'cash', (b.upi_paise || b.card_paise) && 'UPI', b.credit_paise && t('credit')].filter(Boolean).join(' + '), amt: b.cash_paise + b.upi_paise + b.card_paise, sign: '+' })),
    ...d.money.filter((m) => ['expense', 'customer_payment', 'distributor_payment'].includes(m.kind)).map((m) => ({ at: m.created_at, label: cat(m) + (m.note ? ' · ' + m.note : ''), sub: t(m.mode === 'bank' ? 'bank' : m.mode), amt: m.amount_paise, sign: m.kind === 'customer_payment' ? '+' : '−' })),
  ].sort((a, b) => String(a.at).localeCompare(String(b.at)));
  body.innerHTML = `
    <div class="boxes">
      <div><b>${esc(rupees(d.cashSales))}</b><span>${esc(t('cashSales'))}</span></div>
      <div><b>${esc(rupees(d.upiCard))}</b><span>${esc(t('upiCard'))}</span></div>
      <div><b class="in">${esc(rupees(d.collected))}</b><span>${esc(t('collected'))}</span></div>
      <div><b class="out">${esc(rupees(d.spent + d.distPaid))}</b><span>${esc(t('spent'))}</span></div>
    </div>
    ${d.credit ? `<div class="li"><span>${esc(t('creditSales'))}</span><b class="warn">${esc(rupees(d.credit))}</b></div>` : ''}
    ${lines.map((l) => `<div class="li"><div>${esc(l.label)}<small>${esc(l.sub || '')} · ${esc(new Date(l.at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }))}</small></div><b class="${l.sign === '+' ? 'in' : 'out'}">${l.sign}${esc(rupees(l.amt))}</b></div>`).join('')}
    <div class="card" style="margin-top:12px">
      <label for="cbOpen">${esc(t('openingCash'))}</label>
      <div class="row"><input id="cbOpen" inputmode="decimal" value="${d.opening !== null ? d.opening / 100 : ''}"><button class="btn secondary" type="button" id="cbOpenSave" style="margin:0;flex:0 0 90px">${esc(t('save'))}</button></div>
      <div class="tot big"><span>${esc(t('drawer'))}</span><span id="cbDrawer">${esc(rupees(d.drawer))}</span></div>
      <label for="cbCount">${esc(t('counted'))}</label>
      <input id="cbCount" inputmode="decimal" value="${d.counted !== null ? d.counted / 100 : ''}">
      ${d.counted !== null ? `<div class="tot"><span>${esc(t('difference'))}</span><b class="${d.counted - d.drawer < 0 ? 'out' : 'in'}">${esc(rupees(d.counted - d.drawer))}</b></div>` : ''}
      <div class="err" id="cbErr"></div>
      <button class="btn" type="button" id="cbClose">${esc(t('dayClose'))}</button>
    </div>`;
  const save = async (kind, inputId) => {
    const amt = parsePaise(app.querySelector('#' + inputId).value);
    if (amt === null) { app.querySelector('#cbErr').textContent = t('badAmount'); return; }
    const { error } = await db.from('money_entries').insert({ business_id: ctx.b.id, entry_date: st.day, kind, amount_paise: amt });
    if (error) { app.querySelector('#cbErr').textContent = friendlyError(error); return; }
    state.flash = { kind: 'good', text: '✓' };
    renderCashBook();
  };
  app.querySelector('#cbOpenSave').addEventListener('click', () => save('cash_opening', 'cbOpen'));
  app.querySelector('#cbClose').addEventListener('click', () => save('cash_count', 'cbCount'));
}

// ---------------------------------------------------------------------------
// Customer dues
// ---------------------------------------------------------------------------
async function renderCustomerDues() {
  const ctx = hubCtx(); if (!ctx) return;
  app.innerHTML = `${hubHead(t('r_custDues'), 'accounts')}<div id="cdList"><p class="muted">${esc(t('loading'))}</p></div>${navBar('accounts')}`;
  finish();
  const { data, error } = await db.rpc('customer_dues', { p_business: ctx.b.id });
  const el = document.getElementById('cdList'); if (!el) return;
  if (error) { el.innerHTML = `<div class="notice error">${esc(friendlyError(error))}</div>`; return; }
  const rows = (data || []).filter((r) => Number(r.due_paise) > 0).sort((a, b) => b.due_paise - a.due_paise);
  el.innerHTML = `<div class="tot big"><span>${esc(t('total'))}</span><span>${esc(rupees(rows.reduce((s, r) => s + Number(r.due_paise), 0)))}</span></div>` +
    (rows.map((r) => `<div class="card slim" data-cust="${esc(r.customer_id)}">
      <div class="line-top"><b>${esc(r.name)}</b><b class="warn">${esc(rupees(r.due_paise))}</b></div>
      <div class="muted">${esc(r.phone || '')}</div>
      <div class="row"><button type="button" class="linkbtn" data-collect="${esc(r.customer_id)}">${esc(t('collect'))}</button>
      ${r.phone ? `<a class="linkbtn" target="_blank" rel="noopener" href="${esc(waLink(r.phone, `${ctx.b.trade_name}: ${t('due')} ${rupees(r.due_paise)}`))}">${esc(t('remind'))}</a>` : '<span></span>'}</div>
    </div>`).join('') || `<p class="muted">${esc(t('nothing'))}</p>`);
  el.querySelectorAll('[data-collect]').forEach((btn) => btn.addEventListener('click', () => {
    const card = btn.closest('.card');
    if (card.querySelector('.payform')) return;
    card.insertAdjacentHTML('beforeend', `<div class="payform picker"><div class="row"><input data-amt inputmode="decimal" placeholder="${esc(t('amount'))}">${modeSelect('cdMode')}</div><div class="err" data-e></div><button class="btn" type="button" data-s>${esc(t('save'))}</button></div>`);
    const f = card.querySelector('.payform');
    f.querySelector('[data-s]').addEventListener('click', async () => {
      const amt = parsePaise(f.querySelector('[data-amt]').value);
      if (!amt) { f.querySelector('[data-e]').textContent = t('badAmount'); return; }
      const { error: e2 } = await db.from('money_entries').insert({ business_id: ctx.b.id, kind: 'customer_payment', amount_paise: amt, mode: f.querySelector('select').value, customer_id: btn.dataset.collect });
      if (e2) { f.querySelector('[data-e]').textContent = friendlyError(e2); return; }
      state.flash = { kind: 'good', text: `✓ ${rupees(amt)}` };
      renderCustomerDues();
    });
  }));
}

// ---------------------------------------------------------------------------
// Distributors and their dues
// ---------------------------------------------------------------------------
async function renderDistributorDues() {
  const ctx = hubCtx(); if (!ctx) return;
  const back = state.ddBack || 'accounts';
  app.innerHTML = `${hubHead(t('r_distDues'), back)}
    ${canBill(ctx.b) ? hrow('pbills', '📖', 'r_aiBill') : ''}
    <div id="ddList"><p class="muted">${esc(t('loading'))}</p></div>
    <div class="card" id="ddAdd"><button type="button" class="linkbtn" id="ddOpen">${esc(t('addDist'))}</button></div>
    ${navBar('accounts')}`;
  finish();
  app.querySelector('#ddOpen').addEventListener('click', () => {
    app.querySelector('#ddAdd').innerHTML = `
      <label for="ddName">${esc(t('name'))}</label><input id="ddName" maxlength="120">
      <label for="ddPhone">${esc(t('phone'))}</label><input id="ddPhone" type="tel" inputmode="numeric" maxlength="16">
      <div class="err" id="ddErr"></div><button class="btn" type="button" id="ddSave">${esc(t('save'))}</button>`;
    app.querySelector('#ddSave').addEventListener('click', async () => {
      const name = app.querySelector('#ddName').value.trim();
      const raw = app.querySelector('#ddPhone').value.trim();
      let phone = null;
      if (name.length < 2) { app.querySelector('#ddErr').textContent = t('name'); return; }
      if (raw) { const p = R.validateIndianMobile(raw); if (!p.ok) { app.querySelector('#ddErr').textContent = vmsg(p.message); return; } phone = p.phone; }
      const { error } = await db.from('distributors').insert({ business_id: ctx.b.id, name, phone });
      if (error) { app.querySelector('#ddErr').textContent = friendlyError(error); return; }
      renderDistributorDues();
    });
  });
  const { data, error } = await db.rpc('distributor_dues', { p_business: ctx.b.id });
  const el = document.getElementById('ddList'); if (!el) return;
  if (error) { el.innerHTML = `<div class="notice error">${esc(friendlyError(error))}</div>`; return; }
  const rows = (data || []).sort((a, b) => b.due_paise - a.due_paise);
  el.innerHTML = `<div class="tot big"><span>${esc(t('total'))}</span><span>${esc(rupees(rows.reduce((s, r) => s + Math.max(0, Number(r.due_paise)), 0)))}</span></div>` +
    rows.map((r) => `<div class="card slim">
      <div class="line-top"><b>${esc(r.name)}</b><b class="${Number(r.due_paise) > 0 ? 'out' : ''}">${esc(rupees(r.due_paise))}</b></div>
      <div class="muted">${esc(r.phone || '')}</div>
      <div class="row"><button type="button" class="linkbtn" data-dbill="${esc(r.distributor_id)}">+ ${esc(t('distBill'))}</button><button type="button" class="linkbtn" data-dpay="${esc(r.distributor_id)}">${esc(t('distPay'))}</button></div>
    </div>`).join('');
  const form = (btn, kind) => {
    const card = btn.closest('.card');
    card.querySelector('.payform')?.remove();
    card.insertAdjacentHTML('beforeend', `<div class="payform picker"><div class="row"><input data-amt inputmode="decimal" placeholder="${esc(t('amount'))}">${kind === 'distributor_bill' ? `<input data-note maxlength="40" placeholder="${esc(t('invoiceNo'))}">` : modeSelect('ddMode')}</div><div class="err" data-e></div><button class="btn" type="button" data-s>${esc(t('save'))}</button></div>`);
    const f = card.querySelector('.payform');
    f.querySelector('[data-s]').addEventListener('click', async () => {
      const amt = parsePaise(f.querySelector('[data-amt]').value);
      if (!amt) { f.querySelector('[data-e]').textContent = t('badAmount'); return; }
      const row = { business_id: ctx.b.id, kind, amount_paise: amt, distributor_id: btn.dataset.dbill || btn.dataset.dpay };
      if (kind === 'distributor_bill') row.note = f.querySelector('[data-note]').value.trim() || null; else row.mode = f.querySelector('select').value;
      const { error: e2 } = await db.from('money_entries').insert(row);
      if (e2) { f.querySelector('[data-e]').textContent = friendlyError(e2); return; }
      state.flash = { kind: 'good', text: `✓ ${rupees(amt)}` };
      renderDistributorDues();
    });
  };
  el.querySelectorAll('[data-dbill]').forEach((b) => b.addEventListener('click', () => form(b, 'distributor_bill')));
  el.querySelectorAll('[data-dpay]').forEach((b) => b.addEventListener('click', () => form(b, 'distributor_payment')));
}

// ---------------------------------------------------------------------------
// Expenses
// ---------------------------------------------------------------------------
async function renderExpenses() {
  const ctx = hubCtx(); if (!ctx) return;
  const month = (state.expMonth || todayIST().slice(0, 7));
  app.innerHTML = `${hubHead(t('r_expenses'), 'accounts')}
    <div class="card">
      <div class="row"><div><label for="exCat">${esc(t('category'))}</label><select id="exCat">${['rent', 'power', 'salary', 'transport', 'other'].map((c) => `<option value="${c}">${esc(t('c_' + c))}</option>`).join('')}</select></div>
      <div><label for="exAmt">${esc(t('amount'))}</label><input id="exAmt" inputmode="decimal"></div></div>
      <div class="row"><div><label for="exMode">${esc(t('mode'))}</label>${modeSelect('exMode')}</div><div><label for="exDay">${esc(t('date'))}</label><input id="exDay" type="date" value="${esc(todayIST())}"></div></div>
      <label for="exNote">${esc(t('note'))}</label><input id="exNote" maxlength="120">
      <div class="err" id="exErr"></div><button class="btn" type="button" id="exSave">${esc(t('save'))}</button>
    </div>
    <input type="month" id="exMonth" value="${esc(month)}">
    <div id="exList"></div>
    ${navBar('accounts')}`;
  finish();
  app.querySelector('#exMonth').addEventListener('change', (e) => { state.expMonth = e.target.value; renderExpenses(); });
  app.querySelector('#exSave').addEventListener('click', async () => {
    const amt = parsePaise(app.querySelector('#exAmt').value);
    if (!amt) { app.querySelector('#exErr').textContent = t('badAmount'); return; }
    const { error } = await db.from('money_entries').insert({ business_id: ctx.b.id, kind: 'expense', category: app.querySelector('#exCat').value, amount_paise: amt, mode: app.querySelector('#exMode').value, entry_date: app.querySelector('#exDay').value || todayIST(), note: app.querySelector('#exNote').value.trim() || null });
    if (error) { app.querySelector('#exErr').textContent = friendlyError(error); return; }
    state.flash = { kind: 'good', text: `✓ ${rupees(amt)}` };
    renderExpenses();
  });
  const from = `${month}-01`;
  const { data } = await db.from('money_entries').select('*').eq('business_id', ctx.b.id).eq('kind', 'expense').gte('entry_date', from).lte('entry_date', monthEnd(from)).order('entry_date', { ascending: false });
  const rows = data || [];
  const el = document.getElementById('exList'); if (!el) return;
  el.innerHTML = `<div class="tot big"><span>${esc(t('total'))}</span><span>${esc(rupees(rows.reduce((s, r) => s + r.amount_paise, 0)))}</span></div>` +
    rows.map((r) => `<div class="li"><div>${esc(t('c_' + r.category))}${r.note ? ' · ' + esc(r.note) : ''}<small>${esc(dateIST(r.entry_date + 'T00:00:00+05:30'))} · ${esc(t(r.mode === 'bank' ? 'bank' : r.mode))}</small></div><div class="row" style="flex:0 0 auto;align-items:center"><b class="out">${esc(rupees(r.amount_paise))}</b><button type="button" class="x" data-del="${esc(r.id)}" aria-label="delete">×</button></div></div>`).join('');
  el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    await db.from('money_entries').delete().eq('id', b.dataset.del);
    renderExpenses();
  }));
}

// ---------------------------------------------------------------------------
// Low / excess stock (last 90 days)
// ---------------------------------------------------------------------------
async function lowAndExcess(businessId) {
  const { data, error } = await shopFn('lowStock', {}, businessId);
  return error ? { error } : data;
}

// ---------------------------------------------------------------------------
// Shortage book
// ---------------------------------------------------------------------------
async function renderShortage() {
  const ctx = hubCtx(); if (!ctx) return;
  const st = state.short || (state.short = { tab: 'open' });
  const tabs = `<div class="tabs">${['open', 'ordered', 'received'].map((k) => `<button type="button" data-stab="${k}" class="${st.tab === k ? 'active' : ''}">${esc(t('sh_' + k))} <span id="shc_${k}"></span></button>`).join('')}</div>`;
  app.innerHTML = `${hubHead(t('h_shortage'), MATRIX_STAGE ? 'business' : 'stockhub')}
    ${MATRIX_STAGE ? '' : tabs}
    <div id="shList"><p class="muted">${esc(t('loading'))}</p></div>
    ${MATRIX_STAGE ? matrixActions(tabs + (canBill(ctx.b) ? hrow('shortageentry', '+', 'sh_add') + hrow('shortageimport', '+', 'sh_import') + '<div id="shStageActions"></div>' : '')) : ''}
    ${navBar('stockhub')}`;
  finish();
  app.querySelectorAll('[data-stab]').forEach((b) => b.addEventListener('click', () => { st.tab = b.dataset.stab; renderShortage(); }));
  const target = document.getElementById('shList');
  const [items, dists] = await Promise.all([
    shopFn('shortageList'),
    shopFn('distributors'),
  ]);
  const el = document.getElementById('shList'); if (!el || el !== target || state.selected !== ctx.b.id || state.view !== 'shortage') return;
  if (items.error) { el.innerHTML = `<div class="notice error">${esc(friendlyError(items.error))}</div>`; return; }
  const all = items.data || [];
  for (const k of ['open', 'ordered']) setText('shc_' + k, `(${all.filter((x) => x.status === k).length})`);
  { const w = all.filter(shortWaiting).length; setText('shc_received', w ? `🔔${w}` : ''); }
  const rows = all.filter((x) => x.status === st.tab);
  const D = dists.data || [];
  const last = st.tab === 'received' ? {} : await lastPurchases(ctx.b.id, rows.map((r) => r.sku_id));
  if (document.getElementById('shList') !== target || state.selected !== ctx.b.id || state.view !== 'shortage') return;
  el.innerHTML = rows.map((r) => `<div class="li"><div>${esc(r.name)}${r.source !== 'manual' ? `<span class="chip">${esc(t('ss_' + r.source))}</span>` : ''}<small>${esc([r.customer_name, r.customer_phone, D.find((d) => d.id === r.distributor_id)?.name].filter(Boolean).join(' · '))}</small>${last[r.sku_id] ? `<small class="muted" data-last>${esc(lastBuyText(last[r.sku_id]))}</small>` : ''}</div>
      <div class="row" style="flex:0 0 auto;align-items:center"><b>${r.qty}</b>${r.status !== 'received' && r.received_qty > 0 ? `<small data-part>${esc(t('sh_rcvd'))} ${r.received_qty} · ${BharoseFn.pendingOf(r)} ${esc(t('sh_pend'))}</small>` : ''}
      ${st.tab === 'ordered' ? `<span data-gotbox="${esc(r.id)}"><button type="button" class="linkbtn" data-got="${esc(r.id)}">${esc(t('sh_got'))}</button></span>` : ''}
      ${st.tab === 'received' && r.customer_phone ? (r.notified_at ? `<span class="in">${esc(t('sh_told'))}</span>` : st.asking === r.id
        ? `<span data-askbox><small>${esc(t('sh_sentQ'))}</small> <button type="button" class="btn" data-sent="${esc(r.id)}">${esc(t('sh_sentYes'))}</button> <button type="button" class="linkbtn" data-notsent="${esc(r.id)}">${esc(t('sh_sentNo'))}</button></span>`
        : `<button type="button" class="btn" data-tell="${esc(r.id)}">${esc(t('sh_tell'))}</button>`) : ''}
      ${st.tab === 'open' ? `<button type="button" class="x" data-del="${esc(r.id)}" aria-label="delete">×</button>` : ''}</div></div>`).join('') || `<p class="muted">${esc(t('nothing'))}</p>`;
  if (st.tab === 'open' && (!MATRIX_STAGE || canBill(ctx.b))) {
    const actionHost = MATRIX_STAGE ? document.getElementById('shStageActions') : el;
    if (!actionHost) return;
    actionHost.insertAdjacentHTML('beforeend', `
      <div class="card" id="shAdd" style="margin-top:12px"><div class="row">${MATRIX_STAGE ? '' : `<button type="button" class="linkbtn" id="shAddBtn">${esc(t('sh_add'))}</button>`}<button type="button" class="linkbtn" id="shLowBtn">${esc(t('sh_fromLow'))}</button></div></div>
      ${rows.length ? `<select id="shDist"><option value="">${esc(t('chooseDist'))}</option>${D.map((d) => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join('')}</select>
      <div class="err" id="shErr"></div><button class="btn" type="button" id="shSend" ${MATRIX_STAGE ? 'disabled' : ''}>${esc(MATRIX_STAGE ? (lang === 'te' ? 'యాప్ ఆర్డర్ — ఇంకా సిద్ధం కాలేదు' : 'In-app order — not connected') : t('sh_send'))}</button>` : ''}`);
    app.querySelector('#shAddBtn')?.addEventListener('click', () => { if (MATRIX_STAGE) { state.view = 'shortageentry'; return render(); } openShortageAdd(ctx); });
    app.querySelector('#shLowBtn').addEventListener('click', async () => {
      const { data, error } = await shopFn('addLowToShortage');
      if (error) { state.flash = { kind: 'error', text: friendlyError(error) }; return renderShortage(); }
      state.flash = state.flash || { kind: 'good', text: `${t('addedShort')} · ${data.added}` };
      renderShortage();
    });
    const send = app.querySelector('#shSend');
    if (send) send.addEventListener('click', async () => {
      const distId = app.querySelector('#shDist').value;
      const dist = D.find((d) => d.id === distId);
      if (!dist) { app.querySelector('#shErr').textContent = t('chooseDist'); return; }
      if (MATRIX_STAGE) { app.querySelector('#shErr').textContent = lang === 'te' ? 'యాప్ ద్వారా ఆర్డర్ పంపే అనుసంధానం ఇంకా సిద్ధం కాలేదు. మందుల లిస్టు WhatsAppకు పంపబడదు.' : 'In-app order delivery is not connected yet. No medicine list will be sent to WhatsApp.'; return; }
      const text = `${ctx.b.trade_name}\n` + rows.map((r, i) => `${i + 1}. ${r.name} × ${r.qty}`).join('\n');
      window.open(waLink(dist.phone, text), '_blank', 'noopener');
      const { error } = await shopFn('orderShortage', { ids: rows.map((r) => r.id), distributorId: dist.id });
      if (error) { app.querySelector('#shErr').textContent = friendlyError(error); return; }
      st.tab = 'ordered';
      renderShortage();
    });
  }
  // Received: ask how many came (all that is pending, by default). A part
  // delivery keeps the line in Ordered with the rest pending.
  el.querySelectorAll('[data-got]').forEach((b) => b.addEventListener('click', () => {
    const r = all.find((x) => x.id === b.dataset.got); if (!r) return;
    const box = el.querySelector(`[data-gotbox="${CSS.escape(r.id)}"]`);
    const pend = BharoseFn.pendingOf(r);
    box.innerHTML = `<small>${esc(t('sh_howMany'))}</small> <input type="number" inputmode="numeric" min="1" max="${pend}" value="${pend}" data-gotqty style="width:5em"> <button type="button" class="btn" data-gotok>✓</button>`;
    const inp = box.querySelector('[data-gotqty]'); inp.focus(); inp.select();
    box.querySelector('[data-gotok]').addEventListener('click', async () => {
      const n = Math.floor(Number(inp.value));
      if (!(n >= 1 && n <= pend)) { inp.focus(); return; }
      const { error } = await shopFn('markReceived', { id: r.id, qty: n });
      if (error) state.flash = { kind: 'error', text: friendlyError(error) };
      renderShortage();
    });
  }));
  // Tell patient: opening WhatsApp is not sending, so ask before marking told.
  el.querySelectorAll('[data-tell]').forEach((b) => b.addEventListener('click', () => {
    const r = all.find((x) => x.id === b.dataset.tell); if (!r) return;
    if (MATRIX_STAGE) { state.flash = {kind:'warn',text:lang === 'te' ? 'యాప్ నోటిఫికేషన్ అనుసంధానం ఇంకా సిద్ధం కాలేదు.' : 'In-app notification is not connected yet.'}; return renderShortage(); }
    window.open(waLink(r.customer_phone, arrivedText(ctx.b, r)), '_blank', 'noopener');
    st.asking = r.id;
    renderShortage();
  }));
  el.querySelectorAll('[data-sent]').forEach((b) => b.addEventListener('click', async () => {
    st.asking = null;
    const { error } = await shopFn('markTold', { id: b.dataset.sent });
    if (error) state.flash = { kind: 'error', text: friendlyError(error) };
    renderShortage();
  }));
  el.querySelectorAll('[data-notsent]').forEach((b) => b.addEventListener('click', () => { st.asking = null; renderShortage(); }));
  el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => { await shopFn('removeShortage', { id: b.dataset.del }); renderShortage(); }));
}

// Patient reminders: a customer asked for a medicine that was not in stock.
function shortWaiting(r) { return BharoseFn.isWaiting(r); }
function arrivedText(b, r) {
  const who = r.customer_name ? r.customer_name + ' ' : '';
  return lang === 'te' ? `${b.trade_name}: ${who}గారు, మీరు అడిగిన ${r.name} వచ్చింది. 🙏` : `${b.trade_name}: ${who}${r.name} you asked for has arrived. 🙏`;
}
// Stock came in: items [{ skuId, packs }] fill the shortage lines; a line is
// received only when all it asked for came. Returns closed lines where a
// patient is waiting to be told.
async function stockArrived(bizId, items) {
  const { data, error } = await shopFn('stockArrived', { items }, bizId);
  if (error) { console.warn('stockArrived', error); return []; }
  return data;
}
function arrivedFlash(waiting) {
  if (!waiting.length) return '';
  return ` · 🔔 ${waiting.map((r) => `${r.customer_name || r.customer_phone} ${t('sh_asked')}: ${r.name}`).join(', ')}`;
}

// ---------------------------------------------------------------------------
// Purchase history (purchase_lines): one row per medicine per stock-in.
// ---------------------------------------------------------------------------
async function recordPurchases(bizId, rows) {
  const { error } = await shopFn('recordPurchases', { rows }, bizId);
  if (error) console.warn('purchase_lines', error); // history only: never blocks the stock-in
}
// Newest purchase per medicine: { sku_id: row }.
async function lastPurchases(bizId, skuIds) {
  const { data } = await shopFn('lastPurchases', { skuIds }, bizId);
  return data || {};
}
function lastBuyText(r) {
  if (!r) return '';
  const who = (r.distributor && r.distributor.name) || r.distributor_name || '';
  return `🕘 ${t('lastBuy')}: ${[who, r.rate_paise != null ? rupees(r.rate_paise) : '', dateIST(r.invoice_date || r.created_at)].filter(Boolean).join(' · ')}`;
}
// Find the shop's distributor by name (case-insensitive), or null.
function distributorByName(list, name) {
  const n = String(name || '').trim().toLowerCase();
  return n ? (list || []).find((d) => d.name.trim().toLowerCase() === n) || null : null;
}

function renderShortageImport() {
  const ctx = hubCtx(); if (!ctx) return;
  if (!MATRIX_STAGE || !canBill(ctx.b) || !window.MatrixShortageImport) { state.view = 'shortage'; return render(); }
  const te = lang === 'te', L = (a,b) => te ? a : b;
  const account = state.session?.user?.id, shop = ctx.b.id;
  const page = document.createElement('div');
  app.innerHTML = `${hubHead(t('sh_import'), 'shortage')}<div id="matrixImportHost"></div>${navBar('stockhub')}`;
  app.querySelector('#matrixImportHost').append(page);
  page.innerHTML = `<div class="card"><label for="miText">${esc(L('మందు పేరు, పరిమాణం (ఒక్కో లైన్)','Medicine name, quantity (one per line)'))}</label>
    <textarea id="miText" rows="5" maxlength="30000" placeholder="Product A 500 mg, 2"></textarea><label for="miFile">${esc(L('TXT / CSV ఫైల్','TXT / CSV file'))}</label><input type="file" id="miFile" accept=".txt,.csv,text/plain,text/csv">
    <div class="err" id="miError" role="status"></div><div id="miReview"></div></div>
    <div class="card"><label for="miVoiceName">${esc(L("మందు పేరు చెప్పండి / సరిచూడండి","Dictate / correct medicine name"))}</label><input id="miVoiceName" maxlength="120" autocomplete="off"><label for="miVoiceQty">${esc(L("పరిమాణం","Quantity"))}</label><input id="miVoiceQty" inputmode="numeric" maxlength="6" autocomplete="off"><div id="miVoiceStatus" class="muted" role="status"></div></div>
    <section class="matrix-bottom-actions"><button type="button" class="btn secondary" id="miVoice">${esc(L("మందు పేరు మాట్లాడండి","Dictate medicine name"))}</button><button type="button" class="btn secondary" id="miAppend">${esc(L("లిస్టులో చేర్చండి","Add to review list"))}</button><button type="button" class="btn secondary" id="miCheck">${esc(L('తప్పులు పరిశీలించండి','Review list'))}</button><button type="button" class="btn" id="miSave" disabled>${esc(L('నిర్ధారించి నమోదు చేయండి','Confirm and save'))}</button></section>`;
  finish();
  const $=id=>page.querySelector('#'+id), live=()=>page.isConnected&&state.view==='shortageimport'&&state.selected===shop&&state.session?.user?.id===account;
  let rows=[], busy=false, fileGeneration=0, recognition=null, voiceGeneration=0;
  let observer=null;
  const voiceLabel=L('మందు పేరు మాట్లాడండి','Dictate medicine name');
  function stopVoice(){voiceGeneration++;const current=recognition;recognition=null;if(current){try{current.abort()}catch{}}$('miVoice').textContent=voiceLabel;}
  function disposeVoice(){stopVoice();observer?.disconnect();window.removeEventListener('pagehide',disposeVoice);}
  observer=new MutationObserver(()=>{if(!live())disposeVoice()});observer.observe(app,{childList:true});window.addEventListener('pagehide',disposeVoice);
  $('miVoice').addEventListener('click',()=>{
    if(busy||!live())return;
    if(recognition){stopVoice();return;}
    const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!SR){$('miVoiceStatus').textContent=L('మైక్ అందుబాటులో లేదు. పేరు టైప్ చేయండి.','Speech recognition is unavailable. Type the name.');return;}
    if(!confirm(L('బ్రౌజర్ వాయిస్ సేవకు ఆడియో వెళ్లవచ్చు. పేషెంట్ వివరాలు చెప్పవద్దు. కొనసాగించాలా?','Audio may be processed by the browser speech service. Do not say patient details. Continue?')))return;
    window.PharmaPageHelp?.reset();
    const token=++voiceGeneration;
    try{const r=new SR();recognition=r;r.lang=te?'te-IN':'en-IN';r.interimResults=false;r.maxAlternatives=1;r.continuous=false;
      r.onresult=e=>{if(!live()||token!==voiceGeneration||busy)return;const spoken=e.results[0][0].transcript;$('miVoiceName').value=spoken.slice(0,120);$('miVoiceStatus').textContent=L('పేరు, బలం సరిచూసి పరిమాణం ఇవ్వండి.','Check the name and strength, then enter quantity.');};
      r.onerror=()=>{if(live()&&token===voiceGeneration)$('miVoiceStatus').textContent=L('వాయిస్ అందలేదు. పేరు టైప్ చేయండి.','Voice input failed. Type the name.');};
      r.onend=()=>{if(token===voiceGeneration){recognition=null;$('miVoice').textContent=voiceLabel;}};
      r.start();$('miVoice').textContent=L('ఆపండి','Stop');
    }catch{stopVoice();$('miVoiceStatus').textContent=L('మైక్ ప్రారంభం కాలేదు.','Microphone did not start.');}
  });
  $('miAppend').addEventListener('click',()=>{
    if(busy||!live())return;stopVoice();
    try{$('miText').value=window.MatrixShortageImport.appendReviewedLine($('miText').value,$('miVoiceName').value,$('miVoiceQty').value);invalidate();$('miVoiceName').value='';$('miVoiceQty').value='';$('miVoiceStatus').textContent=L('పరిశీలించాల్సిన లిస్టులో చేర్చాం.','Added to the review list.');}
    catch{$('miVoiceStatus').textContent=L('మందు పేరు, సరైన పరిమాణం ఇవ్వండి (గరిష్ఠం 50 లైన్లు).','Enter a valid name and quantity (maximum 50 lines).');}
  });
  function invalidate(){fileGeneration++;rows=[];$('miReview').replaceChildren();$('miSave').disabled=true;$('miError').textContent='';}
  $('miText').addEventListener('input',invalidate);
  $('miFile').addEventListener('change',async()=>{
    const file=$('miFile').files[0]; if(!file||busy)return;
    invalidate(); const generation=fileGeneration;
    if(file.size>100000||!/\.(txt|csv)$/i.test(file.name)){ $('miError').textContent=L('TXT లేదా CSV మాత్రమే (100 KB లోపు).','TXT or CSV only (under 100 KB).');return; }
    try{const value=await file.text();if(!live()||busy||generation!==fileGeneration)return;if(value.length>30000)throw Error('size');$('miText').value=value;invalidate();}
    catch{if(live()&&generation===fileGeneration)$('miError').textContent=L('ఫైల్ చదవలేకపోయాం.','Cannot read file.');}
  });
  $('miCheck').addEventListener('click',()=>{
    if(busy)return;stopVoice();invalidate();
    try{rows=window.MatrixShortageImport.parse($('miText').value);}catch{ $('miError').textContent=L('గరిష్ఠంగా 50 లైన్లు.','Maximum 50 lines.');return;}
    if(!rows.length){$('miError').textContent=L('లిస్టు ఇవ్వండి.','Enter a list.');return;}
    for(const r of rows){const line=document.createElement('p');line.textContent=r.index+'. '+r.name+' · '+(r.qty??'?')+(r.valid?'':' — '+L('సరిచూడండి','Check'));$('miReview').append(line);}
    const ok=rows.every(r=>r.valid);$('miSave').disabled=!ok;
    if(!ok)$('miError').textContent=L('ప్రతి లైన్‌లో పేరు, పరిమాణం సరిచేయండి.','Correct the name and quantity on each line.');
  });
  $('miSave').addEventListener('click',async()=>{
    if(busy||!live()||!rows.length||!rows.every(r=>r.valid))return;
    if(!confirm(L('పేర్లు, బలాలు, పరిమాణాలు సరిచూశారా? షార్టేజ్‌లో నమోదు చేయాలా?','Have you checked names, strengths and quantities? Save to shortage?')))return;
    busy=true;stopVoice();for(const id of ['miSave','miCheck','miText','miFile','miVoice','miAppend','miVoiceName','miVoiceQty'])$(id).disabled=true;
    let done=0;let uncertain=false;
    for(const row of rows){
      if(!live())break;
      // The existing addShortage action performs the business permission checks.
      try{const {error}=await shopFn('addShortage',{skuId:null,name:row.name,qty:row.qty,customerName:'',customerPhone:null},shop);
        if(error){uncertain=true;break;}done++;
      }catch{uncertain=true;break;}
    }
    if(!live())return;
    if(done===rows.length&&!uncertain){state.flash={kind:'good',text:L('నమోదు పూర్తయింది: ','Saved: ')+done};state.view='shortage';state.short={tab:'open'};return render();}
    $('miError').textContent=L('నిర్ధారించిన నమోదు: ','Confirmed saved: ')+done+' / '+rows.length+'. '+L('మళ్లీ నమోదు చేసే ముందు షార్టేజ్ బుక్ పరిశీలించండి.','Check shortage book before retrying; the last request may have saved.');
    // Never blindly retry a possibly committed request.
    $('miSave').disabled=true;
  });
}
// Read-only existing medicine catalog; not the externally researched Drug Bank.
function renderDrugCatalog() {
  const ctx=hubCtx();if(!ctx)return;
  if(!MATRIX_STAGE||ctx.b.business_type!=='pharmacy'||!canBill(ctx.b)){state.view='business';return render();}
  const te=lang==='te',L=(a,b)=>te?a:b;
  const page=document.createElement('div'),shop=ctx.b.id,account=state.session?.user?.id;
  app.innerHTML=`${hubHead(L('మందుల కేటలాగ్','Medicine catalog'),'business')}<div id="catalogHost"></div>${navBar('stockhub')}`;
  app.querySelector('#catalogHost').append(page);
  page.innerHTML=`<p class="muted">${esc(L('ప్రస్తుత కేటలాగ్ ధరలు మాత్రమే. తాజా MRP పరిశోధన లేదా ప్రత్యామ్నాయ నిర్ధారణ కాదు.','Existing catalog prices only. Not current MRP research or verified substitution.'))}</p><div class="card" id="catalogSearch"></div><div id="catalogDetail" role="status"></div><section class="matrix-bottom-actions"><button class="btn secondary" type="button" id="catalogClear">${esc(L('మరో మందు వెతకండి','Search another medicine'))}</button></section>`;
  finish();
  const live=()=>page.isConnected&&state.selected===shop&&state.session?.user?.id===account&&state.view==='drugcatalog';
  const detail=page.querySelector('#catalogDetail');
  const search=mountSearch(page.querySelector('#catalogSearch'),{withStock:false,businessId:shop,onPick:sku=>{
    if(!live()||!sku)return;
    const fields=[[L('మందు','Medicine'),sku.brand_name],[L('కూర్పు','Composition'),sku.salt_composition],[L('రూపం','Dosage form'),sku.dosage_form],[L('ప్యాక్','Pack'),sku.pack_label],[L('షెడ్యూల్','Schedule'),sku.schedule],[L('కేటలాగ్ MRP','Catalog MRP'),sku.mrp!=null&&Number.isFinite(Number(sku.mrp))&&Number(sku.mrp)>=0?rupees(Math.round(Number(sku.mrp)*100)):null]];
    detail.innerHTML='<div class="card">'+fields.map(([label,value])=>'<p><b>'+esc(label)+'</b> · '+esc(value==null||value===''?L('తెలియదు','Unknown'):String(value))+'</p>').join('')+'<p class="muted">'+esc(L('ప్యాక్ లేబుల్ మరియు ప్రిస్క్రిప్షన్‌తో నిర్ధారించండి.','Verify against the pack label and prescription.'))+'</p></div>';
  }});
  page.querySelector('#catalogClear').addEventListener('click',()=>{if(!live())return;detail.replaceChildren();search.clear();search.focus();});
}
function renderShortageEntry() {
  const ctx = hubCtx(); if (!ctx) return;
  if (!MATRIX_STAGE || !canBill(ctx.b)) { state.view = 'shortage'; return render(); }
  app.innerHTML = `${hubHead(t('sh_add'), 'shortage')}<div class="card" id="shAdd"></div>${navBar('stockhub')}`;
  finish();
  openShortageAdd(ctx);
}
function openShortageAdd(ctx) {
  const box = app.querySelector('#shAdd');
  box.innerHTML = '<div id="shSearch"></div><div id="shForm"></div>';
  const show = (sku, name) => {
    box.querySelector('#shForm').innerHTML = `<h3>${esc(name)}</h3>
      <div class="row"><div><label for="shQty">${esc(t('qtyShort'))}</label><input id="shQty" inputmode="numeric" value="1"></div>
      <div><label for="shCust">${esc(t('customer'))} <span class="opt">${esc(t('optional'))}</span></label><input id="shCust" maxlength="120"></div></div>
      <label for="shPhone">${esc(t('phone'))} <span class="opt">${esc(t('optional'))}</span></label><input id="shPhone" type="tel" inputmode="numeric" maxlength="16">
      <div class="err" id="shAddErr"></div><button class="btn" type="button" id="shAddSave">${esc(t('save'))}</button>`;
    box.querySelector('#shAddSave').addEventListener('click', async () => {
      const qty = Number(box.querySelector('#shQty').value);
      if (!Number.isInteger(qty) || qty < 1) { box.querySelector('#shAddErr').textContent = t('badPacks'); return; }
      const raw = box.querySelector('#shPhone').value.trim();
      if (raw) { const p = R.validateIndianMobile(raw); if (!p.ok) { box.querySelector('#shAddErr').textContent = vmsg(p.message); return; } }
      const { error } = await shopFn('addShortage', { skuId: sku ? sku.id : null, name, qty, customerName: box.querySelector('#shCust').value.trim(), customerPhone: raw ? R.validateIndianMobile(raw).phone : null });
      if (error) { box.querySelector('#shAddErr').textContent = friendlyError(error); return; }
      if (MATRIX_STAGE && state.view === 'shortageentry') { state.view = 'shortage'; state.short = {tab:'open'}; return render(); }
      renderShortage();
    });
  };
  const search = mountSearch(box.querySelector('#shSearch'), { withStock: true, businessId: ctx.b.id, onPick: (sku) => show(sku, sku.brand_name), onAddNew: (q) => show(null, q.trim()) });
  search.focus();
}

// ---------------------------------------------------------------------------
// Patients
// ---------------------------------------------------------------------------
async function renderPatients() {
  const ctx = hubCtx(); if (!ctx) return;
  app.innerHTML = `${hubHead(t('h_patients'))}
    <input id="ptSearch" placeholder="🔍 ${esc(t('searchPatient'))}" value="${esc(state.ptQuery || '')}">
    <div id="ptList"><p class="muted">${esc(t('loading'))}</p></div>
    <button class="btn secondary" type="button" id="ptNew">${esc(t('newPatient'))}</button>
    ${navBar('patients')}`;
  finish();
  app.querySelector('#ptNew').addEventListener('click', () => { state.patientId = null; state.view = 'patient'; render(); });
  const { data, error } = await db.from('customers').select('id,name,phone,age,conditions,regular_medicines,refill_on').eq('business_id', ctx.b.id).order('name').limit(1000);
  const el = document.getElementById('ptList'); if (!el) return;
  if (error) { el.innerHTML = `<div class="notice error">${esc(friendlyError(error))}</div>`; return; }
  const all = data || [];
  const today = todayIST();
  const draw = () => {
    const q = (state.ptQuery || '').trim().toLowerCase();
    const rows = all.filter((p) => !q || p.name.toLowerCase().includes(q) || (p.phone || '').includes(q));
    rows.sort((a, b) => (a.refill_on || '9999').localeCompare(b.refill_on || '9999') || a.name.localeCompare(b.name));
    el.innerHTML = rows.slice(0, 200).map((p) => `<button type="button" class="result" data-pt="${esc(p.id)}"><b>${esc(p.name)}${p.age ? ', ' + p.age : ''}</b>
      ${p.refill_on ? `<span class="chip ${p.refill_on <= today ? 'chip-warn' : ''}" style="float:right">${esc(t('refill'))} ${esc(dateIST(p.refill_on + 'T00:00:00+05:30').slice(0, 5))}</span>` : ''}
      <span class="muted">${esc([p.conditions, p.regular_medicines].filter(Boolean).join(' · ') || p.phone || '')}</span></button>`).join('') || `<p class="muted">${esc(t('nothing'))}</p>`;
    el.querySelectorAll('[data-pt]').forEach((b) => b.addEventListener('click', () => { state.patientId = b.dataset.pt; state.view = 'patient'; render(); }));
  };
  app.querySelector('#ptSearch').addEventListener('input', (e) => { state.ptQuery = e.target.value; draw(); });
  draw();
}

async function renderPatient() {
  const ctx = hubCtx(); if (!ctx) return;
  const id = state.patientId;
  let p = { name: '', phone: '', age: '', conditions: '', regular_medicines: '', refill_on: '' };
  let billsHtml = '';
  let due = 0;
  if (id) {
    const [pr, br, dr] = await Promise.all([
      db.from('customers').select('id,name,phone,age,conditions,regular_medicines,refill_on').eq('id', id).maybeSingle(),
      db.from('sales_bills').select('id,invoice_number,billed_at,payable_paise,credit_paise,bill').eq('business_id', ctx.b.id).eq('customer_id', id).order('billed_at', { ascending: false }).limit(20),
      db.rpc('customer_dues', { p_business: ctx.b.id }),
    ]);
    if (pr.data) p = pr.data;
    due = Number(((dr.data || []).find((r) => r.customer_id === id) || {}).due_paise || 0);
    state.patientBills = br.data || [];
    billsHtml = state.patientBills.map((b, i) => `<button type="button" class="result" data-pb="${i}"><b>${esc(b.invoice_number)}</b> <span class="muted">${esc(dateIST(b.billed_at))} · ${esc(rupees(b.payable_paise))}</span></button>`).join('');
  }
  app.innerHTML = `${hubHead(id ? p.name : t('newPatient').replace('+ ', ''), 'patients')}
    ${id ? `<div class="boxes"><div><b>${state.patientBills.length}</b><span>${esc(t('bills'))}</span></div><div><b class="${due > 0 ? 'warn' : ''}">${esc(rupees(due))}</b><span>${esc(t('due'))}</span></div></div>` : ''}
    <div class="card">
      <label for="pName">${esc(t('name'))}</label><input id="pName" maxlength="120" value="${esc(p.name)}">
      <div class="row"><div><label for="pPhone">${esc(t('phone'))}</label><input id="pPhone" type="tel" inputmode="numeric" maxlength="16" value="${esc(p.phone || '')}"></div>
      <div><label for="pAge">${esc(t('age'))}</label><input id="pAge" inputmode="numeric" maxlength="3" value="${esc(p.age ?? '')}"></div></div>
      <label for="pCond">${esc(t('conditions'))}</label><input id="pCond" maxlength="200" value="${esc(p.conditions || '')}">
      <label for="pMeds">${esc(t('regularMeds'))}</label><input id="pMeds" maxlength="300" value="${esc(p.regular_medicines || '')}">
      <label for="pRefill">${esc(t('refillOn'))}</label><input id="pRefill" type="date" value="${esc(p.refill_on || '')}">
      <div class="err" id="pErr"></div><button class="btn" type="button" id="pSave">${esc(t('save'))}</button>
      ${id && p.phone ? `<a class="btn secondary" style="text-align:center;text-decoration:none" target="_blank" rel="noopener" href="${esc(waLink(p.phone, `${lang === 'te' ? 'మీకు ఒక రిమైండర్ ఉంది. దయచేసి మీ ఫార్మసీని సంప్రదించండి.' : 'You have a reminder. Please contact your pharmacy.'}`.trim()))}">${esc(t('remind'))}</a>` : ''}
    </div>
    ${billsHtml}
    ${id ? '<div id="ptPhotos"></div>' : ''}
    ${navBar('patients')}`;
  finish();
  if (id) {
    patientPhotosHtml(ctx, id).then((html) => {
      const box = document.getElementById('ptPhotos'); if (!box) return;
      box.innerHTML = html;
      wireThumbs('patient');
      const btn = box.querySelector('#ptPhoto');
      if (btn) btn.addEventListener('click', () => { state.photos = { kind: 'prescription', customerId: id, back: 'patient' }; state.view = 'photos'; render(); });
    });
  }
  app.querySelectorAll('[data-pb]').forEach((b) => b.addEventListener('click', () => {
    const r = state.patientBills[Number(b.dataset.pb)];
    state.receipt = { bill: r.bill, copy: 'duplicate', queued: false, phone: p.phone };
    state.view = 'receipt';
    render();
  }));
  app.querySelector('#pSave').addEventListener('click', async () => {
    const err = app.querySelector('#pErr');
    const name = app.querySelector('#pName').value.trim();
    const raw = app.querySelector('#pPhone').value.trim();
    const ageText = app.querySelector('#pAge').value.trim();
    if (name.length < 1) { err.textContent = t('name'); return; }
    let phone = null;
    if (raw) { const v = R.validateIndianMobile(raw); if (!v.ok) { err.textContent = vmsg(v.message); return; } phone = v.phone; }
    const age = ageText === '' ? null : Number(ageText);
    if (age !== null && !(Number.isInteger(age) && age >= 0 && age <= 120)) { err.textContent = t('age'); return; }
    const row = { name, phone, age, conditions: app.querySelector('#pCond').value.trim() || null, regular_medicines: app.querySelector('#pMeds').value.trim() || null, refill_on: app.querySelector('#pRefill').value || null };
    const res = id ? await db.from('customers').update(row).eq('id', id) : await db.from('customers').insert({ business_id: ctx.b.id, ...row });
    if (res.error) { err.textContent = friendlyError(res.error); return; }
    state.flash = { kind: 'good', text: `✓ ${name}` };
    state.view = 'patients';
    render();
  });
}

// ---------------------------------------------------------------------------
// Schedule H1 / X register (owner)
// ---------------------------------------------------------------------------
async function renderSchedule() {
  const ctx = hubCtx(); if (!ctx) return;
  if (!isOwner(ctx)) { state.view = 'business'; return render(); }
  const st = state.sched || (state.sched = { tab: 'register', month: todayIST().slice(0, 7) });
  app.innerHTML = `${hubHead(t('h_schedule'), 'business')}
    <div class="tabs"><button type="button" data-tab="register" class="${st.tab === 'register' ? 'active' : ''}">${esc(t('register'))}</button><button type="button" data-tab="alerts" class="${st.tab === 'alerts' ? 'active' : ''}">${esc(t('regAlerts'))} <span id="regAlertCount"></span></button></div>
    <input type="month" id="scMonth" value="${esc(st.month)}">
    <div id="scList"><p class="muted">${esc(t('loading'))}</p></div>
    ${navBar('business')}`;
  finish();
  app.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { st.tab = b.dataset.tab; renderSchedule(); }));
  app.querySelector('#scMonth').addEventListener('change', (e) => { if (e.target.value) { st.month = e.target.value; renderSchedule(); } });
  const from = new Date(`${st.month}-01T00:00:00+05:30`).toISOString();
  const to = new Date(`${addMonths(st.month + '-01', 1)}T00:00:00+05:30`).toISOString();
  const { data, error } = await db.from('schedule_register').select('*').eq('business_id', ctx.b.id).gte('created_at', from).lt('created_at', to).order('created_at', { ascending: false });
  const el = document.getElementById('scList'); if (!el) return;
  if (error) { el.innerHTML = `<div class="notice error">${esc(friendlyError(error))}</div>`; return; }
  const rows = data || [];
  const key = (r) => `${r.patient_name.trim().toLowerCase()}|${r.drug_name.trim().toLowerCase()}`;
  const repeats = rows.filter((r) => rows.some((o) => o !== r && key(o) === key(r) && Math.abs(Date.parse(o.created_at) - Date.parse(r.created_at)) <= 7 * 86400000));
  setText('regAlertCount', repeats.length ? `(${repeats.length})` : '');
  const line = (r) => `<div class="li"><div>${esc(r.drug_name)} · ${r.quantity}<small>${esc(r.patient_name)} · ${esc(r.prescriber_name)} · ${esc(dateIST(r.created_at))} · ${esc(r.invoice_number)}</small></div><span class="chip">${esc(r.schedule)}</span></div>`;
  if (st.tab === 'alerts') {
    el.innerHTML = repeats.map((r) => `<div class="notice warn">⚠ ${esc(t('repeat7'))}: ${esc(r.patient_name)} · ${esc(r.drug_name)} · ${esc(dateIST(r.created_at))}</div>`).join('') || `<p class="muted">${esc(t('nothing'))}</p>`;
    return;
  }
  el.innerHTML = (rows.map(line).join('') || `<p class="muted">${esc(t('nothing'))}</p>`) + (rows.length ? `<button class="btn secondary" type="button" id="scCsv">${esc(t('download'))}</button>` : '');
  const csv = app.querySelector('#scCsv');
  if (csv) csv.addEventListener('click', () => downloadCsv(`schedule-register-${st.month}.csv`, [
    ['Date', 'Bill', 'Schedule', 'Drug', 'Batch', 'Quantity', 'Patient', 'Patient address', 'Doctor', 'Doctor address'],
    ...rows.map((r) => [dateIST(r.created_at), r.invoice_number, r.schedule, r.drug_name, r.batch_no, r.quantity, r.patient_name, r.patient_address || '', r.prescriber_name, r.prescriber_address]),
  ]));
}
