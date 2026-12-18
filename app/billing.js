'use strict';
/* Billing, stock entry, stock list, bill history and receipt screens.
 * Loaded before the main script in index.html; uses its globals (db, state, t, esc, rupees,
 * render, friendlyError, R) only inside functions, at call time. */

const BILL_TEXT = {
  te: {
    newBillTitle: 'కొత్త బిల్లు', customer: 'కస్టమర్', tier: 'కస్టమర్ రకం', custName: 'పేరు', custPhone: 'ఫోన్',
    tier_walk_in: 'సాధారణ', tier_regular: 'రెగ్యులర్', tier_chronic: 'దీర్ఘకాల వ్యాధి', tier_senior: 'వృద్ధులు', tier_special: 'ప్రత్యేక',
    searchMed: 'మందు పేరు వెతకండి', scanMed: 'ఫోటోతో వెతకండి', scanReading: 'చదువుతోంది…', scanNone: 'పేరు దొరకలేదు', searchHint: 'కనీసం 2 అక్షరాలు', inStock: 'స్టాక్:', noStock: 'స్టాక్ లేదు', notFound: 'దొరకలేదు.',
    addNewMed: '+ కొత్త మందు కేటలాగ్‌లో చేర్చండి', strip: 'స్ట్రిప్ / ప్యాక్', loose: 'విడిగా', qty: 'పరిమాణం', chooseBatch: 'బ్యాచ్ (ముందు expiry అయ్యేది ముందు)',
    add: 'బిల్లులో చేర్చు', cancel: 'రద్దు', distOpt: 'డిస్ట్రిబ్యూటర్', patientAsked: '🔔 పేషెంట్ అడిగారు', askName: 'పేరు', askPhone: 'ఫోన్', askSaved: 'షార్టేజ్ బుక్‌లో చేర్చాం · వచ్చాక గుర్తు చేస్తాం', noBatches: 'ఈ మందుకు స్టాక్ లేదు. ముందు స్టాక్ ఎంటర్ చేయండి.', addStockNow: 'స్టాక్ ఎంటర్ చేయండి',
    moreThanBatch: 'ఈ బ్యాచ్‌లో అంత స్టాక్ లేదు. ఉన్నది:', items: 'మందులు', noItems: 'ఇంకా మందులు చేర్చలేదు.', remove: 'తీసివేయి',
    disc: 'డిస్కౌంట్', auto: 'ఆటో', billDisc: 'మొత్తం బిల్లు డిస్కౌంట్', grossMrp: 'MRP మొత్తం', discount: 'డిస్కౌంట్', taxable: 'పన్ను విలువ',
    roundOff: 'రౌండ్ ఆఫ్', payable: 'చెల్లించాల్సింది', payment: 'చెల్లింపు', cash: 'నగదు', upi: 'UPI', card: 'కార్డ్', credit: 'అప్పు', split: 'విభజన',
    cashReceived: 'అందిన నగదు', change: 'తిరిగి ఇవ్వాల్సింది', h1Title: 'Schedule H1 / X రిజిస్టర్ (తప్పనిసరి)', patientName: 'పేషెంట్ పేరు',
    patientAddress: 'పేషెంట్ చిరునామా', doctorName: 'డాక్టర్ పేరు', doctorAddress: 'డాక్టర్ / క్లినిక్ చిరునామా', saveBill: 'బిల్లు సేవ్ చేయి',
    saving: 'సేవ్ అవుతోంది…', creditNeedsCustomer: 'అప్పుకు కస్టమర్ పేరు లేదా ఫోన్ కావాలి.', savedBill: 'బిల్లు సేవ్ అయింది',
    queued: 'ఇంటర్నెట్ లేదు — బిల్లు ఫోన్‌లో భద్రంగా ఉంది, నెట్ వచ్చాక ఆటోమేటిక్‌గా సేవ్ అవుతుంది.', pendingSync: 'సింక్ కావాల్సిన బిల్లులు:',
    print: 'ప్రింట్', printRawbt: 'థర్మల్ ప్రింటర్ (RawBT యాప్)', shareWa: 'WhatsApp బిల్లు సమాచారం (మందుల వివరాలు లేకుండా)', anotherBill: 'ఇంకో బిల్లు', duplicateCopy: 'డూప్లికేట్ కాపీ',
    stockInTitle: 'స్టాక్ ఎంటర్ (కొనుగోలు)', batchNo: 'బ్యాచ్ నంబర్', expiry: 'Expiry (MM/YY)', mrpPack: 'MRP (ఒక ప్యాక్‌కు ₹)',
    ratePack: 'కొనుగోలు ధర (ఒక ప్యాక్‌కు ₹)', ratePackGst: 'కొనుగోలు ధర, GST లేకుండా (ఒక ప్యాక్‌కు ₹)', packs: 'ప్యాక్‌ల సంఖ్య', freePacks: 'ఉచిత ప్యాక్‌లు', gstRate: 'GST %',
    saveStock: 'స్టాక్ సేవ్ చేయి', stockSaved: 'స్టాక్ సేవ్ అయింది', badExpiry: 'Expiry సరిగ్గా ఇవ్వండి (ఉదా: 08/28).', expiredStock: 'ఇది ఇప్పటికే expiry అయింది.',
    badAmount: 'సరైన మొత్తం ఇవ్వండి.', badPacks: 'ప్యాక్‌ల సంఖ్య సరిగ్గా ఇవ్వండి.', stockTitle: 'స్టాక్', nearExpiry: 'త్వరలో expiry', expired: 'Expiry అయింది',
    noStockYet: 'ఇంకా స్టాక్ లేదు.', historyTitle: 'పాత బిల్లులు', noBills: 'ఇంకా బిల్లులు లేవు.', newMedTitle: 'కొత్త మందు', medName: 'మందు పేరు (బ్రాండ్ + బలం)',
    salt: 'సాల్ట్ / కాంపోజిషన్', form: 'రూపం', packSize: 'ఒక ప్యాక్‌లో (మాత్రలు / ml / g)', schedule: 'Schedule', category: 'రకం',
    cat_branded: 'బ్రాండెడ్', cat_generic: 'జెనెరిక్', cat_otc: 'OTC', cat_surgical: 'సర్జికల్', saveMed: 'మందు సేవ్ చేయి', unverified: 'పరిశీలన కావాలి',
    f_Tab: 'మాత్ర', f_Cap: 'క్యాప్సూల్', f_Syp: 'సిరప్', f_Inj: 'ఇంజెక్షన్', f_Oint: 'ఆయింట్‌మెంట్', f_Drops: 'డ్రాప్స్', f_Other: 'ఇతర',
    prescriptionNeeded: 'ప్రిస్క్రిప్షన్ చూడండి', units: 'యూనిట్లు',
  },
  en: {
    newBillTitle: 'New bill', customer: 'Customer', tier: 'Customer type', custName: 'Name', custPhone: 'Phone',
    tier_walk_in: 'Walk-in', tier_regular: 'Regular', tier_chronic: 'Chronic', tier_senior: 'Senior citizen', tier_special: 'Special',
    searchMed: 'Search medicine', scanMed: 'Search by photo', scanReading: 'Reading…', scanNone: 'Name not read', searchHint: 'At least 2 letters', inStock: 'Stock:', noStock: 'No stock', notFound: 'Not found.',
    addNewMed: '+ Add a new medicine to the catalog', strip: 'Strip / pack', loose: 'Loose', qty: 'Quantity', chooseBatch: 'Batch (earliest expiry first)',
    add: 'Add to bill', cancel: 'Cancel', distOpt: 'Distributor', patientAsked: '🔔 Patient asked', askName: 'Name', askPhone: 'Phone', askSaved: 'Added to shortage book · reminder when it arrives', noBatches: 'No stock for this medicine. Enter stock first.', addStockNow: 'Enter stock',
    moreThanBatch: 'Not enough in this batch. Available:', items: 'Items', noItems: 'No items yet.', remove: 'Remove',
    disc: 'Discount', auto: 'Auto', billDisc: 'Whole-bill discount', grossMrp: 'MRP total', discount: 'Discount', taxable: 'Taxable value',
    roundOff: 'Round off', payable: 'Payable', payment: 'Payment', cash: 'Cash', upi: 'UPI', card: 'Card', credit: 'Credit', split: 'Split',
    cashReceived: 'Cash received', change: 'Change to return', h1Title: 'Schedule H1 / X register (required)', patientName: 'Patient name',
    patientAddress: 'Patient address', doctorName: 'Doctor name', doctorAddress: 'Doctor / clinic address', saveBill: 'Save bill',
    saving: 'Saving…', creditNeedsCustomer: 'Credit needs a customer name or phone.', savedBill: 'Bill saved',
    queued: 'No internet — the bill is safe on this phone and will save automatically when the internet is back.', pendingSync: 'Bills waiting to sync:',
    print: 'Print', printRawbt: 'Thermal printer (RawBT app)', shareWa: 'WhatsApp bill notice (no medicine details)', anotherBill: 'Another bill', duplicateCopy: 'Duplicate copy',
    stockInTitle: 'Enter stock (purchase)', batchNo: 'Batch number', expiry: 'Expiry (MM/YY)', mrpPack: 'MRP (₹ per pack)',
    ratePack: 'Purchase rate (₹ per pack)', ratePackGst: 'Purchase rate before GST (₹ per pack)', packs: 'Number of packs', freePacks: 'Free packs', gstRate: 'GST %',
    saveStock: 'Save stock', stockSaved: 'Stock saved', badExpiry: 'Enter a valid expiry (e.g. 08/28).', expiredStock: 'This batch has already expired.',
    badAmount: 'Enter a valid amount.', badPacks: 'Enter a valid number of packs.', stockTitle: 'Stock', nearExpiry: 'Expiring soon', expired: 'Expired',
    noStockYet: 'No stock yet.', historyTitle: 'Bill history', noBills: 'No bills yet.', newMedTitle: 'New medicine', medName: 'Medicine name (brand + strength)',
    salt: 'Salt / composition', form: 'Form', packSize: 'Per pack (tablets / ml / g)', schedule: 'Schedule', category: 'Category',
    cat_branded: 'Branded', cat_generic: 'Generic', cat_otc: 'OTC', cat_surgical: 'Surgical', saveMed: 'Save medicine', unverified: 'Needs review',
    f_Tab: 'Tablet', f_Cap: 'Capsule', f_Syp: 'Syrup', f_Inj: 'Injection', f_Oint: 'Ointment', f_Drops: 'Drops', f_Other: 'Other',
    prescriptionNeeded: 'Check prescription', units: 'units',
  },
};

