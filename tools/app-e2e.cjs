// Browser test of app/ with a simulated Supabase. Run: npm run test:ui (needs Playwright + Chromium).
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const OUT = fs.mkdtempSync(path.join(require('os').tmpdir(), 'bharose-ui-'));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'text/plain' }); fs.createReadStream(p).pipe(res);
}).listen(8765);

// ---- in-memory fake Supabase ----
const users = {}; const businesses = []; const members = []; const helpdesk = new Set();
let current = null; let offline = false; let smsOn = false; const otps = {};
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const session = (u) => (u.phone ? { access_token: `${b64({alg:'HS256'})}.${b64({ sub: u.id, exp: Math.floor(Date.now()/1000)+3600, role:'authenticated', email: u.email })}.sig`, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now()/1000)+3600, refresh_token: 'r-' + u.id, user: { id: u.id, phone: u.phone, aud: 'authenticated', role: 'authenticated' } } : { access_token: `${b64({alg:'HS256'})}.${b64({ sub: u.id, exp: Math.floor(Date.now()/1000)+3600, role:'authenticated', email:u.email })}.sig`, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now()/1000)+3600, refresh_token: 'r-' + u.id, user: { id: u.id, email: u.email, aud: 'authenticated', role: 'authenticated' } });
const sessionFix = session; // phone users are keyed by a synthetic email in this fake
const userFromAuth = (h) => { const tok = (h.authorization || '').replace('Bearer ', ''); try { return users[JSON.parse(Buffer.from(tok.split('.')[1], 'base64url')).email] || null; } catch { return null; } };
let n = 0; const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const R = require(ROOT + '/lib/registration.js');
const catalog = [
  { id: 'sku-dolo', brand_name: 'Dolo 650', salt_composition: 'Paracetamol 650mg', dosage_form: 'Tab', pack_size: 15, pack_label: '15 Tab', mrp: 30.91, schedule: 'none', category: 'branded', gst_rate: 5, hsn: null, verified: true },
  { id: 'sku-zifi', brand_name: 'Zifi 200', salt_composition: 'Cefixime 200mg', dosage_form: 'Tab', pack_size: 10, pack_label: '10 Tab', mrp: 109.5, schedule: 'H1', category: 'branded', gst_rate: 5, hsn: null, verified: true },
];
const stock = []; const bills = []; const registerRows = []; const customers = [];
// tiny PostgREST filter: eq / neq / gt / in
function filterRows(rows, params) {
  return rows.filter((r) => [...params.entries()].every(([k, v]) => {
    if (['select', 'order', 'limit', 'offset'].includes(k)) return true;
    const [op, ...rest] = v.split('.'); const val = rest.join('.');
    if (op === 'eq') return String(r[k]) === val;
    if (op === 'neq') return String(r[k]) !== val;
    if (op === 'gt') return Number(r[k]) > Number(val);
    if (op === 'in') return val.replace(/^\(|\)$/g, '').split(',').map((x) => x.replace(/"/g, '')).includes(String(r[k]));
    return true;
  }));
}

async function handle(route) {
  const req = route.request(); const url = new URL(req.url()); const p = url.pathname; const body = req.postData() ? JSON.parse(req.postData()) : null;
  const json = (status, data, headers = {}) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', ...headers }, body: JSON.stringify(data) });
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  const u = userFromAuth(req.headers());
  if (p === '/auth/v1/signup') { if (users[body.email]) return json(422, { msg: 'User already registered', error_code: 'user_already_exists' }); const nu = { id: uuid(), email: body.email, password: body.password }; users[body.email] = nu; return json(200, session(nu)); }
  if (p === '/auth/v1/token') { const x = users[body.email]; if (!x || x.password !== body.password) return json(400, { error: 'invalid_grant', error_description: 'Invalid login credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' }); return json(200, session(x)); }
  if (p === '/auth/v1/otp') { if (!smsOn) return json(400, { code: 400, error_code: 'sms_send_failed', msg: 'Unsupported phone provider' }); otps[body.phone] = '123456'; return json(200, {}); }
  if (p === '/auth/v1/verify') { if (otps[body.phone] !== body.token) return json(403, { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' }); const key = 'ph' + body.phone + '@phone.local'; if (!users[key]) users[key] = { id: uuid(), email: key, phone: body.phone.slice(1) }; return json(200, session(users[key])); }
  if (p === '/auth/v1/user') return u ? json(200, { id: u.id, email: u.email, aud: 'authenticated', role: 'authenticated' }) : json(401, { msg: 'no' });
  if (p === '/auth/v1/logout') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  if (p === '/rest/v1/rpc/is_helpdesk') return json(200, !!u && helpdesk.has(u.id));
  if (p === '/rest/v1/rpc/register_business') {
    const v = R.validateRegistration({ businessType: body.p_business_type, tradeName: body.p_trade_name, gstin: body.p_gstin, drugLicence1: body.p_drug_licence_1, drugLicence2: body.p_drug_licence_2, phone: body.p_phone, address: body.p_address, gstBilling: body.p_gst_billing, idsNote: body.p_ids_note });
    if (!v.ok) return json(400, { message: Object.values(v.errors)[0], code: '22023' });
    if (businesses.some((b) => b.drug_licence_1 && b.drug_licence_1 === v.value.drugLicence1)) return json(409, { message: 'This drug licence is already registered; contact the help desk', code: '23505' });
    const b = { id: uuid(), business_type: v.value.businessType, trade_name: v.value.tradeName, gstin: v.value.gstin, state_code: v.value.stateCode, drug_licence_1: v.value.drugLicence1, drug_licence_2: v.value.drugLicence2, phone: v.value.phone, address: v.value.address, gst_billing: v.value.gstBilling, ids_note: v.value.idsNote, status: 'trial', trial_ends_at: new Date(Date.now() + 100 * 86400000).toISOString(), status_reason: null, created_at: new Date().toISOString() };
    businesses.push(b); members.push({ business_id: b.id, user_id: u.id, role: 'owner', device_code: '1', active: true }); return json(200, b.id);
  }
  if (p === '/rest/v1/rpc/update_business_ids') {
    const b = businesses.find((x) => x.id === body.p_business); if (!members.some((m) => m.user_id === u.id && m.business_id === b.id && m.role === 'owner')) return json(403, { message: 'Only the owner can change licence details' });
    const v = R.validateIds({ gstin: body.p_gstin, drugLicence1: body.p_drug_licence_1, drugLicence2: body.p_drug_licence_2, idsNote: body.p_ids_note, gstBilling: b.gst_billing });
    if (!v.ok) return json(400, { message: Object.values(v.errors)[0], code: '22023' });
    Object.assign(b, { gstin: v.value.gstin, state_code: v.value.stateCode, drug_licence_1: v.value.drugLicence1, drug_licence_2: v.value.drugLicence2, ids_note: v.value.idsNote }); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  }
  if (p === '/rest/v1/rpc/review_business') { if (!helpdesk.has(u.id)) return json(403, { message: 'Help desk only' }); const b = businesses.find((x) => x.id === body.p_business); b.status = body.p_status; b.status_reason = body.p_reason; return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); }
  if (p === '/rest/v1/business_members') { const rows = members.filter((m) => m.user_id === u.id).map((m) => ({ role: m.role, device_code: m.device_code, active: m.active, business: businesses.find((b) => b.id === m.business_id) })); return json(200, rows); }
  if (p === '/rest/v1/businesses') { let rows = helpdesk.has(u.id) ? businesses : businesses.filter((b) => members.some((m) => m.user_id === u.id && m.business_id === b.id)); rows = filterRows(rows, url.searchParams); return json(200, rows); }
  if (p === '/rest/v1/sales_bills') {
    if ((url.searchParams.get('select') || '').includes('invoice_number')) return json(200, bills.slice().reverse());
    return json(200, [{ payable_paise: 12200 }, { payable_paise: 7000 }]);
  }
  if (p === '/rest/v1/stock_batches') {
    if (req.method() === 'HEAD' || req.headers()['prefer']?.includes('count')) return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-range': '*/14', 'access-control-expose-headers': 'content-range' }, contentType: 'application/json', body: '[]' });
    let rows = filterRows(stock, url.searchParams);
    if ((url.searchParams.get('select') || '').includes('sku:')) rows = rows.map((r) => ({ ...r, sku: catalog.find((c) => c.id === r.sku_id) }));
    return json(200, rows.sort((a, b) => a.expiry.localeCompare(b.expiry)));
  }
  if (p === '/rest/v1/rpc/search_medicine_sku') return json(200, catalog.filter((c) => c.brand_name.toLowerCase().includes(body.search_text.toLowerCase())).map((c) => ({ sku_id: c.id, brand_name: c.brand_name })));
  if (p === '/rest/v1/medicine_master') { const rows = filterRows(catalog, url.searchParams); return json(200, (req.headers()['accept'] || '').includes('vnd.pgrst.object') ? rows[0] : rows); }
  if (p === '/rest/v1/rpc/add_medicine') { const id = 'sku-' + uuid(); catalog.push({ id, brand_name: body.p_brand_name, salt_composition: body.p_salt_composition, dosage_form: body.p_dosage_form, pack_size: body.p_pack_size, pack_label: `${body.p_pack_size} ${body.p_dosage_form}`, mrp: body.p_mrp_paise / 100, schedule: body.p_schedule, category: body.p_category, gst_rate: body.p_gst_rate, hsn: null, verified: false }); return json(200, id); }
  if (p === '/rest/v1/rpc/receive_stock') { const b = { id: uuid(), business_id: body.p_business, sku_id: body.p_sku, batch_no: body.p_batch_no, expiry: body.p_expiry, mrp_paise: body.p_mrp_paise, cost_paise: body.p_cost_paise, stock_units: body.p_units, gst_rate: body.p_gst_rate }; stock.push(b); return json(200, b.id); }
  if (p === '/rest/v1/rpc/next_invoice_sequence') return json(200, bills.length + 1);
  if (p === '/rest/v1/customers') {
    if (req.method() === 'POST') { const c = { id: uuid(), ...body }; customers.push(c); return json(201, { id: c.id }); }
    const rows = filterRows(customers, url.searchParams); return json(200, rows[0] || null);
  }
  if (p === '/rest/v1/rpc/save_sales_bill') {
    if (offline) return route.abort('internetdisconnected');
    const bill = body.p_bill; const old = bills.find((x) => x.bill.clientBillId === bill.clientBillId); if (old) return json(200, old.id);
    if (bill.lines.some((l) => ['H1', 'X'].includes(l.meta.schedule)) && !(body.p_register || []).length) return json(400, { message: 'Schedule H1/X register details required', code: '22023' });
    for (const l of bill.lines) { const s = stock.find((x) => x.business_id === body.p_business && x.sku_id === l.meta.skuId && x.batch_no === l.meta.batchNo); s.stock_units -= l.quantity; }
    registerRows.push(...(body.p_register || []));
    const row = { id: uuid(), invoice_number: bill.invoiceNumber, billed_at: bill.createdAt, payable_paise: bill.totals.payablePaise, credit_paise: bill.payment.creditPaise, verified: bill.verified, bill };
    bills.push(row); return json(200, row.id);
  }
  return json(404, { message: 'unmocked ' + p });
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.route('https://xeedfxkxecegmkxuqpti.supabase.co/**', handle);
  const shot = (name) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
  const step = (s) => console.log('✔', s);

  await page.goto('http://localhost:8765/app/index.html');
  await page.waitForSelector('#otpForm'); await shot('1-login-te'); step('login screen opens on mobile OTP (Telugu)');
  await page.fill('#otpPhone', '98765'); await page.click('#otpForm button[type=submit]');
  if (!(await page.textContent('#otpErr'))) throw new Error('bad mobile not caught');
  await page.fill('#otpPhone', '9123456780'); await page.click('#otpForm button[type=submit]');
  await page.waitForFunction(() => document.querySelector('#otpErr').textContent.includes('SMS')); step('SMS provider off -> tells user to use email');
  await page.click('[data-tab=signup]');
  await page.fill('#email', 'owner@test.local'); await page.fill('#password', 'short'); await page.click('#authForm button[type=submit]');
  if (!(await page.textContent('#authErr')).includes('8')) throw new Error('short password not caught'); step('short password rejected');
  await page.fill('#password', 'pilot-pass-123'); await page.click('#authForm button[type=submit]');
  await page.waitForSelector('#regForm'); step('signed up -> registration form');
  await page.click('#regForm button[type=submit]');
  const errs = await page.$$eval('.err', (els) => els.map((e) => e.textContent).filter(Boolean));
  if (errs.length < 3) throw new Error('expected validation errors, got ' + errs.join('|')); step('empty form shows ' + errs.length + ' errors');
  await page.fill('#gstin', '36abcde1234f1z2');
  if (!(await page.textContent('[data-err=gstin]')).includes('last character')) throw new Error('bad checksum not shown live'); step('wrong GSTIN check digit flagged while typing');
  await page.fill('#gstin', '36ABCDE1234F1Z1');
  if (!(await page.textContent('#gstOk')).includes('Telangana')) throw new Error('state not shown'); step('valid GSTIN shows state Telangana');
  await page.fill('#tradeName', 'Sri Sai Medicals'); await page.fill('#drugLicence1', 'TS/HYD/2024-12345'); await page.fill('#phone', '98765 43210'); await page.fill('#address', 'Main Road, Kukatpally, Hyderabad');
  await shot('2-register-filled'); { const left = await page.$$eval('[data-err]', (els) => els.map((e) => e.textContent).filter(Boolean)); if (left.length) throw new Error('stale errors: ' + left.join('|')); step('errors clear as fields are fixed'); }
  await page.click('#regForm button[type=submit]');
  await page.waitForSelector('.badge.b-trial'); await page.waitForSelector('[data-go=bill]'); await shot('3-trial'); step('registered -> 100-day trial, billing menu open at once');
  await page.click('#logoutBtn'); await page.waitForSelector('#otpForm'); step('logout');

  // help desk
  await page.click('[data-tab=signup]'); await page.fill('#email', 'desk@test.local'); await page.fill('#password', 'desk-pass-123');
  helpdesk.add('00000000-0000-4000-8000-000000000003'); // next uuid issued to this signup
  await page.click('#authForm button[type=submit]');
  await page.waitForSelector('#hdList .card'); await shot('4-helpdesk'); step('help desk sees pending pharmacy');
  await page.click('[data-act=approved]'); await page.waitForSelector('.notice.good'); step('help desk approved the trial shop');
  await page.click('#logoutBtn'); await page.waitForSelector('#otpForm');

  // owner again, English
  await page.click('#langBtn'); await page.click('[data-tab=signin]');
  await page.fill('#email', 'owner@test.local'); await page.fill('#password', 'wrong-password'); await page.click('#authForm button[type=submit]');
  await page.waitForFunction(() => document.querySelector('#authErr').textContent.includes('Wrong')); step('wrong password message');
  await page.fill('#password', 'pilot-pass-123'); await page.click('#authForm button[type=submit]');
  await page.waitForSelector('.badge.b-approved'); await page.waitForFunction(() => document.querySelector('#stBills')?.textContent === '2');
  const sales = await page.textContent('#stSales'); const batches = await page.textContent('#stBatches');
  if (sales !== '₹192.00' || batches !== '14') throw new Error(`stats wrong ${sales} ${batches}`);
  await shot('5-approved-en'); step(`approved dashboard: 2 bills, ${sales}, ${batches} batches`);

  // ---- billing ----
  await page.click('[data-go=stockin]'); await page.waitForSelector('#skuSearch');
  await page.fill('#skuSearch', 'dolo'); await page.click('.result[data-id=sku-dolo]');
  await page.fill('#sBatch', 'DL2401'); await page.fill('#sExp', '08/28'); await page.fill('#sRate', '22.00'); await page.fill('#sPacks', '10'); await page.fill('#sFree', '0');
  await page.click('#stockForm button[type=submit]'); await page.waitForSelector('.notice.good');
  if (stock[0].stock_units !== 150 || stock[0].cost_paise !== 2200) throw new Error('stock-in wrong ' + JSON.stringify(stock[0])); step('stock-in Dolo 650: 10 strips = 150 tablets');
  await page.fill('#skuSearch', 'zifi'); await page.click('.result[data-id=sku-zifi]');
  await page.fill('#sBatch', 'ZF77'); await page.fill('#sExp', '12/27'); await page.fill('#sPacks', '5');
  await page.click('#stockForm button[type=submit]'); await page.waitForSelector('.notice.good'); step('stock-in Zifi 200 (Schedule H1)');
  // a new medicine that is not in the catalog
  await page.fill('#skuSearch', 'Calpol T'); await page.waitForSelector('#addNewMed'); await page.click('#addNewMed');
  await page.waitForSelector('#medForm'); await page.fill('#mPack', '15'); await page.fill('#mMrp', '25.50'); await page.click('#medForm button[type=submit]');
  await page.waitForSelector('#stockForm'); if (!(await page.textContent('h3')).includes('Calpol T')) throw new Error('new med not carried to stock-in'); step('new medicine added to catalog -> straight to stock entry');
  await page.click('[data-back=business]'); await page.waitForSelector('.menu');

  await page.click('[data-go=bill]'); await page.waitForSelector('#skuSearch');
  await page.selectOption('#cTier', 'senior');
  await page.fill('#skuSearch', 'dolo'); await page.waitForSelector('.result[data-id=sku-dolo]');
  if (!(await page.textContent('.result[data-id=sku-dolo]')).includes('Stock: 10')) throw new Error('stock not shown in search'); 
  await page.click('.result[data-id=sku-dolo]'); await page.waitForSelector('#pkAdd');
  await page.click('[data-mode=loose]'); await page.fill('#pkQty', '6'); await page.click('#pkAdd');
  await page.waitForSelector('.line');
  let payable = await page.textContent('.tot.big');
  // 6 loose of 30.91/15 = 12.36; senior + branded = 15% auto -> 10.51 -> rounded 11
  if (!payable.includes('₹11.00')) throw new Error('payable ' + payable); step('6 loose Dolo, senior auto 15% -> ' + payable.trim());
  await page.fill('#skuSearch', 'zifi'); await page.click('.result[data-id=sku-zifi]'); await page.waitForSelector('#pkAdd'); await page.click('#pkAdd');
  await page.waitForFunction(() => !document.querySelector('#registerCard').classList.contains('hidden')); step('H1 medicine shows the register card');
  await page.fill('#cashRec', '200');
  await shot('6-bill'); 
  await page.click('#saveBtn');
  // register left empty -> engine refuses
  await page.waitForFunction(() => document.querySelector('#saveErr').textContent.length > 0);
  step('save blocked without H1 details: ' + (await page.textContent('#saveErr')).slice(0, 60));
  await page.fill('#rPatient', 'Ramesh K'); await page.fill('#rDoctor', 'Dr. Lakshmi'); await page.fill('#rDoctorAddr', 'City Clinic, Kukatpally');
  await page.click('#saveBtn'); await page.waitForSelector('pre.receipt');
  const receipt = await page.textContent('pre.receipt');
  if (!receipt.includes('Zifi 200') || !receipt.includes('Composition')) throw new Error('receipt content\n' + receipt);
  if (bills.length !== 1 || registerRows.length !== 1) throw new Error('bill not saved once');
  if (stock[0].stock_units !== 144 || stock[1].stock_units !== 40) throw new Error('stock not reduced ' + stock.map((x) => x.stock_units));
  await shot('7-receipt'); step(`bill ${bills[0].invoice_number} saved, stock 150->144 and 50->40, register row stored`);

  // offline bill: queued then synced
  await page.click('#againBtn'); await page.waitForSelector('#skuSearch');
  await page.fill('#skuSearch', 'dolo'); await page.click('.result[data-id=sku-dolo]'); await page.waitForSelector('#pkAdd'); await page.click('#pkAdd');
  offline = true; await page.click('#saveBtn'); await page.waitForSelector('.notice.warn');
  if (bills.length !== 1) throw new Error('offline bill reached server'); step('no internet -> bill kept on phone');
  offline = false; await page.evaluate(() => flushPendingBills()); await page.waitForFunction(() => JSON.parse(localStorage.getItem('bh_pending_bills') || '[]').length === 0);
  if (bills.length !== 2) throw new Error('queued bill not synced'); step('internet back -> queued bill synced once');
  await page.evaluate(() => flushPendingBills()); if (bills.length !== 2) throw new Error('double sync');

  await page.click('[data-back=business]'); await page.click('[data-go=history]'); await page.waitForSelector('#histList .result');
  await page.click('#histList .result:last-child'); await page.waitForSelector('pre.receipt');
  if (!(await page.textContent('pre.receipt')).includes('DUPLICATE')) throw new Error('reprint not marked duplicate'); step('reprint from history is marked DUPLICATE COPY');
  await page.click('[data-back=history]'); await page.click('[data-back=business]'); await page.click('[data-go=stock]'); await page.waitForSelector('#stockList .card');
  await shot('8-stock'); step('stock list shows ' + (await page.$$('#stockList .card')).length + ' batches');
  await page.click('[data-back=business]'); await page.waitForSelector('.menu');

  // ---- phone OTP user: pharmacy with no GSTIN / licence yet ----
  await page.click('#logoutBtn'); await page.waitForSelector('#otpForm');
  smsOn = true;
  await page.fill('#otpPhone', '+91 91234 56780'); await page.click('#otpForm button[type=submit]');
  await page.waitForSelector('#otpCode'); if (!(await page.textContent('#otpResend')).includes('Resend in')) throw new Error('no resend timer'); await shot('9-otp');
  await page.fill('#otpCode', '111111'); await page.click('#otpForm button[type=submit]');
  await page.waitForFunction(() => document.querySelector('#otpErr').textContent.includes('OTP')); step('wrong OTP rejected');
  await page.fill('#otpCode', '123456'); await page.click('#otpForm button[type=submit]');
  await page.waitForSelector('#regForm'); step('OTP login -> registration');
  await page.fill('#tradeName', 'Lakshmi Medical Hall'); await page.fill('#phone', '9123456780'); await page.fill('#address', 'Bus stand road, Siddipet, Telangana');
  await page.fill('#idsNote', 'Drug licence renewal pending, will add next week');
  await page.click('#regForm button[type=submit]');
  await page.waitForSelector('#idsBtn'); if (!(await page.textContent('.notice.info')).includes('100 days left')) throw new Error('trial days not shown');
  await shot('10-trial-no-licence'); step('pharmacy registered without GSTIN/licence: trial + "add later" reminder with note');
  await page.click('#idsBtn'); await page.waitForSelector('#idsForm');
  await page.fill('#drugLicence1', 'ABC'); await page.click('#idsForm button[type=submit]');
  if (!(await page.textContent('[data-err=drugLicence1]'))) throw new Error('bad licence not caught');
  await page.fill('#gstin', '36ABCDE1234F1Z1'); await page.fill('#drugLicence1', 'TS/SDP/2025-777'); await page.fill('#idsNote', ''); await page.click('#idsForm button[type=submit]');
  await page.waitForSelector('.notice.good'); if (await page.$('#idsBtn')) throw new Error('reminder still shown');
  const lak = businesses.find((b) => b.trade_name === 'Lakshmi Medical Hall'); if (lak.drug_licence_1 !== 'TS/SDP/2025-777' || lak.ids_note !== null) throw new Error('ids not saved');
  step('licence added later from the shop screen');
  // trial over -> billing closed
  lak.trial_ends_at = new Date(Date.now() - 86400000).toISOString(); await page.reload(); await page.waitForSelector('.notice.error');
  if (await page.$('[data-go=bill]')) throw new Error('billing open after trial'); step('trial ended -> billing closed, help desk message');
  lak.trial_ends_at = new Date(Date.now() + 86400000 * 100).toISOString();
  await page.click('#logoutBtn'); await page.waitForSelector('#otpForm'); await page.click('[data-tab=signin]');
  await page.fill('#email', 'owner@test.local'); await page.fill('#password', 'pilot-pass-123'); await page.click('#authForm button[type=submit]'); await page.waitForSelector('.badge');

  // XSS check: a malicious shop name must render as text
  businesses[0].trade_name = '<img src=x onerror=alert(1)>'; await page.reload(); await page.waitForSelector('.badge');
  if (await page.$('h3 img')) throw new Error('XSS!'); step('shop name with HTML is escaped');
  const wide = await page.evaluate(() => document.documentElement.scrollWidth); if (wide > 390) throw new Error('horizontal scroll ' + wide); step('no horizontal scroll at 390px');

  console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no console errors');
  await browser.close(); server.close();
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