const PENDING_KEY = 'bh_pending_bills';
const FORMS = ['Tab', 'Cap', 'Syp', 'Inj', 'Oint', 'Drops', 'Other'];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function Eng() { return window.BillingEngine; }
function bizCtx() {
  const m = state.memberships.find((x) => x.business.id === state.selected);
  return m ? { m, b: m.business } : null;
}
// Run a functions-library action for the open shop (lib/bharoseFunctions.js).
function shopFn(name, args, bizId) {
  const id = bizId || (bizCtx() || { b: {} }).b.id;
  return BharoseFn.call(name, { db, bizId: id }, args);
}
function billSettings(b) {
  return Eng().pharmacy.pharmacySettings({ gstBilling: b.gst_billing === true, invoicePrefix: b.invoice_prefix || '', maxDiscountPercent: Number(b.max_discount_percent ?? 20) });
}
function mmyy(iso) { return iso ? `${iso.slice(5, 7)}/${iso.slice(2, 4)}` : '-'; }
function skuForEngine(s) {
  return { id: s.id, name: s.brand_name, packSize: s.pack_size, dosageForm: s.dosage_form, gstRate: Number(s.gst_rate ?? 5), hsn: s.hsn || null, schedule: s.schedule || 'none', category: s.category || 'branded' };
}
function packsLabel(units, packSize) {
  if (packSize <= 1) return String(units);
  const p = Math.trunc(units / packSize);
  const r = units % packSize;
  if (!r) return String(p);
  return p ? `${p} + ${r} ${t('loose')}` : `${r} ${t('loose')}`;
}
function looseAllowed(sku) { return ['Tab', 'Cap'].includes(sku.dosage_form) && sku.pack_size > 1; }
function parsePaise(text) {
  const s = String(text ?? '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Eng().toPaise(s);
}
function shopFor(b) {
  return { name: b.trade_name, address: b.address, phone: b.phone, gstin: b.gstin, drugLicence: [b.drug_licence_1, b.drug_licence_2].filter(Boolean).join(', ') };
}
function isNetworkError(err) {
  if (!navigator.onLine) return true;
  const msg = String((err && err.message) || '');
  return !(err && err.code) && /fetch|network|load failed/i.test(msg);
}
function backButton(to) {
  return `<button class="btn secondary noprint" type="button" data-back="${to}" style="margin:0 0 14px">${esc(t('back'))}</button>`;
}
function wireBack() {
  app.querySelectorAll('[data-back]').forEach((el) => el.addEventListener('click', () => { state.view = el.dataset.back; render(); }));
}

// ---------------------------------------------------------------------------
// Offline queue: bills finalized on the phone are kept until the server has them.
// save_sales_bill is idempotent on clientBillId, so retrying is always safe.
// ---------------------------------------------------------------------------
function pendingBills() {
  try { return JSON.parse(localStorage.getItem(PENDING_KEY) || '[]'); } catch { return []; }
}
function setPendingBills(list) { localStorage.setItem(PENDING_KEY, JSON.stringify(list)); }
let flushing = false;
async function flushPendingBills() {
  if (flushing || !state.session || !navigator.onLine) return;
  flushing = true;
  try {
    const left = [];
    for (const item of pendingBills()) {
      const { error } = await db.rpc('save_sales_bill', { p_business: item.businessId, p_bill: item.bill, p_register: item.register || [] });
      if (error) { item.lastError = error.message; left.push(item); }
    }
    setPendingBills(left);
  } finally {
    flushing = false;
  }
}
window.addEventListener('online', () => { flushPendingBills(); });

// ---------------------------------------------------------------------------
// Medicine search (shared by billing and stock entry)
// ---------------------------------------------------------------------------
function mountSearch(container, { withStock, businessId, onPick, onAddNew }) {
  container.innerHTML = `
    <label for="skuSearch">${esc(t('searchMed'))} <span class="opt">${esc(t('searchHint'))}</span></label>
    <div class="searchrow"><input id="skuSearch" type="search" autocomplete="off" spellcheck="false" enterkeyhint="search">${BharoseNative.isApp
      ? `<label class="btn secondary scanbtn" aria-label="${esc(t('scanMed'))}">📷<input type="file" id="skuScan" accept="image/*" capture="environment" hidden></label>` : ''}</div>
    <div id="skuGuess" class="chips"></div>
    <div id="skuResults"></div>`;
  const input = container.querySelector('#skuSearch');
  const out = container.querySelector('#skuResults');
  let timer = null;
  let seq = 0;
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 250); });
  // Android app: photo of the strip/box → text read on the phone (offline) → name guesses.
  const scan = container.querySelector('#skuScan');
  const guess = container.querySelector('#skuGuess');
  const searchFor = (q) => { input.value = q; clearTimeout(timer); run(); };
  if (scan) scan.addEventListener('change', async () => {
    const file = scan.files && scan.files[0]; scan.value = '';
    if (!file) return;
    guess.innerHTML = `<span class="muted">${esc(t('scanReading'))}</span>`;
    let names = [];
    try { names = OcrGuess.medicineGuesses(await BharoseNative.readText((await compressPhoto(file)).blob)); } catch (e) { console.warn('scan', e); }
    if (!names.length) { guess.innerHTML = `<span class="warn-text">${esc(t('scanNone'))}</span>`; input.focus(); return; }
    guess.innerHTML = names.map((n, i) => `<button type="button" class="rxchip ${i ? '' : 'on'}" data-guess="${esc(n)}">${esc(n)}</button>`).join('');
    guess.querySelectorAll('[data-guess]').forEach((b) => b.addEventListener('click', () => {
      guess.querySelectorAll('.on').forEach((x) => x.classList.remove('on')); b.classList.add('on'); searchFor(b.dataset.guess);
    }));
    searchFor(names[0]);
  });
  async function run() {
    const q = input.value.trim();
    const my = ++seq;
    if (q.length < 2) { out.innerHTML = ''; return; }
    const { data, error } = await shopFn('findMedicine', { query: q, withStock: !!withStock }, businessId);
    if (my !== seq) return;
    if (error) { out.innerHTML = `<div class="notice error">${esc(friendlyError(error))}</div>`; return; }
    const rows = data.items;
    const byId = Object.fromEntries(rows.map((x) => [x.id, x]));
    // A shop that never entered stock: say nothing about stock rather than "no stock".
    const showStock = withStock && data.stockTracked !== false;
    out.innerHTML = (rows.length ? rows.map((s) => `
      <button type="button" class="result" data-id="${esc(s.id)}">
        <b>${esc(s.brand_name)}</b>
        ${s.schedule && s.schedule !== 'none' ? `<span class="badge b-pending">${esc(s.schedule)}</span>` : ''}
        ${s.verified === false ? `<span class="badge b-suspended">${esc(t('unverified'))}</span>` : ''}
        <span class="muted">${esc(s.pack_label)} · MRP ${esc(rupees(Math.round(Number(s.mrp) * 100)))}${showStock ? ` · ${s.stock_units ? `${esc(t('inStock'))} ${esc(packsLabel(s.stock_units, s.pack_size))}` : `<span class="warn-text">${esc(t('noStock'))}</span>`}` : ''}</span>
      </button>`).join('') : `<p class="muted">${esc(t('notFound'))}</p>`)
      + (onAddNew ? `<button type="button" class="linkbtn" id="addNewMed">${esc(t('addNewMed'))}</button>` : '');
    out.querySelectorAll('[data-id]').forEach((btn) => btn.addEventListener('click', () => onPick(byId[btn.dataset.id])));
    const addNew = out.querySelector('#addNewMed');
    if (addNew) addNew.addEventListener('click', () => onAddNew(q));
  }
  return { focus: () => input.focus(), clear: () => { clearTimeout(timer); seq++; input.value = ''; out.innerHTML = ''; if (guess) guess.innerHTML = ''; } };
}

// ---------------------------------------------------------------------------
// New bill
// ---------------------------------------------------------------------------
function newBillState() {
  return {
    clientBillId: Eng().createBillId(),
    customer: { tier: 'walk_in', name: '', phone: '' },
    items: [],
    billDiscount: 0,
    payMode: 'cash',
    cashReceived: '',
    split: { cash: '', upi: '', card: '', credit: '' },
    register: { patientName: '', patientAddress: '', prescriberName: '', prescriberAddress: '' },
    nextKey: 1,
  };
}

function computeDraft(b) {
  const E = Eng();
  const st = state.bill;
  const settings = billSettings(b);
  const lines = [];
  const notices = [];
  let error = null;
  for (const it of st.items) {
    try {
      const r = E.pharmacy.pharmacyLine({
        sku: skuForEngine(it.sku),
        batch: { batchNo: it.batch.batch_no, expiry: it.batch.expiry, mrpPaise: it.batch.mrp_paise, costPaise: it.batch.cost_paise },
        sale: { lineId: it.key, mode: it.mode, quantity: it.quantity, discount: it.discount == null ? null : { percent: it.discount } },
      }, { today: new Date(), customer: { tier: st.customer.tier }, taxMode: settings.taxMode, discountRules: b.discount_rules || undefined });
      it.autoPercent = r.autoDiscount ? r.autoDiscount.percent : null;
      lines.push(r.line);
      for (const n of r.notices) notices.push(n);
    } catch (e) {
      error = e.message;
    }
  }
  let computed = null;
  if (lines.length && !error) {
    try {
      computed = E.computeBill({ lines, billDiscount: st.billDiscount > 0 ? { percent: st.billDiscount } : null }, settings);
    } catch (e) {
      error = e.message;
    }
  }
  const needsRegister = lines.some((l) => ['H1', 'X'].includes(l.meta.schedule));
  return { settings, lines, notices, computed, error, needsRegister };
}

function paymentsFor(payable) {
  const st = state.bill;
  if (st.payMode === 'split') {
    const out = [];
    for (const mode of ['cash', 'upi', 'card', 'credit']) {
      const p = parsePaise(st.split[mode]);
      if (p && p > 0) out.push({ mode, amountPaise: p });
    }
    return out;
  }
  if (st.payMode === 'cash') {
    const rec = parsePaise(st.cashReceived);
    return [{ mode: 'cash', amountPaise: rec && rec >= payable ? rec : payable }];
  }
  return payable > 0 ? [{ mode: st.payMode, amountPaise: payable }] : [];
}

function renderBill() {
  const ctx = bizCtx();
  if (!ctx || !canBill(ctx.b) || ctx.b.app_mode === 'stock') { state.view = 'business'; return render(); }
  if (!state.bill) state.bill = newBillState();
  const st = state.bill;
  const tiers = ['walk_in', 'regular', 'chronic', 'senior', 'special'];
  app.innerHTML = `
    ${flashHtml()}
    ${backButton('business')}
    <h2>${esc(t('newBillTitle'))} · ${esc(ctx.b.trade_name)}</h2>
    ${rxChipsHtml(st)}
    <div class="card"><div id="searchBox"></div><div id="picker"></div></div>
    <div class="card"><h3>${esc(t('items'))}</h3><div id="items"></div></div>
    <div class="card">
      <h3>${esc(t('customer'))}</h3>
      <label for="cTier">${esc(t('tier'))}</label>
      <select id="cTier">${tiers.map((x) => `<option value="${x}" ${st.customer.tier === x ? 'selected' : ''}>${esc(t('tier_' + x))}</option>`).join('')}</select>
      <div class="row">
        <div><label for="cName">${esc(t('custName'))} <span class="opt">${esc(t('optional'))}</span></label><input id="cName" value="${esc(st.customer.name)}" maxlength="120"></div>
        <div><label for="cPhone">${esc(t('custPhone'))} <span class="opt">${esc(t('optional'))}</span></label><input id="cPhone" type="tel" inputmode="numeric" value="${esc(st.customer.phone)}" maxlength="16"></div>
      </div>
    </div>
    <div class="card" id="registerCard">
      <h3>${esc(t('h1Title'))}</h3>
      <label for="rPatient">${esc(t('patientName'))}</label><input id="rPatient" value="${esc(st.register.patientName)}" maxlength="120">
      <label for="rPatientAddr">${esc(t('patientAddress'))} <span class="opt">${esc(t('optional'))}</span></label><input id="rPatientAddr" value="${esc(st.register.patientAddress)}" maxlength="200">
      <label for="rDoctor">${esc(t('doctorName'))}</label><input id="rDoctor" value="${esc(st.register.prescriberName)}" maxlength="120">
      <label for="rDoctorAddr">${esc(t('doctorAddress'))}</label><input id="rDoctorAddr" value="${esc(st.register.prescriberAddress)}" maxlength="200">
    </div>
    <div class="card" id="totals"></div>
    <div class="card">
      <h3>${esc(t('payment'))}</h3>
      <div class="seg" id="payModes">${['cash', 'upi', 'card', 'credit', 'split'].map((m) => `<button type="button" data-pay="${m}" class="${st.payMode === m ? 'active' : ''}">${esc(t(m))}</button>`).join('')}</div>
      <div id="payCash"><label for="cashRec">${esc(t('cashReceived'))} <span class="opt">${esc(t('optional'))}</span></label><input id="cashRec" inputmode="decimal" value="${esc(st.cashReceived)}"><div class="ok" id="changeOut"></div></div>
      <div id="paySplit" class="row" style="flex-wrap:wrap">${['cash', 'upi', 'card', 'credit'].map((m) => `<div style="min-width:45%"><label for="sp_${m}">${esc(t(m))}</label><input id="sp_${m}" inputmode="decimal" data-split="${m}" value="${esc(st.split[m])}"></div>`).join('')}</div>
      <div class="err" id="saveErr"></div>
      <button class="btn" type="button" id="saveBtn">${esc(t('saveBill'))}</button>
    </div>`;
  wireBack();
  const $ = (id) => app.querySelector('#' + id);
  $('cTier').addEventListener('change', () => { st.customer.tier = $('cTier').value; refreshBill(); });
  $('cName').addEventListener('input', () => { st.customer.name = $('cName').value; });
  $('cPhone').addEventListener('input', () => { st.customer.phone = $('cPhone').value; });
  const regMap = { rPatient: 'patientName', rPatientAddr: 'patientAddress', rDoctor: 'prescriberName', rDoctorAddr: 'prescriberAddress' };
  for (const [id, key] of Object.entries(regMap)) $(id).addEventListener('input', () => { st.register[key] = $(id).value; });
  app.querySelectorAll('[data-pay]').forEach((btn) => btn.addEventListener('click', () => {
    st.payMode = btn.dataset.pay;
    app.querySelectorAll('[data-pay]').forEach((x) => x.classList.toggle('active', x === btn));
    refreshBill();
  }));
  $('cashRec').addEventListener('input', () => { st.cashReceived = $('cashRec').value; refreshBill(); });
  app.querySelectorAll('[data-split]').forEach((el) => el.addEventListener('input', () => { st.split[el.dataset.split] = el.value; }));
  $('saveBtn').addEventListener('click', saveBill);
  const search = mountSearch($('searchBox'), {
    withStock: true,
    businessId: ctx.b.id,
    onPick: (sku) => openPicker(sku, search),
    onAddNew: (q) => { state.newMed = { name: q, returnTo: 'bill' }; state.view = 'newmed'; render(); },
  });
  wireRxChips(st, search);
  refreshBill();
}

async function openPicker(sku, search) {
  const ctx = bizCtx();
  const box = app.querySelector('#picker');
  box.innerHTML = `<p class="muted">${esc(t('loading'))}</p>`;
  const { data, error } = await shopFn('stockBatches', { skuId: sku.id });
  if (error) { box.innerHTML = `<div class="notice error">${esc(friendlyError(error))}</div>`; return; }
  const E = Eng();
  const batches = data || [];
  const suggestion = batches.length ? E.pharmacy.suggestBatches(batches.map((b) => ({ batchNo: b.batch_no, expiry: b.expiry, stockUnits: b.stock_units })), 1, new Date()) : null;
  const usable = batches.filter((b) => !suggestion.skipped.some((s) => s.batchNo === b.batch_no));
  if (!usable.length) {
    box.innerHTML = `<div class="notice warn"><b>${esc(sku.brand_name)}</b><br>${esc(t('noBatches'))}</div>
      <div class="row"><button class="btn secondary" type="button" id="pkCancel">${esc(t('cancel'))}</button><button class="btn" type="button" id="pkStock">${esc(t('addStockNow'))}</button></div>
      <details class="card" id="pkAsk"><summary>${esc(t('patientAsked'))}</summary>
        <div class="row"><div><label for="akName">${esc(t('askName'))} <span class="opt">${esc(t('optional'))}</span></label><input id="akName" maxlength="120" value="${esc((state.bill && state.bill.customer.name) || '')}"></div>
        <div><label for="akPhone">${esc(t('askPhone'))}</label><input id="akPhone" type="tel" inputmode="numeric" maxlength="16" value="${esc((state.bill && state.bill.customer.phone) || '')}"></div></div>
        <div class="err" id="akErr"></div><button class="btn" type="button" id="akSave">${esc(t('save'))}</button></details>`;
    box.querySelector('#pkCancel').addEventListener('click', () => { box.innerHTML = ''; });
    box.querySelector('#akSave').addEventListener('click', async () => {
      const p = R.validateIndianMobile(box.querySelector('#akPhone').value.trim());
      if (!p.ok) { box.querySelector('#akErr').textContent = vmsg(p.message); return; }
      const { error: e } = await shopFn('addShortage', { skuId: sku.id, name: sku.brand_name, qty: 1, source: 'customer', customerName: box.querySelector('#akName').value.trim(), customerPhone: p.phone });
      if (e) { box.querySelector('#akErr').textContent = friendlyError(e); return; }
      box.innerHTML = `<div class="notice good">✓ ${esc(sku.brand_name)} · ${esc(t('askSaved'))}</div>`;
    });
    box.querySelector('#pkStock').addEventListener('click', () => { state.stockIn = { sku }; state.view = 'stockin'; render(); });
    return;
  }
  const first = suggestion.allocations[0]?.batchNo ?? usable[0].batch_no;
  const loose = looseAllowed(sku);
  box.innerHTML = `
    <div class="picker">
      <h3>${esc(sku.brand_name)} <span class="muted">${esc(sku.pack_label)}</span></h3>
      ${sku.schedule && sku.schedule !== 'none' ? `<div class="notice warn">Schedule ${esc(sku.schedule)} · ${esc(t('prescriptionNeeded'))}</div>` : ''}
      ${loose ? `<div class="seg" id="pkMode"><button type="button" data-mode="pack" class="active">${esc(t('strip'))}</button><button type="button" data-mode="loose">${esc(t('loose'))}</button></div>` : ''}
      <label for="pkQty">${esc(t('qty'))}</label>
      <div class="stepper"><button type="button" id="pkMinus" aria-label="minus">−</button><input id="pkQty" inputmode="numeric" value="1"><button type="button" id="pkPlus" aria-label="plus">+</button></div>
      <label>${esc(t('chooseBatch'))}</label>
      ${usable.map((b) => `
        <label class="check batch"><input type="radio" name="pkBatch" value="${esc(b.batch_no)}" ${b.batch_no === first ? 'checked' : ''}>
          <span><b>${esc(b.batch_no || '-')}</b> · Exp ${esc(mmyy(b.expiry))} · MRP ${esc(rupees(b.mrp_paise))} · ${esc(t('inStock'))} ${esc(packsLabel(b.stock_units, sku.pack_size))}</span></label>`).join('')}
      <div class="err" id="pkErr"></div>
      <div class="row"><button class="btn secondary" type="button" id="pkCancel">${esc(t('cancel'))}</button><button class="btn" type="button" id="pkAdd">${esc(t('add'))}</button></div>
    </div>`;
  let mode = 'pack';
  const qty = box.querySelector('#pkQty');
  box.querySelectorAll('[data-mode]').forEach((btn) => btn.addEventListener('click', () => {
    mode = btn.dataset.mode;
    box.querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('active', x === btn));
  }));
  box.querySelector('#pkMinus').addEventListener('click', () => { qty.value = String(Math.max(1, (parseInt(qty.value, 10) || 1) - 1)); });
  box.querySelector('#pkPlus').addEventListener('click', () => { qty.value = String((parseInt(qty.value, 10) || 0) + 1); });
  box.querySelector('#pkCancel').addEventListener('click', () => { box.innerHTML = ''; });
  box.querySelector('#pkAdd').addEventListener('click', () => {
    const n = Number(qty.value);
    const err = box.querySelector('#pkErr');
    if (!Number.isInteger(n) || n < 1) { err.textContent = t('badPacks'); return; }
    const batch = usable.find((b) => b.batch_no === (box.querySelector('input[name=pkBatch]:checked') || {}).value);
    const units = mode === 'pack' ? n * sku.pack_size : n;
    const already = state.bill.items.filter((it) => it.batch.id === batch.id).reduce((s, it) => s + (it.mode === 'pack' ? it.quantity * sku.pack_size : it.quantity), 0);
    if (units + already > batch.stock_units) { err.textContent = `${t('moreThanBatch')} ${packsLabel(batch.stock_units - already, sku.pack_size)}`; return; }
    state.bill.items.push({ key: String(state.bill.nextKey++), sku, batch, mode, quantity: n, discount: null });
    box.innerHTML = '';
    search.clear();
    search.focus();
    refreshBill();
  });
}

function refreshBill() {
  const ctx = bizCtx();
  if (!ctx || !state.bill || !app.querySelector('#items')) return;
  const st = state.bill;
  const d = computeDraft(ctx.b);
  const itemsEl = app.querySelector('#items');
  const lineById = Object.fromEntries((d.computed ? d.computed.lines : []).map((l) => [l.id, l]));
  itemsEl.innerHTML = st.items.length ? st.items.map((it) => {
    const l = lineById[it.key];
    const qtyLabel = it.mode === 'pack' ? `${it.quantity} × ${it.sku.pack_size}` : `${it.quantity} ${t('loose')}`;
    const discNow = it.discount == null ? it.autoPercent ?? 0 : it.discount;
    return `
      <div class="line">
        <div class="line-top"><b>${esc(it.sku.brand_name)}</b><button type="button" class="x" data-remove="${esc(it.key)}" aria-label="${esc(t('remove'))}">×</button></div>
        <div class="muted">${esc(qtyLabel)} · B:${esc(it.batch.batch_no || '-')} · Exp ${esc(mmyy(it.batch.expiry))}</div>
        <div class="line-bottom">
          <label class="inline">${esc(t('disc'))}
            <select data-disc="${esc(it.key)}">
              <option value="auto" ${it.discount == null ? 'selected' : ''}>${esc(t('auto'))} ${it.autoPercent != null ? `(${it.autoPercent}%)` : ''}</option>
              ${[0, 5, 10, 15, 20].map((p) => `<option value="${p}" ${it.discount === p ? 'selected' : ''}>${p}%</option>`).join('')}
            </select></label>
          <span>${l ? `<s class="muted">${esc(rupees(l.grossPaise))}</s> <b>${esc(rupees(l.netPaise))}</b>` : ''}</span>
        </div>
        ${discNow > 0 && l && l.lineDiscountPaise === 0 ? '' : ''}
      </div>`;
  }).join('') : `<p class="muted">${esc(t('noItems'))}</p>`;
  itemsEl.querySelectorAll('[data-remove]').forEach((btn) => btn.addEventListener('click', () => {
    st.items = st.items.filter((x) => x.key !== btn.dataset.remove);
    refreshBill();
  }));
  itemsEl.querySelectorAll('[data-disc]').forEach((sel) => sel.addEventListener('change', () => {
    const it = st.items.find((x) => x.key === sel.dataset.disc);
    it.discount = sel.value === 'auto' ? null : Number(sel.value);
    refreshBill();
  }));
  app.querySelector('#registerCard').classList.toggle('hidden', !d.needsRegister);
  const tot = d.computed ? d.computed.totals : null;
  const notices = [...new Map(d.notices.map((n) => [n.message, n])).values()];
  const warnings = d.computed ? d.computed.warnings : [];
  app.querySelector('#totals').innerHTML = `
    ${d.error ? `<div class="notice error">${esc(d.error)}</div>` : ''}
    ${notices.map((n) => `<div class="notice warn">${esc(n.message)}</div>`).join('')}
    ${warnings.map((w) => `<div class="notice warn">${esc(w.message)}</div>`).join('')}
    <label for="billDisc">${esc(t('billDisc'))}</label>
    <select id="billDisc">${[0, 5, 10, 15, 20].map((p) => `<option value="${p}" ${st.billDiscount === p ? 'selected' : ''}>${p}%</option>`).join('')}</select>
    ${tot ? `
      <div class="tot"><span>${esc(t('grossMrp'))}</span><span>${esc(rupees(tot.grossPaise))}</span></div>
      ${tot.discountPaise ? `<div class="tot"><span>${esc(t('discount'))}</span><span>− ${esc(rupees(tot.discountPaise))}</span></div>` : ''}
      ${d.computed.documentType === 'tax_invoice' ? `<div class="tot muted"><span>${esc(t('taxable'))}</span><span>${esc(rupees(tot.taxablePaise))}</span></div>
        <div class="tot muted"><span>GST</span><span>${esc(rupees(tot.cgstPaise + tot.sgstPaise + tot.igstPaise))}</span></div>` : ''}
      ${tot.roundOffPaise ? `<div class="tot muted"><span>${esc(t('roundOff'))}</span><span>${tot.roundOffPaise > 0 ? '+' : '−'} ${esc(rupees(Math.abs(tot.roundOffPaise)))}</span></div>` : ''}
      <div class="tot big"><span>${esc(t('payable'))}</span><span>${esc(rupees(tot.payablePaise))}</span></div>` : ''}`;
  app.querySelector('#billDisc').addEventListener('change', (e) => { st.billDiscount = Number(e.target.value); refreshBill(); });
  app.querySelector('#payCash').classList.toggle('hidden', st.payMode !== 'cash');
  app.querySelector('#paySplit').classList.toggle('hidden', st.payMode !== 'split');
  const rec = parsePaise(st.cashReceived);
  app.querySelector('#changeOut').textContent = tot && rec && rec > tot.payablePaise ? `${t('change')}: ${rupees(rec - tot.payablePaise)}` : '';
  app.querySelector('#saveBtn').disabled = !tot;
}

async function resolveCustomer(b) {
  const st = state.bill;
  const name = st.customer.name.trim();
  const phoneRaw = st.customer.phone.trim();
  if (!name && !phoneRaw) return null;
  let phone = null;
  if (phoneRaw) {
    const p = R.validateIndianMobile(phoneRaw);
    if (!p.ok) throw new Error(p.message);
    phone = p.phone;
  }
  if (phone) {
    const found = await db.from('customers').select('id,tier,name').eq('business_id', b.id).eq('phone', phone).maybeSingle();
    if (found.error) throw found.error;
    if (found.data) {
      if (found.data.tier !== st.customer.tier || (name && found.data.name !== name)) {
        await db.from('customers').update({ tier: st.customer.tier, ...(name ? { name } : {}) }).eq('id', found.data.id);
      }
      return { id: found.data.id, name: name || found.data.name, phone };
    }
  }
  const ins = await db.from('customers').insert({ business_id: b.id, name: name || phone, phone, tier: st.customer.tier }).select('id').single();
  if (ins.error) throw ins.error;
  return { id: ins.data.id, name: name || phone, phone };
}

function seqKey(b, series, fy) { return `bh_seq_${b.id}_${series}_${fy}`; }
async function nextSequence(b, series, fy) {
  const local = (Number(localStorage.getItem(seqKey(b, series, fy))) || 0) + 1;
  try {
    const { data, error } = await db.rpc('next_invoice_sequence', { p_business: b.id, p_series: series, p_fy: fy });
    if (!error && Number.isInteger(data)) return Math.max(data, local);
  } catch { /* offline: use the phone's own counter */ }
  return local;
}

async function saveBill() {
  const ctx = bizCtx();
  const { m, b } = ctx;
  const st = state.bill;
  const errEl = app.querySelector('#saveErr');
  const btn = app.querySelector('#saveBtn');
  errEl.textContent = '';
  const d = computeDraft(b);
  if (!d.computed) { errEl.textContent = d.error || t('noItems'); return; }
  const E = Eng();
  const payable = d.computed.totals.payablePaise;
  const payments = paymentsFor(payable);
  const usesCredit = payments.some((p) => p.mode === 'credit');
  if (usesCredit && !st.customer.name.trim() && !st.customer.phone.trim()) { errEl.textContent = t('creditNeedsCustomer'); return; }
  btn.disabled = true;
  btn.textContent = t('saving');
  try {
    let customer = null;
    try {
      customer = await resolveCustomer(b);
    } catch (e) {
      if (!isNetworkError(e)) throw e;
      customer = st.customer.phone || st.customer.name ? { id: null, name: st.customer.name || null, phone: st.customer.phone || null } : null;
    }
    const series = `${b.invoice_prefix || ''}${m.device_code || '1'}`;
    const fy = E.fiscalYearCode(new Date());
    let sequence = await nextSequence(b, series, fy);
    for (let attempt = 0; attempt < 4; attempt++) {
      const { bill, registerEntries } = E.pharmacy.finalizePharmacyBill({
        clientBillId: st.clientBillId,
        createdAt: new Date().toISOString(),
        deviceCode: m.device_code || '1',
        invoicePrefix: b.invoice_prefix || '',
        sequence,
        lines: d.lines,
        billDiscount: st.billDiscount > 0 ? { percent: st.billDiscount } : null,
        payments,
        customer,
        register: d.needsRegister ? st.register : undefined,
        source: 'counter',
      }, d.settings);
      const { error } = await db.rpc('save_sales_bill', { p_business: b.id, p_bill: bill, p_register: registerEntries });
      if (!error || isNetworkError(error)) {
        localStorage.setItem(seqKey(b, series, fy), String(sequence));
        if (error) setPendingBills([...pendingBills(), { businessId: b.id, bill, register: registerEntries }]);
        state.receipt = { bill, copy: 'original', queued: !!error, phone: customer && customer.phone };
        state.bill = null;
        state.view = 'receipt';
        return render();
      }
      if (/invoice_number/.test(error.message || '') || error.code === '23505') { sequence += 1; continue; }
      throw error;
    }
    throw new Error(t('genericError'));
  } catch (e) {
    errEl.textContent = e.message ? e.message : friendlyError(e);
    btn.disabled = false;
    btn.textContent = t('saveBill');
  }
}

// ---------------------------------------------------------------------------
// Receipt (print, thermal printer via RawBT, WhatsApp)
// ---------------------------------------------------------------------------
function escposBase64(text) {
  const bytes = [0x1b, 0x40];
  for (const ch of `${text.replace(/\r/g, '')}\n`) { const c = ch.charCodeAt(0); bytes.push(c < 128 ? c : 63); }
  bytes.push(0x1b, 0x64, 4, 0x1d, 0x56, 0x42, 0);
  let s = '';
  for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s);
}

function renderReceiptView() {
  const ctx = bizCtx();
  const r = state.receipt;
  if (!ctx || !r) { state.view = 'business'; return render(); }
  const E = Eng();
  const width = Number(localStorage.getItem('bh_print_width') || 32);
  const text = E.receipt.renderReceipt(r.bill, shopFor(ctx.b), { width, copy: r.copy });
  // WhatsApp is utility-only; never include receipt contents or patient details.
  const waText = lang === 'te' ? 'మీ బిల్లు కోసం దయచేసి మీ ఫార్మసీని సంప్రదించండి.' : 'Please contact your pharmacy for your bill.';
  const wa = r.phone ? `https://wa.me/91${encodeURIComponent(String(r.phone).replace(/\D/g, '').slice(-10))}?text=${encodeURIComponent(waText)}` : `https://wa.me/?text=${encodeURIComponent(waText)}`;
  app.innerHTML = `
    ${backButton(r.copy === 'duplicate' ? 'history' : 'business')}
    ${r.copy === 'original' ? `<div class="notice ${r.queued ? 'warn' : 'good'} noprint">${esc(r.queued ? t('queued') : `${t('savedBill')} ✓ ${r.bill.invoiceNumber}`)}</div>` : ''}
    <div class="card printable"><pre class="receipt">${esc(text)}</pre></div>
    <div class="noprint">
      <div class="seg"><button type="button" data-w="32" class="${width === 32 ? 'active' : ''}">58 mm</button><button type="button" data-w="48" class="${width === 48 ? 'active' : ''}">80 mm</button></div>
      <button class="btn" type="button" id="printBtn">${esc(t('print'))}</button>
      <a class="btn secondary" style="text-align:center;text-decoration:none" href="rawbt:base64,${escposBase64(text)}">${esc(t('printRawbt'))}</a>
      <a class="btn secondary" style="text-align:center;text-decoration:none" href="${esc(wa)}" target="_blank" rel="noopener">${esc(t('shareWa'))}</a>
      ${r.copy === 'original' ? `<button class="btn" type="button" id="againBtn">${esc(t('anotherBill'))}</button>` : ''}
    </div>`;
  wireBack();
  app.querySelectorAll('[data-w]').forEach((el) => el.addEventListener('click', () => { localStorage.setItem('bh_print_width', el.dataset.w); renderReceiptView(); }));
  app.querySelector('#printBtn').addEventListener('click', () => window.print());
  const again = app.querySelector('#againBtn');
  if (again) again.addEventListener('click', () => { state.bill = newBillState(); state.view = 'bill'; render(); });
}

// ---------------------------------------------------------------------------
// Stock entry (purchase) and new catalog medicine
// ---------------------------------------------------------------------------
function renderStockIn() {
  const ctx = bizCtx();
  if (!ctx || !canBill(ctx.b)) { state.view = 'business'; return render(); }
  const sel = state.stockIn && state.stockIn.sku;
  const gst = ctx.b.gst_billing === true;
  app.innerHTML = `
    ${flashHtml()}
    ${backButton('business')}
    <h2>${esc(t('stockInTitle'))}</h2>
    <div class="card">
      ${sel ? `<h3>${esc(sel.brand_name)} <span class="muted">${esc(sel.pack_label)}</span></h3><small class="muted" id="lastBuy"></small><button type="button" class="linkbtn" id="changeSku">↺ ${esc(t('searchMed'))}</button>` : '<div id="searchBox"></div>'}
    </div>
    ${sel ? `
    <form class="card" id="stockForm" novalidate>
      <div class="row">
        <div><label for="sBatch">${esc(t('batchNo'))}</label><input id="sBatch" maxlength="30" autocapitalize="characters" spellcheck="false"></div>
        <div><label for="sExp">${esc(t('expiry'))}</label><input id="sExp" maxlength="8" inputmode="numeric" placeholder="08/28"></div>
      </div>
      <div class="row">
        <div><label for="sMrp">${esc(t('mrpPack'))}</label><input id="sMrp" inputmode="decimal" value="${esc(Number(sel.mrp).toFixed(2))}"></div>
        <div><label for="sRate">${esc(gst ? t('ratePackGst') : t('ratePack'))} <span class="opt">${esc(t('optional'))}</span></label><input id="sRate" inputmode="decimal"></div>
      </div>
      <div class="row">
        <div><label for="sPacks">${esc(t('packs'))}</label><input id="sPacks" inputmode="numeric"></div>
        <div><label for="sFree">${esc(t('freePacks'))}</label><input id="sFree" inputmode="numeric" value="0"></div>
        <div><label for="sGst">${esc(t('gstRate'))}</label><input id="sGst" inputmode="decimal" value="${esc(String(Number(sel.gst_rate ?? 5)))}"></div>
      </div>
      <label for="sDist">${esc(t('distOpt'))} <span class="opt">${esc(t('optional'))}</span></label><input id="sDist" list="sDists" maxlength="120" autocomplete="off"><datalist id="sDists"></datalist>
      <div class="err" id="sErr"></div>
      <button class="btn" type="submit">${esc(t('saveStock'))}</button>
    </form>` : ''}`;
  wireBack();
  if (!sel) {
    mountSearch(app.querySelector('#searchBox'), {
      withStock: false,
      onPick: (sku) => { state.stockIn = { sku }; renderStockIn(); },
      onAddNew: (q) => { state.newMed = { name: q, returnTo: 'stockin' }; state.view = 'newmed'; render(); },
    }).focus();
    return;
  }
  app.querySelector('#changeSku').addEventListener('click', () => { state.stockIn = null; renderStockIn(); });
  let dists = [];
  db.from('distributors').select('id,name').eq('business_id', ctx.b.id).order('name').then(({ data }) => {
    dists = data || []; const dl = app.querySelector('#sDists'); if (dl) dl.innerHTML = dists.map((d) => `<option value="${esc(d.name)}"></option>`).join('');
  });
  lastPurchases(ctx.b.id, [sel.id]).then((m) => {
    const el = app.querySelector('#lastBuy'); const r = m[sel.id]; if (!el || !r) return;
    el.textContent = lastBuyText(r);
    const who = (r.distributor && r.distributor.name) || r.distributor_name; const inp = app.querySelector('#sDist'); if (inp && who && !inp.value) inp.value = who;
  });
  app.querySelector('#stockForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const E = Eng();
    const $ = (id) => app.querySelector('#' + id);
    const err = $('sErr');
    err.textContent = '';
    const exp = E.pharmacy.expiryDate($('sExp').value);
    if (!exp) { err.textContent = t('badExpiry'); return; }
    if (exp.getTime() < Date.now()) { err.textContent = t('expiredStock'); return; }
    const mrp = parsePaise($('sMrp').value);
    if (!mrp || mrp <= 0) { err.textContent = `${t('mrpPack')}: ${t('badAmount')}`; return; }
    const rateText = $('sRate').value.trim();
    const rate = rateText ? parsePaise(rateText) : null;
    if (rateText && rate === null) { err.textContent = `${t('ratePack')}: ${t('badAmount')}`; return; }
    const packs = Number($('sPacks').value);
    const free = Number($('sFree').value || 0);
    if (!Number.isInteger(packs) || packs < 1 || !Number.isInteger(free) || free < 0) { err.textContent = t('badPacks'); return; }
    const gstRate = Number($('sGst').value);
    if (!(gstRate >= 0 && gstRate <= 40)) { err.textContent = `${t('gstRate')}: ${t('badAmount')}`; return; }
    const units = (packs + free) * sel.pack_size;
    // Free packs lower the real cost of every pack, so profit stays honest.
    const cost = rate === null ? null : Math.round((rate * packs) / (packs + free));
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true;
    const { error } = await db.rpc('receive_stock', {
      p_business: ctx.b.id, p_sku: sel.id, p_batch_no: $('sBatch').value.trim(), p_expiry: exp.toISOString().slice(0, 10),
      p_mrp_paise: mrp, p_cost_paise: cost, p_units: units, p_gst_rate: gstRate,
    });
    if (error) { err.textContent = friendlyError(error); btn.disabled = false; return; }
    { const name = $('sDist').value.trim(); const d = distributorByName(dists, name);
      await recordPurchases(ctx.b.id, [{ sku_id: sel.id, distributor_id: d ? d.id : null, distributor_name: d || name.length < 2 ? null : name.slice(0, 120),
        batch_no: $('sBatch').value.trim().slice(0, 30), expiry: exp.toISOString().slice(0, 10), packs, free_packs: free, units,
        rate_paise: rate, gst_rate: gstRate, mrp_paise: mrp, cost_paise: cost, source: 'manual' }]); }
    const waiting = await stockArrived(ctx.b.id, [{ skuId: sel.id, packs: packs + free }]);
    state.flash = { kind: 'good', text: `${t('stockSaved')} ✓ ${sel.brand_name} · ${packs + free} × ${sel.pack_label}${arrivedFlash(waiting)}` };
    state.stockIn = null;
    renderStockIn();
  });
}

function renderNewMedicine() {
  const ctx = bizCtx();
  if (!ctx || !canBill(ctx.b)) { state.view = 'business'; return render(); }
  const nm = state.newMed || { name: '', returnTo: 'stockin' };
  app.innerHTML = `
    ${backButton(nm.returnTo)}
    <h2>${esc(t('newMedTitle'))}</h2>
    <form class="card" id="medForm" novalidate>
      <label for="mName">${esc(t('medName'))}</label><input id="mName" maxlength="120" value="${esc(nm.name)}">
      <label for="mSalt">${esc(t('salt'))} <span class="opt">${esc(t('optional'))}</span></label><input id="mSalt" maxlength="300">
      <div class="row">
        <div><label for="mForm">${esc(t('form'))}</label><select id="mForm">${FORMS.map((f) => `<option value="${f}">${esc(t('f_' + f))}</option>`).join('')}</select></div>
        <div><label for="mPack">${esc(t('packSize'))}</label><input id="mPack" inputmode="numeric" value="10"></div>
      </div>
      <div class="row">
        <div><label for="mMrp">${esc(t('mrpPack'))}</label><input id="mMrp" inputmode="decimal"></div>
        <div><label for="mGst">${esc(t('gstRate'))}</label><input id="mGst" inputmode="decimal" value="5"></div>
      </div>
      <div class="row">
        <div><label for="mSched">${esc(t('schedule'))}</label><select id="mSched">${['none', 'H', 'H1', 'X', 'G'].map((s) => `<option value="${s}">${s === 'none' ? '—' : s}</option>`).join('')}</select></div>
        <div><label for="mCat">${esc(t('category'))}</label><select id="mCat">${['branded', 'generic', 'otc', 'surgical'].map((c) => `<option value="${c}">${esc(t('cat_' + c))}</option>`).join('')}</select></div>
      </div>
      <div class="err" id="mErr"></div>
      <button class="btn" type="submit">${esc(t('saveMed'))}</button>
    </form>`;
  wireBack();
  app.querySelector('#medForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const $ = (id) => app.querySelector('#' + id);
    const err = $('mErr');
    const pack = Number($('mPack').value);
    const mrp = parsePaise($('mMrp').value);
    const gstRate = Number($('mGst').value);
    if ($('mName').value.trim().length < 2) { err.textContent = t('medName'); return; }
    if (!Number.isInteger(pack) || pack < 1 || pack > 1000) { err.textContent = `${t('packSize')}: 1-1000`; return; }
    if (!mrp) { err.textContent = `${t('mrpPack')}: ${t('badAmount')}`; return; }
    if (!(gstRate >= 0 && gstRate <= 40)) { err.textContent = `${t('gstRate')}: ${t('badAmount')}`; return; }
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true;
    const { data: id, error } = await db.rpc('add_medicine', {
      p_business: ctx.b.id, p_brand_name: $('mName').value, p_salt_composition: $('mSalt').value, p_dosage_form: $('mForm').value,
      p_pack_size: pack, p_mrp_paise: mrp, p_schedule: $('mSched').value, p_category: $('mCat').value, p_gst_rate: gstRate, p_hsn: null,
    });
    if (error) { err.textContent = friendlyError(error); btn.disabled = false; return; }
    const { data: sku, error: e2 } = await db.from('medicine_master').select('id,brand_name,salt_composition,dosage_form,pack_size,pack_label,mrp,schedule,category,gst_rate,hsn,verified').eq('id', id).single();
    if (e2) { err.textContent = friendlyError(e2); btn.disabled = false; return; }
    state.newMed = null;
    if (nm.returnTo === 'pbreview' && state.pb && state.pbNewLine != null) {
      const l = state.pb.ai.lines[state.pbNewLine];
      if (l) { l.sku = sku; l.include = true; if (l.mrp == null || l.mrp === '') l.mrp = Number(sku.mrp); }
      state.pbNewLine = null;
      state.view = 'pbreview';
      return render();
    }
    state.stockIn = { sku };
    state.view = 'stockin';
    render();
  });
}

// ---------------------------------------------------------------------------
// Stock list and bill history
// ---------------------------------------------------------------------------
async function renderStockList() {
  const ctx = bizCtx();
  if (!ctx) { state.view = 'home'; return render(); }
  app.innerHTML = `${flashHtml()}${backButton('business')}<h2>${esc(t('stockTitle'))}</h2>
    <button class="btn secondary" type="button" id="stockXlsx">⬇ ${esc(t('dsDownload'))}</button><div id="stockList"><p class="muted">${esc(t('loading'))}</p></div>`;
  wireBack();
  app.querySelector('#stockXlsx').addEventListener('click', () => dsDownloadStock(ctx));
  const { data, error } = await db.from('stock_batches')
    .select('id,batch_no,expiry,mrp_paise,stock_units,sku:medicine_master(brand_name,pack_size,pack_label)')
    .eq('business_id', ctx.b.id).neq('stock_units', 0).order('expiry', { ascending: true, nullsFirst: false }).limit(500);
  const el = document.getElementById('stockList');
  if (!el) return;
  if (error) { el.innerHTML = `<div class="notice error">${esc(friendlyError(error))}</div>`; return; }
  if (!data.length) { el.innerHTML = `<p class="muted">${esc(t('noStockYet'))}</p>`; return; }
  const now = Date.now();
  el.innerHTML = data.map((r) => {
    const days = r.expiry ? Math.floor((new Date(`${r.expiry}T23:59:59Z`).getTime() - now) / 86400000) : null;
    const tag = days === null ? '' : days < 0 ? `<span class="badge b-rejected">${esc(t('expired'))}</span>` : days <= 90 ? `<span class="badge b-pending">${esc(t('nearExpiry'))}</span>` : '';
    return `<div class="card slim"><div class="line-top"><b>${esc(r.sku ? r.sku.brand_name : '-')}</b>${tag}</div>
      <div class="muted">B:${esc(r.batch_no || '-')} · Exp ${esc(mmyy(r.expiry))} · MRP ${esc(rupees(r.mrp_paise))} · ${esc(r.sku ? r.sku.pack_label : '')}</div>
      <div><b class="${r.stock_units < 0 ? 'warn-text' : ''}">${esc(packsLabel(r.stock_units, r.sku ? r.sku.pack_size : 1))}</b> <span class="muted">(${r.stock_units} ${esc(t('units'))})</span>
      ${canBill(ctx.b) ? `<button type="button" class="linkbtn" data-count="${esc(r.id)}">${esc(t('count'))}</button>` : ''}</div></div>`;
  }).join('');
  wireCountForms(el, Object.fromEntries(data.map((r) => [r.id, r])), ctx.b.id, renderStockList);
}

async function renderHistory() {
  const ctx = bizCtx();
  if (!ctx) { state.view = 'home'; return render(); }
  app.innerHTML = `${backButton('business')}<h2>${esc(t('historyTitle'))}</h2><div id="histList"><p class="muted">${esc(t('loading'))}</p></div>`;
  wireBack();
  const { data, error } = await db.from('sales_bills').select('id,invoice_number,billed_at,payable_paise,credit_paise,verified,bill').eq('business_id', ctx.b.id).order('billed_at', { ascending: false }).limit(50);
  const el = document.getElementById('histList');
  if (!el) return;
  const queued = pendingBills().filter((p) => p.businessId === ctx.b.id);
  if (error) { el.innerHTML = `<div class="notice error">${esc(friendlyError(error))}</div>`; return; }
  const rows = [...queued.map((q) => ({ queued: true, bill: q.bill, invoice_number: q.bill.invoiceNumber, billed_at: q.bill.createdAt, payable_paise: q.bill.totals.payablePaise, credit_paise: q.bill.payment.creditPaise })), ...data];
  if (!rows.length) { el.innerHTML = `<p class="muted">${esc(t('noBills'))}</p>`; return; }
  el.innerHTML = rows.map((r, i) => `
    <button type="button" class="result" data-i="${i}">
      <b>${esc(r.invoice_number)}</b> ${r.queued ? `<span class="badge b-pending">⟳</span>` : ''} ${r.credit_paise > 0 ? `<span class="badge b-suspended">${esc(t('credit'))}</span>` : ''}
      <span class="muted">${esc(new Date(r.billed_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'short', timeStyle: 'short' }))} · <b>${esc(rupees(r.payable_paise))}</b></span>
    </button>`).join('');
  el.querySelectorAll('[data-i]').forEach((btn) => btn.addEventListener('click', () => {
    const r = rows[Number(btn.dataset.i)];
    state.receipt = { bill: r.bill, copy: 'duplicate', queued: !!r.queued, phone: r.bill.customer && r.bill.customer.phone };
    state.view = 'receipt';
    render();
  }));
}
