// Browser test of app/ with a simulated Supabase. Run: npm run test:ui (needs Playwright + Chromium).
let pageRef;
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const OUT = fs.mkdtempSync(path.join(require('os').tmpdir(), 'bharose-ui-'));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'text/plain' }); fs.createReadStream(p).pipe(res);
}).listen(8765);

// ---- in-memory fake Supabase ----
const users = {}; const businesses = []; const members = []; const helpdesk = new Set();
const botCodes = {}; const magicTokens = {};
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
  { id: 'sku-azee', brand_name: 'Azee 500', salt_composition: 'Azithromycin 500mg', dosage_form: 'Tab', pack_size: 3, pack_label: '3 Tab', mrp: 71.5, schedule: 'H', category: 'Rx', gst_rate: 12, hsn: '3004', verified: true },
];
const stock = []; const bills = []; const registerRows = []; const customers = [];
const distPublished = []; const distGrants = [];
const shopPhotos = []; const objects = {}; const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const circleContacts = []; const circleMembers = []; const circleOrders = []; const customerFiles = []; const placesRows = []; const videosRows = []; const circleObjects = {};
const distributors = []; const shortage = []; const purchaseLines = []; const money = []; const schedRows = [];
const shopAliases = [];
const watch = []; const staff = []; const salaryMonths = []; const adjustments = [];
const Salary = require(ROOT + '/lib/salary.js');
// tiny PostgREST filter: eq / neq / gt / in
function filterRows(rows, params) {
  return rows.filter((r) => [...params.entries()].every(([k, v]) => {
    if (['select', 'order', 'limit', 'offset', 'columns'].includes(k)) return true;
    const [op, ...rest] = v.split('.'); const val = rest.join('.');
    if (op === 'eq') return String(r[k]) === val;
    if (op === 'neq') return String(r[k]) !== val;
    if (op === 'gt') return Number(r[k]) > Number(val);
    if (op === 'gte') return String(r[k]) >= val;
    if (op === 'lte') return String(r[k]) <= val;
    if (op === 'lt') return String(r[k]) < val;
    if (op === 'in') return val.replace(/^\(|\)$/g, '').split(',').map((x) => x.replace(/"/g, '')).includes(String(r[k]));
    return true;
  }));
}

async function handle(route) {
  const req = route.request(); const url = new URL(req.url()); const p = url.pathname; let body = null; try { body = req.postData() ? JSON.parse(req.postData()) : null; } catch { body = null; }
  const json = (status, data, headers = {}) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', ...headers }, body: JSON.stringify(data) });
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  const u = userFromAuth(req.headers());
  if (p === '/auth/v1/signup') { if (users[body.email]) return json(422, { msg: 'User already registered', error_code: 'user_already_exists' }); const nu = { id: uuid(), email: body.email, password: body.password }; users[body.email] = nu; return json(200, session(nu)); }
  if (p === '/auth/v1/token') { const x = users[body.email]; if (!x || x.password !== body.password) return json(400, { error: 'invalid_grant', error_description: 'Invalid login credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' }); return json(200, session(x)); }
  if (p === '/auth/v1/otp') { if (!smsOn) return json(400, { code: 400, error_code: 'sms_send_failed', msg: 'Unsupported phone provider' }); otps[body.phone] = '123456'; return json(200, {}); }
  if (p === '/auth/v1/verify' && body && body.token_hash) { const em = magicTokens[body.token_hash]; delete magicTokens[body.token_hash]; if (!em || body.type !== 'magiclink') return json(403, { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' }); return json(200, session(users[em])); }
  if (p === '/functions/v1/redeem-signin' && body && body.pin) { if (body.pin !== '123456') return json(400, { error: 'expired' }); const key = 'ph+91' + body.phone + '@phone.local'; if (!users[key]) users[key] = { id: uuid(), email: key, phone: '91' + body.phone }; const th = 'th-' + uuid(); magicTokens[th] = key; return json(200, { token_hash: th, open: null }); }
  if (p === '/functions/v1/redeem-signin') { const c = botCodes[body && body.code]; if (!c || c.used) return json(400, { error: 'expired' }); c.used = true; if ((c.open || null) !== (body.open || null)) return json(400, { error: 'expired' }); const th = 'th-' + uuid(); magicTokens[th] = c.email; return json(200, { token_hash: th, open: c.open }); }
  if (p === '/auth/v1/verify') { if (otps[body.phone] !== body.token) return json(403, { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' }); const key = 'ph' + body.phone + '@phone.local'; if (!users[key]) users[key] = { id: uuid(), email: key, phone: body.phone.slice(1) }; return json(200, session(users[key])); }
  if (p === '/auth/v1/user') return u ? json(200, { id: u.id, email: u.email, aud: 'authenticated', role: 'authenticated' }) : json(401, { msg: 'no' });
  if (p === '/auth/v1/logout') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  if (p === '/rest/v1/rpc/is_helpdesk') return json(200, !!u && helpdesk.has(u.id));
  if (p === '/rest/v1/rpc/register_business') {
    const v = R.validateRegistration({ businessType: body.p_business_type, tradeName: body.p_trade_name, gstin: body.p_gstin, drugLicence1: body.p_drug_licence_1, drugLicence2: body.p_drug_licence_2, phone: body.p_phone, address: body.p_address, gstBilling: body.p_gst_billing, idsNote: body.p_ids_note });
    if (!v.ok) return json(400, { message: Object.values(v.errors)[0], code: '22023' });
    if (businesses.some((b) => b.drug_licence_1 && b.drug_licence_1 === v.value.drugLicence1)) return json(409, { message: 'This drug licence is already registered; contact the help desk', code: '23505' });
    const b = { id: uuid(), business_type: v.value.businessType, trade_name: v.value.tradeName, gstin: v.value.gstin, state_code: v.value.stateCode, drug_licence_1: v.value.drugLicence1, drug_licence_2: v.value.drugLicence2, phone: v.value.phone, address: v.value.address, gst_billing: v.value.gstBilling, ids_note: v.value.idsNote, app_mode: body.p_app_mode || 'full', status: 'trial', trial_ends_at: new Date(Date.now() + 100 * 86400000).toISOString(), status_reason: null, created_at: new Date().toISOString() };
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
  if (p === '/rest/v1/businesses' && req.method() === 'PATCH') {
    const b = filterRows(businesses, url.searchParams)[0];
    if (!members.some((m) => m.user_id === u.id && m.business_id === b.id && m.role === 'owner')) return json(403, { message: 'denied' });
    if (!['full', 'stock'].includes(body.app_mode)) return json(400, { message: 'check constraint', code: '23514' });
    b.app_mode = body.app_mode; return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  }
  if (p === '/rest/v1/rpc/business_alerts') {
    const today = Date.now(); const out = [];
    for (const s of stock.filter((x) => x.business_id === body.p_business && x.stock_units > 0)) {
      const sku = catalog.find((c) => c.id === s.sku_id); const days = (Date.parse(s.expiry) - today) / 86400000;
      const base = { sku_id: s.sku_id, brand_name: sku.brand_name, pack_size: sku.pack_size, batch_id: s.id, batch_no: s.batch_no, expiry: s.expiry, stock_units: s.stock_units, last_out: null, received_at: new Date().toISOString() };
      if (days < 0) out.push({ kind: 'expired', ...base }); else if (days <= (body.p_expiry_days || 90)) out.push({ kind: 'near_expiry', ...base });
    }
    for (const w of watch.filter((x) => x.business_id === body.p_business)) {
      const sku = catalog.find((c) => c.id === w.sku_id); const units = stock.filter((x) => x.business_id === body.p_business && x.sku_id === w.sku_id).reduce((a, x) => a + x.stock_units, 0);
      if (w.min_units != null && units < w.min_units) out.push({ kind: 'special_low', sku_id: w.sku_id, brand_name: sku.brand_name, pack_size: sku.pack_size, batch_id: null, batch_no: null, expiry: null, stock_units: units, min_units: w.min_units, note: w.note });
    }
    return json(200, out);
  }
  if (p === '/rest/v1/business_watch') {
    if (req.method() === 'POST') { if (watch.some((w) => w.business_id === body.business_id && w.sku_id === body.sku_id)) return json(409, { message: 'duplicate', code: '23505' }); watch.push(body); return json(201, null); }
    if (req.method() === 'PATCH') { Object.assign(filterRows(watch, url.searchParams)[0], body); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); }
    if (req.method() === 'DELETE') { for (const w of filterRows(watch, url.searchParams)) watch.splice(watch.indexOf(w), 1); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); }
    return json(200, filterRows(watch, url.searchParams).map((w) => ({ ...w, sku: catalog.find((c) => c.id === w.sku_id) })));
  }
  if (p === '/rest/v1/rpc/adjust_stock') {
    const s = stock.find((x) => x.id === body.p_batch && x.business_id === body.p_business);
    if (body.p_counted_units < 0) return json(400, { message: 'Counted stock cannot be negative', code: '22023' });
    adjustments.push({ batch: s.id, diff: body.p_counted_units - s.stock_units, reason: body.p_reason }); s.stock_units = body.p_counted_units; return json(200, null);
  }
  if (p === '/rest/v1/rpc/stock_sales_summary') {
    const rows = {};
    for (const s of stock.filter((x) => x.business_id === body.p_business)) {
      const sku = catalog.find((c) => c.id === s.sku_id); const r = rows[s.sku_id] || (rows[s.sku_id] = { sku_id: s.sku_id, brand_name: sku.brand_name, pack_size: sku.pack_size, category: sku.category, opening_units: 0, purchased_units: 0, closing_units: 0, sold_units: 0, billed_units: 0, purchased_cost_paise: 0, sold_mrp_paise: 0, sold_cost_paise: 0, closing_cost_paise: 0, closing_mrp_paise: 0, sold_90d_units: 0 });
      const sold = s.received - s.stock_units; const per = (v, u) => Math.round(u * v / sku.pack_size);
      r.purchased_units += s.received; r.closing_units += s.stock_units; r.sold_units += sold; r.sold_90d_units += sold;
      r.purchased_cost_paise += per(s.cost_paise || 0, s.received); r.sold_mrp_paise += per(s.mrp_paise, sold); r.sold_cost_paise += per(s.cost_paise || 0, sold);
      r.closing_cost_paise += per(s.cost_paise || 0, s.stock_units); r.closing_mrp_paise += per(s.mrp_paise, s.stock_units);
    }
    return json(200, Object.values(rows));
  }
  if (p === '/rest/v1/staff') {
    if (req.method() === 'POST') { staff.push({ id: uuid(), active: true, role_title: null, phone: null, ...body }); return json(201, null); }
    return json(200, filterRows(staff, url.searchParams));
  }
  if (p === '/rest/v1/salary_months') {
    const calc = (r) => { const c = Salary.calculateSalary({ monthlySalaryPaise: r.monthly_salary_paise, workingDays: Number(r.working_days), presentDays: Number(r.present_days), paidLeaveDays: Number(r.paid_leave_days), additionsPaise: r.additions_paise, deductionsPaise: r.deductions_paise }); return Object.assign(r, { per_day_paise: c.perDayPaise, earned_paise: c.earnedPaise, net_paise: c.netPaise }); };
    if (req.method() === 'POST') { for (const r of [].concat(body)) { if (salaryMonths.some((x) => x.staff_id === r.staff_id && x.month === r.month)) return json(409, { message: 'duplicate', code: '23505' }); salaryMonths.push(calc({ id: uuid(), paid_on: null, payment_mode: null, ...r })); } return json(201, null); }
    if (req.method() === 'PATCH') { for (const r of filterRows(salaryMonths, url.searchParams)) calc(Object.assign(r, body)); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); }
    return json(200, filterRows(salaryMonths, url.searchParams));
  }
  if (p === '/rest/v1/businesses') { let rows = helpdesk.has(u.id) ? businesses : businesses.filter((b) => members.some((m) => m.user_id === u.id && m.business_id === b.id)); rows = filterRows(rows, url.searchParams); return json(200, rows); }
  if (p === '/rest/v1/sales_bills') {
    if ((url.searchParams.get('select') || '').includes('cash_paise')) return json(200, bills.map((b) => ({ ...b, cash_paise: b.bill.payment.cashPaise, upi_paise: b.bill.payment.upiPaise, card_paise: b.bill.payment.cardPaise })));
    if ((url.searchParams.get('select') || '').includes('invoice_number')) return json(200, filterRows(bills, url.searchParams).slice().reverse());
    return json(200, [{ payable_paise: 12200 }, { payable_paise: 7000 }]);
  }
  if (p === '/rest/v1/stock_batches') {
    if (req.method() === 'HEAD' || req.headers()['prefer']?.includes('count')) return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-range': '*/14', 'access-control-expose-headers': 'content-range' }, contentType: 'application/json', body: '[]' });
    let rows = filterRows(stock, url.searchParams);
    if ((url.searchParams.get('select') || '').includes('sku:')) rows = rows.map((r) => ({ ...r, sku: catalog.find((c) => c.id === r.sku_id) }));
    return json(200, rows.sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999')));
  }
  // Distributor stock: the chemist's view never carries rates (the SQL function leaves rate_paise out).
  if (p === '/rest/v1/rpc/distributor_publish') { const ds = businesses.find((x) => x.id === body.p_distributor); for (const it of body.p_items) distPublished.push({ source: body.p_source, distributor_id: body.p_distributor, distributor_name: ds.trade_name, as_of: body.p_as_of, shared_at: new Date().toISOString(), name: it.name, strength: it.strength, pack: it.pack, qty: it.qty, availability: it.availability, rate_paise: it.rate_paise }); return json(200, uuid()); }
  if (p === '/rest/v1/rpc/chemist_distributor_stock') {
    // Mirrors the SQL: latest list of each distributor only; one line per medicine, best batch wins (in > low > out > unknown); no batch, quantity or rate.
    const R = { in: 3, low: 2, out: 1, unknown: 0 }; const agg = new Map();
    const lastAt = new Map(); for (const r of distPublished) if (!(lastAt.get(r.distributor_id) >= r.shared_at)) lastAt.set(r.distributor_id, r.shared_at);
    for (const r of distPublished.filter((x) => x.shared_at === lastAt.get(x.distributor_id))) { const k = [r.distributor_id, r.name, r.strength, r.pack].join('|'); const g = agg.get(k) || { distributor_id: r.distributor_id, distributor_name: r.distributor_name, as_of: r.as_of, shared_at: r.shared_at, name: r.name, strength: r.strength, pack: r.pack, availability: 'unknown' }; if (R[r.availability] > R[g.availability]) g.availability = r.availability; agg.set(k, g); }
    return json(200, [...agg.values()]);
  }
  if (p === '/rest/v1/rpc/distributor_grants_list') return json(200, distGrants.map((g) => ({ ...g })));
  if (p === '/rest/v1/rpc/distributor_grant') { distGrants.push({ chemist_id: uuid(), chemist_name: 'Ravi Medicals', chemist_code: body.p_chemist_code, granted_at: new Date().toISOString(), revoked_at: null }); return json(200, 'Ravi Medicals'); }
  if (p === '/rest/v1/rpc/distributor_revoke') { const g = distGrants.find((x) => x.chemist_id === body.p_chemist); if (g) g.revoked_at = new Date().toISOString(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); }
  if (p === '/rest/v1/rpc/search_medicine_sku') return json(200, catalog.filter((c) => c.brand_name.toLowerCase().includes(body.search_text.toLowerCase())).map((c) => ({ sku_id: c.id, brand_name: c.brand_name })));
  if (p === '/rest/v1/medicine_master') { const rows = filterRows(catalog, url.searchParams); return json(200, (req.headers()['accept'] || '').includes('vnd.pgrst.object') ? rows[0] : rows); }
  if (p === '/rest/v1/rpc/add_medicine') { const id = 'sku-' + uuid(); catalog.push({ id, brand_name: body.p_brand_name, salt_composition: body.p_salt_composition, dosage_form: body.p_dosage_form, pack_size: body.p_pack_size, pack_label: `${body.p_pack_size} ${body.p_dosage_form}`, mrp: body.p_mrp_paise / 100, schedule: body.p_schedule, category: body.p_category, gst_rate: body.p_gst_rate, hsn: null, verified: false }); return json(200, id); }
  if (p === '/rest/v1/rpc/receive_stock') { const b = { id: uuid(), business_id: body.p_business, sku_id: body.p_sku, batch_no: body.p_batch_no, expiry: body.p_expiry, mrp_paise: body.p_mrp_paise, cost_paise: body.p_cost_paise, stock_units: body.p_units, received: body.p_units, gst_rate: body.p_gst_rate }; stock.push(b); return json(200, b.id); }
  if (p === '/rest/v1/rpc/next_invoice_sequence') return json(200, bills.length + 1);
  const noContent = () => route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  const table = (list, check, defaults = {}) => {
    if (req.method() === 'POST') { let last = null; for (const r of [].concat(body)) { const e = check && check(r); if (e) return json(400, { message: e, code: '23514' }); last = { id: uuid(), created_at: new Date().toISOString(), ...defaults, ...r }; list.push(last); } return json(201, (req.headers()['accept'] || '').includes('vnd.pgrst.object') ? last : null); }
    if (req.method() === 'PATCH') { const hit = filterRows(list, url.searchParams); for (const r of hit) Object.assign(r, body); return (req.headers()['prefer'] || '').includes('return=representation') ? json(200, hit) : noContent(); }
    if (req.method() === 'DELETE') { for (const r of filterRows(list, url.searchParams)) list.splice(list.indexOf(r), 1); return noContent(); }
    const rows = filterRows(list, url.searchParams); return json(200, (req.headers()['accept'] || '').includes('vnd.pgrst.object') ? (rows[0] ?? null) : rows);
  };
  if (p === '/rest/v1/distributors') return table(distributors);
  if (p === '/rest/v1/shop_item_aliases') {
    if (req.method() === 'POST') { for (const r of [].concat(body)) { if (r.created_by || r.id) return json(403, { message: 'permission denied' }); const hit = shopAliases.find((a) => a.business_id === r.business_id && a.alias_key === r.alias_key); if (hit) Object.assign(hit, r); else shopAliases.push({ id: uuid(), ...r }); } return json(201, null); }
    return json(200, filterRows(shopAliases, url.searchParams));
  }
  if (p === '/rest/v1/shop_photos') {
    const one = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
    if (req.method() === 'POST') { const row = { id: uuid(), created_at: new Date().toISOString(), customer_id: null, note: null, ai_items: null, ai_read_at: null, ...body }; if (!row.path.startsWith(row.business_id + '/')) return json(400, { message: 'check', code: '23514' }); shopPhotos.push(row); return json(201, one ? row : [row]); }
    if (req.method() === 'DELETE') { for (const r of filterRows(shopPhotos, url.searchParams)) shopPhotos.splice(shopPhotos.indexOf(r), 1); return noContent(); }
    if (req.method() === 'PATCH') { for (const r of filterRows(shopPhotos, url.searchParams)) Object.assign(r, body); return noContent(); }
    const rows = filterRows(shopPhotos, url.searchParams).slice().reverse(); return json(200, one ? rows[0] || null : rows);
  }
  { const m = p.match(/^\/storage\/v1\/object\/(sign\/|authenticated\/)?(shop-photos|circle-files|shop-videos)(?:\/(.*))?$/); if (m) {
    const [, mode, bucket, rest] = m; const key = rest ? decodeURIComponent(rest) : null; const store = bucket === 'shop-photos' ? objects : (circleObjects[bucket] || (circleObjects[bucket] = {}));
    const hdr = { 'access-control-allow-origin': '*' };
    if (mode === 'sign/') {
      if (req.method() === 'POST') return json(200, body.paths.map((x) => ({ path: x, signedURL: `/object/sign/${bucket}/${x}?token=t`, error: null })));
      return route.fulfill({ status: 200, contentType: bucket === 'shop-videos' ? 'video/mp4' : 'image/png', headers: hdr, body: bucket === 'shop-videos' ? Buffer.alloc(0) : PNG });
    }
    if (!key && req.method() === 'DELETE') { for (const x of body.prefixes) delete store[x]; return json(200, []); }
    if (mode === 'authenticated/' || req.method() === 'GET') return store[key] ? route.fulfill({ status: 200, contentType: 'application/octet-stream', headers: hdr, body: store[key] }) : json(404, { message: 'not found' });
    if (bucket === 'circle-files' && !key.startsWith(u.id + '/')) return json(403, { message: 'new row violates row-level security policy' });
    store[key] = req.postDataBuffer(); return json(200, { Key: `${bucket}/${key}`, Id: uuid() });
  } }
  // ---- customer circle ----
  const objOr = (row) => json(201, (req.headers()['accept'] || '').includes('vnd.pgrst.object') ? row : [row]);
  const shopCard = (b) => ({ id: b.id, trade_name: b.trade_name, address: b.address, phone: b.phone, lat: b.lat ?? null, lng: b.lng ?? null, open: b.circle_open !== false && (b.status === 'approved' || (b.status === 'trial' && new Date(b.trial_ends_at) > new Date())) });
  if (p === '/rest/v1/rpc/circle_shop') { const b = businesses.find((x) => x.id === body.p_business); return json(200, b ? [shopCard(b)] : []); }
  if (p === '/rest/v1/rpc/find_circle_shop') return json(200, businesses.filter((b) => b.phone === body.p_phone && shopCard(b).open).map((b) => ({ id: b.id, trade_name: b.trade_name, address: b.address })));
  if (p === '/rest/v1/rpc/join_circle') {
    const b = businesses.find((x) => x.id === body.p_business); if (!b || !shopCard(b).open) return json(400, { message: 'This shop is not taking customers now', code: '22023' });
    const ex = circleMembers.find((c) => c.business_id === b.id && c.user_id === u.id); const row = { business_id: b.id, user_id: u.id, name: body.p_name, phone: body.p_phone, account_type: body.p_account_type, profession: body.p_profession, created_at: new Date().toISOString() };
    if (ex) Object.assign(ex, row); else circleMembers.push(row); return noContent();
  }
  if (p === '/rest/v1/rpc/my_circle_shops') return json(200, circleMembers.filter((c) => u && c.user_id === u.id).map((c) => ({ ...shopCard(businesses.find((b) => b.id === c.business_id)), name: c.name, member_phone: c.phone, account_type: c.account_type, profession: c.profession })));
  if (p === '/rest/v1/rpc/circle_stock_search') {
    if (!circleMembers.some((c) => c.business_id === body.p_business && c.user_id === u.id)) return json(403, { message: 'Join this shop first', code: '42501' });
    const q = body.p_query.toLowerCase();
    return json(200, catalog.filter((m) => m.brand_name.toLowerCase().startsWith(q) || m.salt_composition.toLowerCase().includes(q)).map((m) => ({ sku_id: m.id, brand_name: m.brand_name, pack_label: m.pack_label, available: stock.some((s) => s.business_id === body.p_business && s.sku_id === m.id && s.stock_units > 0) })));
  }
  if (p === '/rest/v1/rpc/circle_request_medicine') { const c = circleMembers.find((x) => x.business_id === body.p_business && x.user_id === u.id); const m = catalog.find((x) => x.id === body.p_sku); shortage.push({ id: uuid(), business_id: body.p_business, sku_id: body.p_sku, name: m ? m.brand_name : body.p_name, qty: body.p_qty, source: 'customer', customer_name: c.name, customer_phone: c.phone, status: 'open', created_at: new Date().toISOString() }); return noContent(); }
  if (p === '/rest/v1/rpc/set_order_status') {
    const o = circleOrders.find((x) => x.id === body.p_order); const member = members.some((m) => m.business_id === o.business_id && m.user_id === u.id);
    if (!member && (body.p_status !== 'cancelled' || o.status !== 'new')) return json(400, { message: 'Only a new order can be cancelled', code: '22023' });
    o.status = body.p_status; if (body.p_shop_note) o.shop_note = body.p_shop_note; return noContent();
  }
  if (p === '/rest/v1/rpc/set_shop_location') { const b = businesses.find((x) => x.id === body.p_business); Object.assign(b, { lat: body.p_lat, lng: body.p_lng, circle_open: body.p_circle_open }); return noContent(); }
  if (p === '/rest/v1/customer_files') {
    if (req.method() === 'POST') { const row = { id: uuid(), user_id: u.id, created_at: new Date().toISOString(), ...body }; if (!row.path.startsWith(`${u.id}/${row.folder}/`)) return json(400, { message: 'check', code: '23514' }); customerFiles.push(row); return objOr(row); }
    if (req.method() === 'DELETE') { for (const r of filterRows(customerFiles, url.searchParams)) customerFiles.splice(customerFiles.indexOf(r), 1); return noContent(); }
    return json(200, filterRows(customerFiles.filter((r) => r.user_id === u.id), url.searchParams).slice().reverse());
  }
  if (p === '/rest/v1/circle_orders') {
    if (req.method() === 'POST') { if (!circleMembers.some((c) => c.business_id === body.business_id && c.user_id === u.id)) return json(403, { message: 'new row violates row-level security policy', code: '42501' }); const row = { id: uuid(), user_id: u.id, status: 'new', shop_note: null, created_at: new Date().toISOString(), ...body }; circleOrders.push(row); return json(201, null); }
    const head = req.method() === 'HEAD'; const rows = filterRows(circleOrders, url.searchParams).slice().reverse();
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', 'content-range': `0-${rows.length}/${rows.length}` }, body: head ? '' : JSON.stringify(rows) });
  }
  if (p === '/rest/v1/circle_members') {
    if (req.method() === 'DELETE') for (const r of filterRows(circleMembers, url.searchParams)) { for (const c of circleContacts) if (c.business_id === r.business_id && (c.user_id === r.user_id || c.phone === r.phone)) c.status = 'declined'; }
    return table(circleMembers);
  }
  if (p === '/rest/v1/circle_contacts') { const rows = filterRows(circleContacts.filter((c) => members.some((m) => m.business_id === c.business_id && m.user_id === u.id)), url.searchParams); return json(200, rows.slice().reverse()); }
  if (p === '/rest/v1/rpc/add_circle_contacts') {
    let n = 0;
    for (const e of body.p_contacts) { const ph = String(e.phone || '').replace(/\D/g, '').slice(-10); if (!/^[6-9]\d{9}$/.test(ph) || circleContacts.some((c) => c.business_id === body.p_business && c.phone === ph)) continue; circleContacts.push({ business_id: body.p_business, phone: ph, name: e.name || null, source: body.p_source, status: 'listed', user_id: null, invited_at: null, created_at: new Date().toISOString() }); n += 1; }
    return json(200, n);
  }
  if (p === '/rest/v1/rpc/mark_circle_invited') { const c = circleContacts.find((x) => x.business_id === body.p_business && x.phone === body.p_phone); if (c) c.invited_at = new Date().toISOString(); return noContent(); }
  if (p === '/rest/v1/rpc/claim_circle_contacts') {
    const ph = u && u.phone ? String(u.phone).slice(-10) : null; const out = [];
    for (const c of circleContacts) {
      if (!ph || c.phone !== ph || c.status !== 'listed' || circleMembers.some((m) => m.business_id === c.business_id && m.user_id === u.id)) continue;
      const b = businesses.find((x) => x.id === c.business_id);
      circleMembers.push({ business_id: c.business_id, user_id: u.id, name: c.name && c.name.length >= 2 ? c.name : ph, phone: ph, account_type: 'personal', profession: null, created_at: new Date().toISOString() });
      c.status = 'joined'; c.user_id = u.id; out.push({ business_id: b.id, trade_name: b.trade_name });
    }
    return json(200, out);
  }
  if (p === '/rest/v1/emergency_places') {
    if (req.method() === 'POST') { const shopMember = members.some((m) => m.business_id === body.business_id && m.user_id === u.id); placesRows.push({ id: uuid(), created_at: new Date().toISOString(), created_by: u.id, source: shopMember ? 'shop' : 'customer', approved: shopMember, ...body }); return json(201, null); }
    if (req.method() !== 'GET') return table(placesRows);
    const shopMember = (bid) => members.some((m) => m.business_id === bid && m.user_id === u.id);
    return json(200, filterRows(placesRows.filter((r) => shopMember(r.business_id) || r.approved || r.created_by === u.id), url.searchParams));
  }
  if (p === '/rest/v1/shop_videos') {
    if (req.method() === 'POST') { if (body.youtube_id && !/^[A-Za-z0-9_-]{11}$/.test(body.youtube_id)) return json(400, { message: 'check', code: '23514' }); videosRows.push({ id: uuid(), created_at: new Date().toISOString(), youtube_id: null, path: null, mime: null, ...body }); return json(201, null); }
    const one = (req.headers()['accept'] || '').includes('vnd.pgrst.object'); if (req.method() !== 'GET') return table(videosRows);
    const rows = filterRows(videosRows, url.searchParams).slice().reverse(); return json(200, one ? rows[0] || null : rows);
  }
  if (p === '/functions/v1/verify-certificate') {
    const row = shopPhotos.find((x) => x.id === body.photo_id); const b = businesses.find((x) => x.id === row.business_id);
    const extracted = { document: 'drug_licence', gstin: null, licence_numbers: ['TS/SDP/2025-777'], forms: ['20B'], legal_name: 'Lakshmi Medical Hall', trade_name: null, valid_upto: '2030-03-31', issuing_state: 'Telangana' };
    const checks = { kind: true, number: b.drug_licence_1 === 'TS/SDP/2025-777', number_missing: !b.drug_licence_1, valid: true, name: true };
    const ok = row.doc_type === 'dl20' && checks.number;
    row.ai_check = { ok, checks, extracted };
    if (ok && b.status === 'trial') { b.status = 'approved'; b.status_reason = 'AI verified certificates'; }
    return json(200, { ok, checks, extracted, status: b.status });
  }
  if (p === '/functions/v1/extract-purchase-bill') {
    const row = shopPhotos.find((x) => x.id === body.photo_id); if (!row || row.kind !== 'purchase_bill') return json(400, { error: 'Only purchase bills can be read here.' });
    if (row.size_bytes === 4444) { row.ai_items = { kind: 'purchase_bill', is_invoice: false, supplier: { name: null, gstin: null }, invoice: { no: null, date: null }, totals: {}, lines: [], warnings: ['This does not look like a purchase bill.'] }; return json(200, row.ai_items); }
    const cand = (id) => { const m = catalog.find((x) => x.id === id); return { sku_id: m.id, brand_name: m.brand_name, pack_label: m.pack_label, pack_size: m.pack_size, mrp: m.mrp, similarity_score: 0.9 }; };
    const result = { kind: 'purchase_bill', is_invoice: true, supplier: { name: 'Sri Balaji Pharma Distributors', gstin: '36AABCB1234C1Z5' }, invoice: { no: 'SB/1234', date: '2026-12-10' }, totals: { taxable: 695, gst: 83.4, grand_total: 778.4 }, warnings: [], lines: [
      { line_no: 1, product_name: 'DOLO 650 TAB', pack: '15 TAB', hsn: '3004', batch_no: 'DL123', expiry: '08/28', qty: 10, free_qty: 2, mrp: 30.91, rate: 22.5, discount_percent: 0, gst_percent: 12, amount: 225, ai_confidence: 0.95, status: 'auto_matched', selected_sku_id: 'sku-dolo', candidates: [cand('sku-dolo')] },
      { line_no: 2, product_name: 'ZIFI 200 TAB', pack: '10 TAB', hsn: null, batch_no: 'ZF9', expiry: null, qty: 5, free_qty: 0, mrp: 109.5, rate: 80, discount_percent: 5, gst_percent: 12, amount: 380, ai_confidence: 0.8, status: 'needs_review', selected_sku_id: null, candidates: [cand('sku-zifi')] },
      { line_no: 3, product_name: 'UNKNOWN XYZ 5', pack: null, hsn: null, batch_no: 'Q1', expiry: '01/29', qty: 3, free_qty: 0, mrp: 50, rate: 30, discount_percent: 0, gst_percent: 12, amount: 90, ai_confidence: 0.4, status: 'manual_required', selected_sku_id: null, candidates: [] },
    ] };
    row.ai_items = result; row.ai_read_at = new Date().toISOString(); return json(200, result);
  }
  if (p === '/functions/v1/extract-prescription') {
    const row = shopPhotos.find((x) => x.id === body.photo_id); if (!row) return json(404, { error: 'Photo not found.' });
    const items = [
      { line_no: 1, raw_drug_name: 'Dolo 650', strength: null, dosage_form: 'Tab', frequency: '1-0-1', duration_days: 5, prescribed_quantity: null, calculated_units: 10, status: 'auto_matched', selected_sku_id: 'sku-dolo', candidates: [{ sku_id: 'sku-dolo', brand_name: 'Dolo 650', pack_label: '15 Tab', similarity_score: 1 }] },
      { line_no: 2, raw_drug_name: 'Zifi', strength: '200', dosage_form: 'Tab', frequency: 'BD', duration_days: 5, prescribed_quantity: null, calculated_units: 10, status: 'needs_review', selected_sku_id: null, candidates: [{ sku_id: 'sku-zifi', brand_name: 'Zifi 200', pack_label: '10 Tab', similarity_score: 0.8 }] },
      { line_no: 3, raw_drug_name: 'Becosul', strength: null, dosage_form: 'Cap', frequency: 'OD', duration_days: 10, prescribed_quantity: null, calculated_units: 10, status: 'manual_required', selected_sku_id: null, candidates: [] },
    ];
    row.ai_items = items; row.ai_read_at = new Date().toISOString();
    return json(200, { request_id: 'r1', model: 'gemini-2.5-flash', is_prescription: true, items, summary: { total: 3, auto_matched: 1, needs_review: 1, manual_required: 1 }, warnings: [], timings_ms: { gemini: 1, matching: 1, total: 2 } });
  }
  if (p === '/rest/v1/purchase_lines') {
    if (req.method() === 'POST') { for (const r of [].concat(body)) { if (r.created_by || r.id) return json(403, { message: 'permission denied' }); if (r.distributor_id && !distributors.some((d) => d.id === r.distributor_id && d.business_id === r.business_id)) return json(400, { message: 'Distributor is not in this business', code: '22023' }); purchaseLines.push({ id: uuid(), created_at: new Date().toISOString(), ...r }); } return route.fulfill({ status: 201, headers: { 'access-control-allow-origin': '*' } }); }
    const rows = filterRows(purchaseLines, url.searchParams).slice().sort((a, b) => b.created_at.localeCompare(a.created_at)).map((r) => ({ ...r, distributor: r.distributor_id ? { name: distributors.find((d) => d.id === r.distributor_id).name } : null }));
    return json(200, rows);
  }
  if (p === '/rest/v1/shortage_items') return table(shortage, (r) => (r.qty < 1 ? 'qty' : null), { status: 'open', distributor_id: null, sku_id: null, received_qty: 0 });
  if (p === '/rest/v1/money_entries') {
    if (req.method() === 'POST') body.entry_date = body.entry_date || new Date(Date.now() + 19800000).toISOString().slice(0, 10);
    return table(money, (r) => (r.amount_paise < 0 ? 'amount' : r.kind === 'customer_payment' && !r.customer_id ? 'customer' : null));
  }
  if (p === '/rest/v1/schedule_register') return json(200, filterRows(schedRows, url.searchParams));
  if (p === '/rest/v1/rpc/customer_dues') return json(200, customers.filter((c) => c.business_id === body.p_business && c._credit).map((c) => { const paid = money.filter((m) => m.kind === 'customer_payment' && m.customer_id === c.id).reduce((a, m) => a + m.amount_paise, 0); return { customer_id: c.id, name: c.name, phone: c.phone, credit_paise: c._credit, paid_paise: paid, due_paise: c._credit - paid }; }));
  if (p === '/rest/v1/rpc/distributor_dues') return json(200, distributors.filter((d) => d.business_id === body.p_business).map((d) => { const sum = (k) => money.filter((m) => m.kind === k && m.distributor_id === d.id).reduce((a, m) => a + m.amount_paise, 0); return { distributor_id: d.id, name: d.name, phone: d.phone, billed_paise: sum('distributor_bill'), paid_paise: sum('distributor_payment'), due_paise: sum('distributor_bill') - sum('distributor_payment') }; }));
  if (p === '/rest/v1/customers') {
    if (req.method() === 'POST') { const c = { id: uuid(), ...body }; customers.push(c); return json(201, { id: c.id }); }
    if (req.method() === 'PATCH') { for (const r of filterRows(customers, url.searchParams)) Object.assign(r, body); return noContent(); }
    const rows = filterRows(customers, url.searchParams);
    if ((url.searchParams.get('select') || '').includes('refill_on') && !(req.headers()['accept'] || '').includes('vnd.pgrst.object')) return json(200, rows);
    return json(200, rows[0] || null);
  }
  if (p === '/rest/v1/rpc/save_sales_bill') {
    if (offline) return route.abort('internetdisconnected');
    const bill = body.p_bill; const old = bills.find((x) => x.bill.clientBillId === bill.clientBillId); if (old) return json(200, old.id);
    if (bill.lines.some((l) => ['H1', 'X'].includes(l.meta.schedule)) && !(body.p_register || []).length) return json(400, { message: 'Schedule H1/X register details required', code: '22023' });
    for (const l of bill.lines) { const s = stock.find((x) => x.business_id === body.p_business && x.sku_id === l.meta.skuId && x.batch_no === l.meta.batchNo); s.stock_units -= l.quantity; }
    registerRows.push(...(body.p_register || []));
    const row = { id: uuid(), business_id: body.p_business, invoice_number: bill.invoiceNumber, billed_at: bill.createdAt, payable_paise: bill.totals.payablePaise, credit_paise: bill.payment.creditPaise, verified: bill.verified, bill };
    bills.push(row); return json(200, row.id);
  }
  return json(404, { message: 'unmocked ' + p });
}

const errorsRef = [];
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  // Logout asks "Log out?" first; later steps accept every dialog.
  let dialogAll = false;
  page.on('dialog', (d) => ((dialogAll || /Log out\?|లాగౌట్ చేయాలా/.test(d.message())) ? d.accept() : d.dismiss()).catch(() => {}));
  pageRef = page;
  const errors = errorsRef;
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.route('https://xeedfxkxecegmkxuqpti.supabase.co/**', handle);
  const shot = (name) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
  const step = (s) => console.log('✔', s);

  await page.goto('http://localhost:8765/app/index.html#m=9123456780');
  await page.waitForSelector('#otpForm'); if ((await page.inputValue('#otpPhone')) !== '9123456780' || (await page.evaluate(() => location.hash))) throw new Error('bot mobile not filled'); step('chatbot button fills the mobile number');
  await page.fill('#otpPhone', ''); await shot('1-login-te'); step('login screen opens on mobile OTP (Telugu)');
  await page.fill('#otpPhone', '98765'); await page.click('#otpForm button[type=submit]');
  if (!(await page.textContent('#otpErr'))) throw new Error('bad mobile not caught');
  await page.fill('#otpPhone', '9123456780'); await page.fill('#otpCode', '000000'); await page.click('#otpForm button[type=submit]');
  await page.waitForFunction(() => document.querySelector('#otpErr').textContent.includes('PIN')); step('wrong PIN rejected');
  await page.click('[data-tab=signup]');
  await page.fill('#email', 'owner@test.local'); await page.fill('#password', 'short'); await page.click('#authForm button[type=submit]');
  if (!(await page.textContent('#authErr')).includes('8')) throw new Error('short password not caught'); step('short password rejected');
  await page.fill('#password', 'pilot-pass-123'); await page.click('#authForm button[type=submit]');
  await page.waitForSelector('#stShop'); await page.click('#stShop'); await page.waitForSelector('#regForm'); step('signed up -> shop / customer choice -> registration form');
  await page.click('#regForm button[type=submit]');
  const errs = await page.$$eval('.err', (els) => els.map((e) => e.textContent).filter(Boolean));
  if (errs.length < 3) throw new Error('expected validation errors, got ' + errs.join('|')); step('empty form shows ' + errs.length + ' errors');
  await page.fill('#gstin', '36abcde1234f1z2');
  if (!(await page.textContent('[data-err=gstin]')).includes('చివరి అక్షరం')) throw new Error('bad checksum not shown live (Telugu)'); step('wrong GSTIN check digit flagged while typing, in Telugu');
  if (await page.isVisible('#gstBillRow')) throw new Error('GST billing offered without a valid GSTIN');
  await page.fill('#gstin', '36ABCDE1234F1Z1');
  if (!(await page.textContent('#gstOk')).includes('Telangana')) throw new Error('state not shown'); step('valid GSTIN shows state Telangana');
  if (!(await page.isVisible('#gstBillRow'))) throw new Error('GST billing not offered for valid GSTIN'); step('"GST billing" tick appears only after a valid GSTIN');
  await page.fill('#tradeName', 'Sri Sai Medicals'); await page.fill('#drugLicence1', 'TS/HYD/2024-12345'); await page.fill('#phone', '98765 43210'); await page.fill('#address', 'Main Road, Kukatpally, Hyderabad');
  await shot('2-register-filled'); { const left = await page.$$eval('[data-err]', (els) => els.map((e) => e.textContent).filter(Boolean)); if (left.length) throw new Error('stale errors: ' + left.join('|')); step('errors clear as fields are fixed'); }
  await page.click('#regForm button[type=submit]');
  await page.waitForSelector('.badge.b-trial'); await page.waitForSelector('[data-go=sales]'); await shot('3-trial'); step('registered -> 100-day trial, billing menu open at once');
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
  await page.waitForSelector('.badge.b-approved'); await page.waitForSelector('.tiles');
  const tileText = await page.$$eval('.tile b', (els) => els.map((e) => e.textContent));
  if (tileText.length !== 10 || await page.$('.tile small, .notice, .today, details')) throw new Error('home not buttons-only: ' + tileText.join('|'));
  await shot('5-approved-en'); step('home shows only the 9 job buttons: ' + tileText.join(', '));

  // ---- billing ----
  await page.click('[data-go=purchase]'); await page.click('[data-go=stockin]'); await page.waitForSelector('#skuSearch');
  await page.fill('#skuSearch', 'dolo'); await page.click('.result[data-id=sku-dolo]');
  await page.fill('#sBatch', 'DL2401'); await page.fill('#sExp', '08/28'); await page.fill('#sRate', '22.00'); await page.fill('#sPacks', '10'); await page.fill('#sFree', '0');
  await page.click('#stockForm button[type=submit]'); await page.waitForSelector('.notice.good');
  if (stock[0].stock_units !== 150 || stock[0].cost_paise !== 2200) throw new Error('stock-in wrong ' + JSON.stringify(stock[0])); if (purchaseLines.length !== 1 || purchaseLines[0].source !== 'manual' || purchaseLines[0].units !== 150 || purchaseLines[0].rate_paise !== 2200) throw new Error('purchase line ' + JSON.stringify(purchaseLines)); step('stock-in Dolo 650: 10 strips = 150 tablets (purchase history row saved)');
  await page.fill('#skuSearch', 'zifi'); await page.click('.result[data-id=sku-zifi]');
  await page.fill('#sBatch', 'ZF77'); await page.fill('#sExp', '12/27'); await page.fill('#sPacks', '5');
  await page.click('#stockForm button[type=submit]'); await page.waitForSelector('.notice.good'); step('stock-in Zifi 200 (Schedule H1)');
  // a new medicine that is not in the catalog
  await page.fill('#skuSearch', 'Calpol T'); await page.waitForSelector('#addNewMed'); await page.click('#addNewMed');
  await page.waitForSelector('#medForm'); await page.fill('#mPack', '15'); await page.fill('#mMrp', '25.50'); await page.click('#medForm button[type=submit]');
  await page.waitForSelector('#stockForm'); if (!(await page.textContent('h3')).includes('Calpol T')) throw new Error('new med not carried to stock-in'); step('new medicine added to catalog -> straight to stock entry');
  await page.click('[data-back=business]'); await page.waitForSelector('.tiles');

  await page.click('[data-go=sales]'); await page.waitForSelector('#hsBills'); await page.click('[data-go=bill]'); await page.waitForSelector('#skuSearch');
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

  await page.click('[data-back=business]'); await page.click('[data-nav=sales]'); await page.click('[data-go=history]'); await page.waitForSelector('#histList .result');
  await page.click('#histList .result:last-child'); await page.waitForSelector('pre.receipt');
  if (!(await page.textContent('pre.receipt')).includes('DUPLICATE')) throw new Error('reprint not marked duplicate'); step('reprint from history is marked DUPLICATE COPY');
  await page.click('[data-back=history]'); await page.click('[data-back=business]'); await page.click('[data-nav=stockhub]'); await page.waitForFunction(() => /\d/.test(document.querySelector('#skValue').textContent)); await page.click('[data-go=stock]'); await page.waitForSelector('#stockList .card');
  await shot('8-stock'); step('stock list shows ' + (await page.$$('#stockList .card')).length + ' batches');
  // count a batch on the shelf: Dolo 144 -> 9 strips + 3 loose = 138 (6 sold outside the app)
  const dolo = stock.find((x) => x.sku_id === 'sku-dolo');
  const before = dolo.stock_units; const target = before - 6;
  await page.click(`[data-count="${dolo.id}"]`); await page.fill('[data-countform] [data-cp]', String(Math.trunc(target / 15))); await page.fill('[data-countform] [data-cl]', String(target % 15));
  await page.selectOption('[data-countform] [data-cr]', 'sale'); await page.click('[data-countform] [data-cs]'); await page.waitForSelector('.notice.good');
  if (dolo.stock_units !== target || adjustments[0].diff !== -6 || adjustments[0].reason !== 'sale') throw new Error('count wrong ' + JSON.stringify(adjustments)); step(`stock count: Dolo ${before} -> ${target}, 6 tablets "sold outside", ledger diff -6`);
  await page.click('[data-back=business]'); await page.waitForSelector('.tiles');

  // alerts: near-expiry batch + a special product below its minimum
  stock.push({ id: uuid(), business_id: dolo.business_id, sku_id: 'sku-zifi', batch_no: 'OLD9', expiry: new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10), mrp_paise: 10950, cost_paise: 8000, stock_units: 20, received: 20 });
  await page.click('[data-go=alerts]'); await page.waitForSelector('#alertList .card');
  if (!(await page.textContent('#alertList')).includes('OLD9')) throw new Error('near expiry missing'); step('expiry alert: Zifi batch OLD9 expiring in ~20 days');
  await page.click('[data-atab=special]'); await page.click('#addSpecialBtn'); await page.fill('#addSpecialBox input', 'Dolo'); await page.click('#addSpecialBox .result');
  await page.fill('#spMin', '20'); await page.fill('#spNote', 'Fever season'); await page.click('#spSave');
  await page.waitForFunction(() => document.querySelector('#alertList') && document.querySelector('#alertList').textContent.includes('Fever season'));
  if (watch[0].min_units !== 300) throw new Error('min units ' + watch[0].min_units);
  if (!(await page.textContent('#alertList')).match(/Below minimum|కనీసం కంటే/)) throw new Error('low not flagged'); await shot('11-alerts-special'); step(`special product Dolo min 20 strips (300 tabs) -> flagged low at ${target}`);
  await page.click('[data-unwatch]'); await page.waitForFunction(() => !document.querySelector('[data-unwatch]')); if (watch.length) throw new Error('not removed'); step('special product removed');
  await page.click('[data-back=business]');

  // stock & sales summary
  await page.click('[data-go=accounts]'); await page.click('[data-go=summary]'); await page.waitForSelector('#sumSales');
  if (!(await page.textContent('#sumBody')).includes('Opening stock + Purchases')) throw new Error('formula missing');
  const soldU = 150 - target; const soldLabel = soldU % 15 ? `Sold ${Math.trunc(soldU / 15)} + ${soldU % 15} Loose` : `Sold ${soldU / 15}`;
  const doloCard = await page.textContent('#sumBody'); if (!doloCard.includes(soldLabel)) throw new Error('dolo sold wrong: ' + soldLabel + ' | ' + doloCard.replace(/\s+/g, ' ').slice(300, 1400));
  await shot('12-summary'); step(`summary: formula shown, Dolo 150 bought − ${target} closing = ${soldU} sold; sales ` + (await page.textContent('#sumSales')));
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#csvBtn')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8'); if (!csv.includes(`Dolo 650,15,0,150,${target},${soldU}`)) throw new Error('csv ' + csv.slice(0, 300)); step('CSV download has the per-medicine rows');
  await page.click('[data-back=business]');

  // staff attendance + salary
  await page.click('[data-nav=more]'); await page.click('[data-go=staff]'); await page.waitForSelector('#nsOpen'); await page.click('#nsOpen');
  await page.fill('#nsName', 'Ramesh'); await page.fill('#nsSalary', '12000'); await page.click('#nsSave'); await page.waitForSelector('[data-staff]');
  await page.click('#nsOpen'); await page.fill('#nsName', 'Sita'); await page.fill('#nsSalary', '9000'); await page.click('#nsSave'); await page.waitForFunction(() => document.querySelectorAll('[data-staff]').length === 2);
  await page.fill('#stWd', '26');
  await page.click('details summary'); await page.fill('#pasteBox', 'Name, Present, Leave, Bonus, Advance\nramesh, 24, 1, 500, 2000\nSita, 25.5\nGopal, 20');
  await page.click('#pasteBtn'); if (!(await page.textContent('#pasteErr')).includes('Gopal')) throw new Error('unknown name not reported');
  const total = await page.textContent('#totalNet');
  // Ramesh: 12000/26 = 461.54/day, 25 days -> 11538.46 +500 -2000 = 10038.46 ; Sita: 9000*25.5/26 = 8826.92
  if (total !== '₹18,865.38') throw new Error('total ' + total); step('pasted register -> Ramesh ₹10,038.46 + Sita ₹8,826.92 = ' + total + ' (Gopal flagged)');
  await page.click('#stSave'); await page.waitForSelector('[data-slip]');
  if (salaryMonths.length !== 2 || salaryMonths[0].source !== 'other_system') throw new Error('salary rows ' + JSON.stringify(salaryMonths));
  await page.fill(`[data-staff="${salaryMonths[1].staff_id}"] [data-f=present]`, '26'); await page.evaluate(() => document.querySelectorAll('.notice.good').forEach((e) => e.remove())); await page.click('#stSave'); await page.waitForSelector('.notice.good');
  if (salaryMonths.length !== 2 || salaryMonths[1].net_paise !== 900000) throw new Error('update failed ' + JSON.stringify(salaryMonths[1])); step('saved, then corrected Sita to 26 days -> updated in place, no duplicate');
  await page.click(`[data-slip="${salaryMonths[0].staff_id}"]`); await page.waitForSelector('[data-staff] pre.receipt');
  if (!(await page.textContent('[data-staff] pre.receipt')).includes('10,038.46')) throw new Error('payslip'); await shot('13-salary'); step('payslip shows net ₹10,038.46');
  await page.click('[data-pay]'); await page.waitForFunction(() => document.querySelectorAll('[data-pay]').length === 1); if (!salaryMonths.some((r) => r.paid_on)) throw new Error('not paid'); step('marked paid');
  await page.click('[data-back=business]'); await page.waitForSelector('.tiles');

  // ---- books: distributors, shortage book, dues, expenses, cash book, patients, schedule register ----
  const biz = businesses[0].id;
  const money$ = (paise) => '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  await page.evaluate(() => { window.__wa = []; window.open = (u) => { window.__wa.push(u); return null; }; });
  await page.click('[data-go=alerts]'); await page.click('[data-atab=excess]'); await page.waitForFunction(() => document.querySelectorAll('#alertList .card').length >= 1);
  step('alerts → excess tab: ' + (await page.$$('#alertList .card')).length + ' medicines with > 90 days of stock');
  await page.click('[data-nav=accounts]'); await page.waitForFunction(() => /₹/.test(document.querySelector('#acCust').textContent)); await shot('16-accounts');
  await page.click('[data-go=ddues]'); await page.click('#ddOpen'); await page.fill('#ddName', 'Sri Ram Pharma'); await page.fill('#ddPhone', '99887 76655'); await page.click('#ddSave');
  await page.waitForSelector('[data-dbill]'); await page.click('[data-dbill]'); await page.fill('.payform [data-amt]', '15000'); await page.fill('.payform [data-note]', 'INV-9'); await page.click('.payform [data-s]');
  await page.waitForSelector('.notice.good'); await page.click('[data-dpay]'); await page.fill('.payform [data-amt]', '5000'); await page.selectOption('.payform select', 'upi'); await page.click('.payform [data-s]');
  await page.waitForFunction(() => document.querySelector('#ddList').textContent.includes('10,000.00'));
  if (distributors[0].phone !== '9988776655' || money.length !== 2 || money[0].note !== 'INV-9') throw new Error('distributor ' + JSON.stringify([distributors, money]));
  step('distributor added; bill ₹15,000 − paid ₹5,000 (UPI) = owe ₹10,000');
  await page.click('[data-nav=business]'); await page.click('[data-go=shortage]'); await page.click('#shAddBtn'); await page.fill('#shAdd #skuSearch', 'zifi'); await page.click('#shAdd .result[data-id=sku-zifi]');
  await page.fill('#shQty', '3'); await page.fill('#shCust', 'Ravi'); await page.fill('#shPhone', '9000000001'); await page.click('#shAddSave');
  await page.waitForSelector('#shList .li', { timeout: 4000 }).catch(async () => { throw new Error('shortage add: ' + await page.evaluate(() => document.querySelector('#app').innerText.slice(0, 600))); }); await page.click('#shAddBtn'); await page.fill('#shAdd #skuSearch', 'Thyronorm'); await page.waitForSelector('#addNewMed'); await page.click('#addNewMed'); await page.fill('#shQty', '2'); await page.click('#shAddSave');
  await page.waitForFunction(() => document.querySelectorAll('#shList .li').length === 2); await shot('17-shortage');
  if (shortage[0].source !== 'customer' || shortage[0].qty !== 3 || shortage[1].sku_id !== null) throw new Error('shortage ' + JSON.stringify(shortage));
  await page.selectOption('#shDist', distributors[0].id); await page.click('#shSend'); await page.waitForSelector('[data-got]');
  const wa = await page.evaluate(() => window.__wa[0]); if (!wa.includes('919988776655') || !decodeURIComponent(wa).includes('Zifi 200 × 3')) throw new Error('wa ' + wa);
  if (!shortage.every((x) => x.status === 'ordered' && x.distributor_id === distributors[0].id)) throw new Error('not ordered');
  await page.click('[data-got]'); await page.click('[data-gotok]'); await page.waitForFunction(() => /\((1)\)/.test(document.querySelector('[data-stab=ordered]')?.textContent || '') && !document.querySelector('[data-gotok]')); if (!shortage.some((x) => x.status === 'received')) throw new Error('not received');
  step('shortage book: Zifi ×3 for customer Ravi + new "Thyronorm" ×2 → WhatsApp order to Sri Ram Pharma → ordered → received');
  customers.push({ id: 'cust-1', business_id: biz, name: 'Ramesh K', phone: '9876500001', _credit: 50000 });
  await page.click('[data-nav=accounts]'); await page.click('[data-go=cdues]'); await page.click('[data-collect]'); await page.fill('.payform [data-amt]', '200'); await page.click('.payform [data-s]');
  await page.waitForFunction(() => document.querySelector('#cdList').textContent.includes('300.00'));
  if (!(await page.getAttribute('#cdList a', 'href')).includes('919876500001')) throw new Error('reminder link'); step('customer dues: Ramesh ₹500 − paid ₹200 = ₹300, WhatsApp reminder link');
  await page.click('[data-back=accounts]'); await page.click('[data-go=expenses]'); await page.selectOption('#exCat', 'power'); await page.fill('#exAmt', '1200'); await page.click('#exSave');
  await page.waitForFunction(() => document.querySelector('#exList').textContent.includes('1,200.00'));
  await page.fill('#exAmt', '-5'); await page.click('#exSave'); if (!(await page.textContent('#exErr'))) throw new Error('negative expense accepted'); step('expense: electricity ₹1,200 cash; negative amount refused');
  await page.click('[data-back=accounts]'); await page.click('[data-go=cashbook]'); await page.fill('#cbOpen', '1000'); await page.click('#cbOpenSave'); await page.waitForSelector('.notice.good');
  const cashSales = bills.reduce((a, b) => a + b.bill.payment.cashPaise, 0); const drawer = 100000 + cashSales + 20000 - 120000;
  if ((await page.textContent('#cbDrawer')) !== money$(drawer)) throw new Error('drawer ' + (await page.textContent('#cbDrawer')) + ' vs ' + money$(drawer));
  await page.fill('#cbCount', String(drawer / 100 - 50)); await page.click('#cbClose'); await page.waitForFunction(() => /₹-50\.00|-₹50\.00/.test(document.querySelector('#cbBody').textContent));
  await shot('18-cashbook'); step(`cash book: opening ₹1,000 + cash sales ${money$(cashSales)} + dues ₹200 − power ₹1,200 = drawer ${money$(drawer)}; counted ₹50 short shown`);
  await page.click('[data-nav=patients]'); await page.click('#ptNew'); await page.fill('#pName', 'Lakshmi'); await page.fill('#pPhone', '9876500002'); await page.fill('#pAge', '62');
  await page.fill('#pCond', 'BP, Sugar'); await page.fill('#pMeds', 'Telma 40, Glycomet 500'); const refill = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10); await page.fill('#pRefill', refill);
  await page.click('#pSave'); await page.waitForSelector('[data-pt]');
  const lk = customers.find((c) => c.name === 'Lakshmi'); if (lk.age !== 62 || lk.refill_on !== refill || lk.conditions !== 'BP, Sugar') throw new Error('patient ' + JSON.stringify(lk));
  await page.fill('#ptSearch', 'laks'); await page.waitForFunction(() => document.querySelectorAll('[data-pt]').length === 1); await shot('19-patients');
  await page.click('[data-pt]'); await page.waitForSelector('#pAge'); await page.fill('#pAge', '63'); await page.click('#pSave'); await page.waitForSelector('#ptSearch'); if (lk.age !== 63) throw new Error('patient edit');
  step('patient Lakshmi 62, BP/Sugar, regular Telma + Glycomet, refill in 3 days; edited age → 63');
  const now = Date.now();
  schedRows.push({ business_id: biz, invoice_number: 'SSM/1', schedule: 'H1', drug_name: 'Zifi 200', batch_no: 'ZF77', quantity: 10, patient_name: 'Ramesh K', patient_address: null, prescriber_name: 'Dr. Lakshmi', prescriber_address: 'City Clinic', created_at: new Date(now - 3 * 86400000).toISOString() },
    { business_id: biz, invoice_number: 'SSM/5', schedule: 'H1', drug_name: 'Zifi 200', batch_no: 'ZF77', quantity: 10, patient_name: 'Ramesh K', patient_address: null, prescriber_name: 'Dr. Lakshmi', prescriber_address: 'City Clinic', created_at: new Date(now).toISOString() });
  if (new Date(now - 3 * 86400000).getMonth() !== new Date(now).getMonth()) schedRows[0].created_at = new Date(now - 3600000).toISOString();
  await page.click('[data-nav=business]'); await page.click('[data-go=schedule]'); await page.waitForFunction(() => document.querySelectorAll('#scList .li').length === 2);
  if ((await page.textContent('#regAlertCount')) !== '(2)') throw new Error('repeat alert');
  const [rdl] = await Promise.all([page.waitForEvent('download'), page.click('#scCsv')]); if (!fs.readFileSync(await rdl.path(), 'utf8').includes('Zifi 200')) throw new Error('register csv');
  await page.click('[data-tab=alerts]'); await page.waitForSelector('#scList .notice.warn'); step('schedule register: 2 rows, "again within 7 days" alert, Excel download');
  await page.click('[data-back=business]'); await page.waitForSelector('.tiles');

  // ---- prescription photo -> Gemini reading -> bill; purchase bill PDF ----
  dialogAll = true;
  const rxPng = await page.evaluate(async () => { const c = document.createElement('canvas'); c.width = 1200; c.height = 1600; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 1200, 1600); g.fillStyle = '#000'; g.font = '60px sans-serif'; g.fillText('Rx Dolo 650 1-0-1 x 5d', 80, 200); return c.toDataURL('image/png').split(',')[1]; });
  await page.click('[data-go=photos]'); await page.waitForSelector('#phList');
  await page.setInputFiles('#phFile', { name: 'rx.png', mimeType: 'image/png', buffer: Buffer.from(rxPng, 'base64') });
  await page.waitForSelector('#phSave'); await page.fill('#phPatient', 'Lakshmi · 9876500002'); await page.click('#phSave');
  await page.waitForSelector('#rxRead');
  const ph = shopPhotos[0]; if (ph.customer_id !== lk.id || ph.mime !== 'image/jpeg' || !ph.path.startsWith(biz + '/prescription/') || !objects[ph.path] || objects[ph.path].length > 4194304) throw new Error('photo ' + JSON.stringify(ph));
  step(`prescription photo saved (${Math.round(objects[ph.path].length / 1024)} KB JPEG) to private storage, linked to Lakshmi`);
  await page.click('#rxRead'); await page.waitForFunction(() => document.querySelectorAll('#rxBox .li').length === 3); await shot('24-rx-read');
  if (!ph.ai_read_at) throw new Error('not read'); step('read medicines: Dolo 650 ✓, Zifi 200 ?, Becosul ✎');
  await page.click('#rxBill'); await page.waitForSelector('.rxchip'); if ((await page.$$('.rxchip')).length !== 3) throw new Error('chips');
  await page.click('.rxchip[data-sku=sku-dolo]'); await page.waitForSelector('#pkAdd'); await page.click('#pkAdd'); await page.waitForSelector('.line');
  if (!(await page.textContent('.line')).includes('Dolo 650')) throw new Error('dolo not on bill');
  await page.click('.rxchip[data-text]'); if ((await page.inputValue('#skuSearch')) !== 'Becosul') throw new Error('manual chip'); await shot('25-rx-bill');
  step('"put on bill": Dolo 650 added from the chip; unread name goes to the search box');
  await page.evaluate(() => { state.bill = null; }); await page.click('[data-back=business]');
  await page.click('[data-nav=patients]'); await page.fill('#ptSearch', 'laks'); await page.click('[data-pt]'); await page.waitForSelector('#ptPhotos .thumb'); step('photo shows on the patient page');
  await page.click('[data-nav=business]'); await page.click('[data-go=purchase]'); await page.click('[data-go=pbills]'); await page.waitForSelector('#phList');
  await page.setInputFiles('#phFile', { name: 'bill.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n' + 'x'.repeat(3000)) }); await page.click('#phSave');
  await page.waitForFunction(() => /PDF/.test(document.querySelector('#app').textContent) && !document.querySelector('#phSave'));
  const pdf = shopPhotos.find((x) => x.kind === 'purchase_bill'); if (!pdf || pdf.mime !== 'application/pdf' || await page.$('#rxRead')) throw new Error('pdf ' + JSON.stringify(pdf));
  await page.click('#phDel'); await page.waitForSelector('#phList'); if (shopPhotos.some((x) => x.kind === 'purchase_bill') || objects[pdf.path]) throw new Error('not deleted');
  step('purchase bill PDF saved (no AI reading), owner deleted it from storage and list');
  await page.click('[data-nav=business]'); await page.waitForSelector('.tiles');

  // ---- phone OTP user: pharmacy with no GSTIN / licence yet ----
  await page.click('#logoutBtn'); await page.waitForSelector('#otpForm');
  await page.fill('#otpPhone', '+91 91234 56780'); await shot('9-pin');
  await page.fill('#otpCode', '111111'); await page.click('#otpForm button[type=submit]');
  await page.waitForFunction(() => document.querySelector('#otpErr').textContent.includes('PIN')); step('wrong PIN rejected');
  await page.fill('#otpCode', '123456'); await page.click('#otpForm button[type=submit]');
  await page.waitForSelector('#stShop'); await shot('29-start-te'); await page.click('#stShop');
  await page.waitForSelector('#regForm'); step('OTP login -> shop / customer choice -> registration');
  await page.fill('#tradeName', 'Lakshmi Medical Hall'); await page.fill('#phone', '9123456780'); await page.fill('#address', 'Bus stand road, Siddipet, Telangana');
  await page.fill('#idsNote', 'Drug licence renewal pending, will add next week');
  await page.check('input[name=appMode][value=stock]');
  await page.setInputFiles('#cert_dl20', { name: 'dl.png', mimeType: 'image/png', buffer: Buffer.from(rxPng, 'base64') });
  await page.click('#regForm button[type=submit]');
  await page.waitForSelector('.tiles'); if (!(await page.textContent('.shopline .badge')).includes('100')) throw new Error('trial days not shown');
  { const c = shopPhotos.find((x) => x.kind === 'certificate'); if (!c || c.doc_type !== 'dl20' || !c.path.includes('/certificate/') || !c.ai_check || c.ai_check.ok) throw new Error('cert at registration ' + JSON.stringify(c)); }
  step('drug licence certificate uploaded at registration; AI: number not typed yet → stays on trial');
  if (await page.$('[data-go=sales]') || await page.$('[data-nav=sales]') || !(await page.$('[data-go=alerts]'))) throw new Error('stock-only menu wrong'); step('"stock + alerts only" shop: no billing button, purchase/stock/alerts/summary shown');
  await shot('10-trial-no-licence'); step('pharmacy registered without GSTIN/licence: trial + "add later" reminder with note');
  await page.click('[data-nav=more]'); if (!(await page.textContent('[data-go=ids]')).includes('!')) throw new Error('missing licence not flagged');
  await page.click('[data-go=settings]'); await page.click('#idsBtn'); await page.waitForSelector('#idsForm');
  await page.fill('#drugLicence1', 'ABC'); await page.click('#idsForm button[type=submit]');
  if (!(await page.textContent('[data-err=drugLicence1]'))) throw new Error('bad licence not caught');
  await page.fill('#gstin', '36ABCDE1234F1Z1'); await page.fill('#drugLicence1', 'TS/SDP/2025-777'); await page.fill('#idsNote', ''); await page.click('#idsForm button[type=submit]');
  await page.waitForSelector('.notice.good'); await page.click('[data-nav=more]'); if ((await page.textContent('[data-go=ids]')).includes('!')) throw new Error('reminder still shown');
  const lak = businesses.find((b) => b.trade_name === 'Lakshmi Medical Hall'); if (lak.drug_licence_1 !== 'TS/SDP/2025-777' || lak.ids_note !== null) throw new Error('ids not saved');
  step('licence added later from the shop screen');
  await page.click('[data-go=settings]'); await page.check('input[name=mode][value=full]'); await page.click('#modeSave'); await page.waitForSelector('[data-go=sales]');
  if (lak.app_mode !== 'full') throw new Error('mode not saved'); step('owner switched the shop to full billing from Settings');
  // trial over -> billing closed
  lak.trial_ends_at = new Date(Date.now() - 86400000).toISOString(); await page.reload(); await page.waitForSelector('.notice.error');
  if (await page.$('[data-go=sales]')) throw new Error('billing open after trial'); step('trial ended -> billing closed, help desk message');
  lak.trial_ends_at = new Date(Date.now() + 86400000 * 100).toISOString();
  await page.reload(); await page.waitForSelector('.tiles'); await page.click('[data-nav=more]'); await page.click('[data-go=ids]'); await page.waitForSelector('#certList .li');
  if (!(await page.textContent('#certList')).includes('✗')) throw new Error('failed check not shown'); await shot('26-certs');
  await page.click('[data-recheck]'); await page.waitForSelector('.notice.good');
  if (lak.status !== 'approved' || !(await page.textContent('.notice.good')).match(/AI/)) throw new Error('not approved by AI ' + lak.status);
  step('licence number added → "check again" → AI matched certificate → shop approved automatically');
  await page.click('#logoutBtn'); await page.waitForSelector('#otpForm'); await page.click('[data-tab=signin]');
  await page.fill('#email', 'owner@test.local'); await page.fill('#password', 'pilot-pass-123'); await page.click('#authForm button[type=submit]'); await page.waitForSelector('.badge');

  // XSS check: a malicious shop name must render as text
  businesses[0].trade_name = '<img src=x onerror=alert(1)>'; await page.reload(); await page.waitForSelector('.badge');
  if (await page.$('h3 img')) throw new Error('XSS!'); step('shop name with HTML is escaped');
  businesses[0].trade_name = 'Sri Sai Medicals'; await page.reload(); await page.waitForSelector('.tiles');
  if ((await page.textContent('#langBtn')).includes('తెలుగు')) await page.click('#langBtn');
  await page.waitForSelector('.tiles'); await shot('14-home-te');
  await page.click('[data-nav=accounts]'); await page.waitForFunction(() => /₹/.test(document.querySelector('#acDist').textContent)); await shot('20-accounts-te');
  await page.click('[data-go=cashbook]'); await page.waitForSelector('#cbDrawer'); await shot('21-cashbook-te');
  await page.click('[data-nav=business]'); await page.click('[data-go=shortage]'); await page.click('[data-stab=received]'); await page.waitForSelector('#shList .li'); await shot('22-shortage-te');
  await page.click('[data-nav=more]'); await shot('23-more-te'); await page.click('[data-nav=business]');
  await page.click('[data-go=sales]'); await page.click('[data-go=bill]'); await page.waitForSelector('#searchBox'); await shot('15-bill-te'); await page.click('[data-back=business]'); await page.waitForSelector('.tiles');
  const wide = await page.evaluate(() => document.documentElement.scrollWidth); if (wide > 390) throw new Error('horizontal scroll ' + wide); step('no horizontal scroll at 390px');

  // WhatsApp → Share → Bharose: the service worker receives the file, the app asks what it is
  if (!(await page.evaluate(() => !!document.querySelector('link[rel=manifest]')))) throw new Error('no manifest');
  await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await page.waitForSelector('.tiles');
  if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) throw new Error('service worker not active');
  const nPhotos = shopPhotos.length;
  await page.evaluate((b64) => {
    const f = document.createElement('form'); f.method = 'post'; f.enctype = 'multipart/form-data'; f.action = 'share-target';
    const i = document.createElement('input'); i.type = 'file'; i.name = 'file'; const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'IMG-20261212-WA0007.png', { type: 'image/png' })); i.files = dt.files;
    f.appendChild(i); document.body.appendChild(f); f.submit();
  }, rxPng);
  await page.waitForSelector('#inDrop'); if (new URL(page.url()).search) throw new Error('shared param left in url'); await shot('27-shared-te');
  await page.click('[data-as=prescription]'); await page.waitForSelector('#phSave'); await page.click('#phSave'); await page.waitForSelector('#rxRead');
  { const r = shopPhotos[shopPhotos.length - 1]; if (shopPhotos.length !== nPhotos + 1 || r.kind !== 'prescription' || r.business_id !== businesses[0].id) throw new Error('shared file not saved ' + JSON.stringify(r)); }
  step('file shared from WhatsApp → "prescription" → saved to the shop');
  await page.click('[data-back]'); await page.waitForSelector('#phList');
  if (!(await page.$('#phCam[capture]')) || await page.$('#phFile[capture]') || await page.$('#phGal[capture]') || (await page.getAttribute('#phGal', 'accept')) !== 'image/*' || !(await page.getAttribute('#phFile', 'accept')).includes('pdf')) throw new Error('camera / files buttons wrong');
  await page.setInputFiles('#phFile', { name: 'rx-scan.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n' + 'x'.repeat(3000)) }); await page.click('#phSave'); await page.waitForSelector('#rxRead');
  step('prescription PDF picked from files → saved, "read medicines" offered');
  { const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#phDown')]); const f = await dl.path(); if (!dl.suggestedFilename().endsWith('.pdf') || fs.statSync(f).size < 3000) throw new Error('download wrong ' + dl.suggestedFilename() + ' ' + fs.statSync(f).size); }
  step('stored PDF downloaded to the computer');
  await page.click('[data-back]'); await page.waitForSelector('#phList'); await shot('28-photo-buttons-te');
  // desktop: drag a file onto the app → same chooser
  await page.evaluate((b64) => {
    const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'scan.png', { type: 'image/png' }));
    document.getElementById('app').dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
    document.getElementById('app').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, rxPng);
  await page.waitForSelector('#inDrop'); if (await page.$('.dropshade')) throw new Error('drop shade left');
  await page.click('[data-as=purchase_bill]'); await page.waitForSelector('#phSave'); await page.click('#phSave'); await page.waitForSelector('#phDown');
  if (shopPhotos[shopPhotos.length - 1].kind !== 'purchase_bill') throw new Error('dropped file not saved');
  step('desktop: file dragged onto the app → purchase bill saved');

  // AI reads the distributor bill → check → stock in
  { const stockBefore = stock.length; const moneyBefore = money.length;
    await page.click('#pbRead'); await page.waitForSelector('#pbSave'); await shot('34-pb-review-te');
    if ((await page.inputValue('#pbSup')) !== 'Sri Balaji Pharma Distributors' || (await page.inputValue('#pbNo')) !== 'SB/1234') throw new Error('pb header');
    if (await page.isChecked('[data-line="2"] [data-f=include]')) throw new Error('unmatched line included');
    if ((await page.getAttribute('#pbSum', 'class')) !== 'muted' || !(await page.textContent('#pbSum')).includes('778.40')) throw new Error('lines total ' + await page.textContent('#pbSum'));
    await page.fill('[data-line="2"] [data-f=rate]', '40');
    if (await page.isHidden('[data-line="2"] [data-off]') || (await page.getAttribute('#pbSum', 'class')) !== 'warn') throw new Error('amount mismatch not shown');
    await page.fill('[data-line="2"] [data-f=rate]', '30'); if (await page.isVisible('[data-line="2"] [data-off]')) throw new Error('mismatch stays');
    step('bill check: line qty × rate vs printed amount and lines total vs bill total flagged live');
    await page.fill('[data-line="1"] [data-f=expiry]', '01/20');
    await page.click('#pbSave'); await page.waitForFunction(() => /2/.test(document.querySelector('#pbSaveErr').textContent));
    if (stock.length !== stockBefore) throw new Error('stock saved despite error');
    await page.fill('[data-line="1"] [data-f=expiry]', '');
    await page.click('[data-newmed="2"]'); await page.waitForSelector('#medForm'); if ((await page.inputValue('#mName')) !== 'UNKNOWN XYZ 5') throw new Error('new med name ' + await page.inputValue('#mName'));
    await page.fill('#mPack', '10'); await page.fill('#mMrp', '50'); await page.click('#medForm button[type=submit]'); await page.waitForSelector('#pbSave');
    if (!(await page.isChecked('[data-line="2"] [data-f=include]')) || (await page.inputValue('[data-line="1"] [data-f=expiry]')) !== '') throw new Error('new med not attached / edits lost');
    await page.click('#pbSave'); await page.waitForSelector('#pbCheck');
    const dolo = stock.find((x) => x.batch_no === 'DL123'); const zifi = stock.find((x) => x.batch_no === 'ZF9');
    { const pl = purchaseLines.filter((x) => x.source === 'bill'); if (pl.length !== 3 || pl.some((x) => x.invoice_no !== 'SB/1234' || !x.bill_photo_id || x.distributor_name !== 'Sri Balaji Pharma Distributors' && !x.distributor_id) || pl.find((x) => x.batch_no === 'DL123').packs !== 10) throw new Error('bill purchase lines ' + JSON.stringify(pl)); }
    if (!dolo || dolo.stock_units !== 180 || dolo.expiry !== '2028-08-31' || dolo.mrp_paise !== 3091 || !dolo.cost_paise) throw new Error('dolo ' + JSON.stringify(dolo));
    if (!zifi || zifi.stock_units !== 50 || zifi.expiry !== null || stock.length !== stockBefore + 3 || stock.find((x) => x.batch_no === 'Q1').stock_units !== 30) throw new Error('zifi ' + JSON.stringify(zifi));
    const d = distributors.find((x) => x.name === 'Sri Balaji Pharma Distributors'); const bill = money.slice(moneyBefore).find((x) => x.kind === 'distributor_bill');
    if (!d || d.gstin !== '36AABCB1234C1Z5' || !bill || bill.amount_paise !== 77840 || bill.distributor_id !== d.id || bill.note !== 'SB/1234' || bill.entry_date !== '2026-12-10') throw new Error('book ' + JSON.stringify([d, bill]));
    step('AI read distributor bill → expired date caught, item without expiry allowed → unknown line added as new medicine, 3 lines stocked (free packs, last day of expiry month), distributor + ₹778.40 due in account book');
    await page.click('#pbCheck'); await page.waitForSelector('#pbSave'); if ((await page.$$('.pbline.done')).length !== 3) throw new Error('saved lines not marked');
    await page.click('#pbSave'); await page.waitForSelector('#pbCheck');
    if (stock.length !== stockBefore + 3 || money.slice(moneyBefore).filter((x) => x.kind === 'distributor_bill').length !== 1) throw new Error('bill stocked twice');
    step('same bill opened again: saved lines shown done, nothing added twice');
    await page.click('#pbRead'); await page.waitForSelector('#pbSave');
    if (!(await page.$('#pbDup')) || await page.isChecked('#pbBook') || (await page.$$('[data-f=include]:checked')).length) throw new Error('duplicate bill not flagged');
    await page.click('#pbSave'); await page.waitForSelector('#pbCheck');
    if (stock.length !== stockBefore + 3 || money.slice(moneyBefore).filter((x) => x.kind === 'distributor_bill').length !== 1) throw new Error('duplicate stocked');
    step('same invoice read again: "already stocked" shown, nothing ticked, nothing added');
    await page.click('[data-nav=business]'); await page.click('[data-go=accounts]'); await page.click('[data-go=ddues]'); await page.waitForSelector('#ddList .card');
    await page.click('[data-go=pbills]'); await page.waitForSelector('#phList');
    if (!(await page.textContent('h2')).includes('కొనుగోలు బిల్లు')) throw new Error('ai bill button went to ' + await page.textContent('h2'));
    await page.click('[data-back=ddues]'); await page.waitForSelector('#ddList');
    step('distributors page: "📖 AI తో బిల్లు ఎక్కించండి" opens purchase bill upload; back returns');
  }

  // ---- 1-tap import: PDFs shared from WhatsApp are saved and read without asking ----
  { const share = (files) => page.evaluate((list) => {
      const f = document.createElement('form'); f.method = 'post'; f.enctype = 'multipart/form-data'; f.action = 'share-target';
      const i = document.createElement('input'); i.type = 'file'; i.name = 'file'; i.multiple = true; const dt = new DataTransfer();
      for (const [name, ch, n] of list) dt.items.add(new File(['%PDF-1.4\n' + ch.repeat(n - 9)], name, { type: 'application/pdf' }));
      i.files = dt.files; f.appendChild(i); document.body.appendChild(f); f.submit();
    }, files);
    const n0 = shopPhotos.length;
    await share([['INV-A.pdf', 'a', 3000], ['INV-B.pdf', 'b', 3000], ['letter.pdf', 'c', 4444]]);
    await page.waitForSelector('#pbBatchDone'); await shot('35-pb-batch-te');
    if ((await page.$$('[data-pbopen]')).length !== 2 || shopPhotos.length !== n0 + 2 || shopPhotos.slice(n0).some((r) => r.kind !== 'purchase_bill' || !r.ai_items)) throw new Error('batch import ' + shopPhotos.length);
    if (!(await page.textContent('#pbBatch')).includes('Sri Balaji')) throw new Error('supplier not shown');
    step('3 PDFs shared at once → 2 bills saved and read by AI automatically, the non-bill left out');
    await page.click('[data-pbopen="0"]'); await page.waitForSelector('#pbSave'); await page.click('[data-back=pbbatch]'); await page.waitForSelector('#pbBatchDone');
    await page.click('#pbBatchDone'); await page.waitForSelector('#inDrop');
    if (!(await page.textContent('#app')).includes('letter.pdf')) throw new Error('non-bill PDF not offered in chooser');
    await page.click('#inDrop'); await page.waitForSelector('[data-nav=more]');
    step('bill opens for checking and back returns to the list; the non-bill PDF goes to the normal chooser');
    await share([['INV-A.pdf', 'a', 3000]]); await page.waitForSelector('#pbBatchDone');
    if (shopPhotos.length !== n0 + 2 || !(await page.textContent('#pbBatch')).includes('ఇప్పటికే')) throw new Error('same PDF imported twice');
    await page.click('#pbBatchDone'); await page.waitForSelector('[data-nav=more]');
    await share([['INV-C.pdf', 'd', 3000]]); await page.waitForSelector('#pbSave');
    if (shopPhotos.length !== n0 + 3) throw new Error('single bill not saved');
    await page.click('[data-back=photo]'); await page.waitForSelector('#pbCheck');
    step('same PDF again → "already received", no second upload or AI read; one new PDF → straight to the bill check');
    await page.click('[data-back]'); await page.waitForSelector('#phList'); await page.click('[data-back]');
  }

  // ---- Patient asked, not in stock → reminder when the stock arrives ----
  { const openDirect = async (name, sel) => { await page.goto('http://localhost:8765/app/index.html?open=' + name); await page.waitForSelector('[data-open], ' + sel); if (!(await page.$(sel))) await page.click('[data-open]'); await page.waitForSelector(sel); };
    await openDirect('billing', '#cTier');
    await page.fill('#skuSearch', 'Azee'); await page.click('.result[data-id=sku-azee]'); await page.waitForSelector('#pkAsk');
    await page.click('#pkAsk summary'); await page.fill('#akPhone', '12345'); await page.click('#akSave'); await page.waitForFunction(() => document.querySelector('#akErr').textContent.length > 0);
    await page.fill('#akName', 'Sita Devi'); await page.fill('#akPhone', '90000 00077'); await page.click('#akSave'); await page.waitForSelector('#picker .notice.good');
    const ask = shortage.find((x) => x.sku_id === 'sku-azee');
    if (!ask || ask.source !== 'customer' || ask.customer_phone !== '9000000077' || ask.status !== 'open') throw new Error('ask not saved ' + JSON.stringify(ask));
    step('bill screen: Azee 500 not in stock → "🔔 Patient asked" → Sita Devi saved to the shortage book (bad number refused)');
    await openDirect('stockin', '#skuSearch');
    await page.fill('#skuSearch', 'Azee'); await page.click('.result[data-id=sku-azee]');
    await page.fill('#sBatch', 'AZ1'); await page.fill('#sExp', '10/28'); await page.fill('#sPacks', '4'); await page.fill('#sFree', '0');
    await page.fill('#sRate', '50'); await page.fill('#sDist', 'sri ram pharma');
    await page.click('#stockForm button[type=submit]'); await page.waitForSelector('.notice.good');
    if (!(await page.textContent('.notice.good')).includes('Sita Devi') || ask.status !== 'received') throw new Error('arrival not flagged ' + await page.textContent('.notice.good') + ' ' + ask.status);
    step('stock in Azee 500 → shortage line received, "🔔 Sita Devi asked" shown');
    { const pl = purchaseLines.find((x) => x.sku_id === 'sku-azee'); if (!pl || pl.distributor_id !== distributors[0].id || pl.distributor_name !== null || pl.rate_paise !== 5000) throw new Error('azee purchase ' + JSON.stringify(pl)); }
    await openDirect('stockin', '#skuSearch'); await page.fill('#skuSearch', 'Azee'); await page.click('.result[data-id=sku-azee]');
    await page.waitForFunction(() => /Sri Ram Pharma/.test(document.querySelector('#lastBuy').textContent) && /50/.test(document.querySelector('#lastBuy').textContent));
    if ((await page.inputValue('#sDist')) !== 'Sri Ram Pharma') throw new Error('distributor not prefilled');
    step('purchase history: distributor typed in any case links to "Sri Ram Pharma"; next stock-in shows "🕘 Last bought: Sri Ram Pharma · ₹50" and pre-fills the distributor');
    await openDirect('shortage', '[data-stab]'); await page.click('[data-stab=open]'); await page.click('#shAddBtn'); await page.fill('#shAdd #skuSearch', 'Azee'); await page.click('#shAdd .result[data-id=sku-azee]'); await page.click('#shAddSave');
    await page.waitForFunction(() => [...document.querySelectorAll('[data-last]')].some((e) => /Sri Ram Pharma/.test(e.textContent)));
    step('shortage book line for Azee shows "🕘 Last bought: Sri Ram Pharma"');
    await openDirect('shortage', '[data-stab]'); await page.click('[data-stab=received]'); await page.waitForSelector('[data-tell]');
    await page.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; });
    if ((await page.$$('[data-tell]')).length !== 2) throw new Error('expected Ravi (Zifi) and Sita (Azee) waiting');
    await page.click(`[data-tell="${ask.id}"]`); await page.click('[data-sent]'); await page.waitForFunction((id) => !document.querySelector(`[data-tell="${id}"]`), ask.id);
    const url = (await page.evaluate(() => window.__opened[0])) || '';
    if (!url.startsWith('https://wa.me/919000000077') || !decodeURIComponent(url).includes('Azee 500') || !ask.notified_at) throw new Error('tell patient ' + url + ' ' + ask.notified_at);
    step('shortage book → 2 patients waiting → "💬 Tell patient" → WhatsApp to Sita Devi with the medicine name; asked "Did you send it?" → Sent → marked told');
    await page.click('[data-back]'); await page.waitForSelector('[data-nav=more]');
  }

  // ---- Direct links (WhatsApp / chatbot / Android App Links) ----
  await page.goto('http://localhost:8765/app/index.html?open=stock');
  await page.waitForSelector('#stockList, [data-open]'); if (!(await page.$('#stockList'))) await page.click('[data-open]');
  await page.waitForSelector('#stockList');
  if ((await page.evaluate(() => location.search)) !== '') throw new Error('open= left in address');
  await page.goto('http://localhost:8765/app/index.html?open=nonsense');
  await page.waitForSelector('[data-nav=more], [data-open]'); if (await page.$('[data-open]')) { await page.click('[data-open]'); await page.waitForSelector('[data-nav=more]'); }
  if (await page.$('#stockList')) throw new Error('unknown open= should go home');
  step('direct link ?open=stock lands on the stock list; unknown names go home');
  await page.click('#logoutBtn'); await page.waitForSelector('#otpForm');
  await page.goto('http://localhost:8765/app/index.html?open=stock'); await page.waitForSelector('#otpForm');
  await page.goto('http://localhost:8765/app/index.html?open=nonsense'); await page.waitForSelector('#otpForm');
  if (await page.evaluate(() => localStorage.getItem('bharoseOpen'))) throw new Error('unknown open= must clear the saved destination');
  await page.goto('http://localhost:8765/app/index.html?open=billing'); await page.waitForSelector('#otpForm');
  await page.reload(); await page.waitForSelector('#otpForm'); await page.click('[data-tab=signin]');
  await page.fill('#email', 'owner@test.local'); await page.fill('#password', 'pilot-pass-123'); await page.click('#authForm button[type=submit]');
  await page.waitForSelector('[data-open], #cTier'); if (!(await page.$('#cTier'))) await page.click('[data-open]');
  await page.waitForSelector('#cTier');
  if (await page.evaluate(() => localStorage.getItem('bharoseOpen'))) throw new Error('destination not cleared after use');
  step('signed out: ?open=billing survives reload + sign-in and lands on billing');
  await page.click('[data-back]'); await page.waitForSelector('[data-nav=more]');

  // ---- WhatsApp bot button with a one-time sign-in code (#bh=) ----
  { const code1 = 'c1' + 'A'.repeat(41); const code2 = 'c2' + 'B'.repeat(41);
    botCodes[code1] = { email: 'owner@test.local', open: 'stock' }; botCodes[code2] = { email: 'owner@test.local', open: null };
    await page.click('#logoutBtn'); await page.waitForSelector('#otpForm');
    await page.goto(`http://localhost:8765/app/index.html?open=stock#bh=${code1}`);
    await page.waitForSelector('[data-open], #stockList'); if (!(await page.$('#stockList'))) await page.click('[data-open]');
    await page.waitForSelector('#stockList');
    if (!botCodes[code1].used) throw new Error('code not used');
    if ((await page.evaluate(() => location.href)).includes('bh=')) throw new Error('code left in the address');
    await page.click('#logoutBtn'); await page.waitForSelector('#otpForm');
    await page.goto(`http://localhost:8765/app/index.html?open=stock#bh=${code1}`); await page.waitForSelector('#otpForm');
    if (!(await page.textContent('body')).includes('Button expired')) throw new Error('used code should say expired');
    await page.goto(`http://localhost:8765/app/index.html#bh=${'x'.repeat(10)}`); await page.waitForSelector('#otpForm');
    const code3 = 'c3' + 'C'.repeat(41); botCodes[code3] = { email: 'owner@test.local', open: 'stock' };
    await page.goto(`http://localhost:8765/app/index.html?open=billing#bh=${code3}`); await page.waitForSelector('#otpForm');
    if (!(await page.textContent('body')).includes('Button expired')) throw new Error('code made for stock must not work on billing');
    await page.goto(`http://localhost:8765/app/index.html?open=stock`); await page.waitForSelector('#otpForm');
    // Android app: the button opens on the page already showing, only the #code changes.
    await page.evaluate((c) => { location.hash = 'bh=' + c; }, code2);
    // The expired button's page (stock) was kept through sign-in, so it opens now.
    await page.waitForSelector('#stockList', { timeout: 8000 }).catch(async () => { throw new Error('hash sign-in: ' + await page.evaluate(() => location.href + ' | ' + document.querySelector('#app').innerText.slice(0, 200))); });
    await page.click('[data-back]'); await page.waitForSelector('[data-nav=more]');
    if (!botCodes[code2].used) throw new Error('hash code not used');
    step('WhatsApp button code: signs in with no password → stock list; code removed from the address; used code or another page → "Button expired" and the page is kept for sign-in; Android same-page open works');
  }

  // ---- Android app: photo search on the bill screen (native reader simulated) ----
  { const ap = await ctx.newPage(); ap.on('pageerror', (e) => errors.push('pageerror(app): ' + e.message)); await ap.route('https://xeedfxkxecegmkxuqpti.supabase.co/**', handle);
    await ap.addInitScript(() => {
      window.__reads = 0;
      const plugin = { addListener() {}, minimizeApp() {}, takeShared: async () => ({ files: [] }),
        read: async ({ base64 }) => { window.__reads++; window.__b64 = base64.slice(0, 30); return { text: '', width: 800, height: 600, lines: [
          { text: 'DOLO 650', x: 10, y: 40, w: 300, h: 60 }, { text: 'Zifi', x: 10, y: 300, w: 80, h: 20 }, { text: 'B.No. X1 Exp 05/27', x: 10, y: 400, w: 200, h: 12 }] }; } };
      window.Capacitor = { isNativePlatform: () => true, registerPlugin: () => plugin };
    });
    await ap.goto('http://localhost:8765/app/index.html?open=billing');
    await ap.waitForSelector('[data-open], #cTier'); if (!(await ap.$('#cTier'))) await ap.click('[data-open]');
    await ap.waitForSelector('#skuScan', { state: 'attached' });
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    await ap.setInputFiles('#skuScan', { name: 'strip.png', mimeType: 'image/png', buffer: png });
    await ap.waitForFunction(() => document.querySelector('#skuGuess').textContent.trim() && !/…/.test(document.querySelector('#skuGuess').textContent)).catch(() => {}); if (!(await ap.$('[data-guess]'))) throw new Error('no guesses: ' + await ap.textContent('#skuGuess') + ' ' + errors.join(' / '));
    const guesses = await ap.$$eval('[data-guess]', (b) => b.map((x) => x.dataset.guess));
    if (guesses.join('|') !== 'DOLO 650|Zifi') throw new Error('guesses ' + guesses.join('|'));
    if ((await ap.inputValue('#skuSearch')) !== 'DOLO 650') throw new Error('search not filled');
    await ap.waitForSelector('#skuResults [data-id="sku-dolo"]');
    await ap.screenshot({ path: `${OUT}/30-scan-app.png` });
    await ap.click('[data-guess="Zifi"]'); await ap.waitForSelector('#skuResults [data-id="sku-zifi"]');
    if (!(await ap.evaluate(() => window.__reads === 1 && /^data:image\//.test(window.__b64)))) throw new Error('native reader not called once with an image');
    await ap.click('#skuResults [data-id="sku-zifi"]');
    await ap.close(); }
  { const wp = await ctx.newPage(); await wp.route('https://xeedfxkxecegmkxuqpti.supabase.co/**', handle);
    await wp.goto('http://localhost:8765/app/index.html?open=billing'); await wp.waitForSelector('[data-open], #cTier'); if (!(await wp.$('#cTier'))) await wp.click('[data-open]');
    await wp.waitForSelector('#skuSearch'); if (await wp.$('#skuScan')) throw new Error('photo search shown in the web browser'); await wp.close(); }
  step('Android app: 📷 on the bill screen → phone reads the strip → "DOLO 650" searched, "Zifi" one tap away; plain browser shows no 📷');

  // ---- Customer circle ----
  await ctx.grantPermissions(['geolocation'], { origin: 'http://localhost:8765' }); await ctx.setGeolocation({ latitude: 17.385, longitude: 78.4867 });
  const shop = businesses[0];
  await page.click('[data-nav=more]'); await page.click('[data-go=scircle]'); await page.waitForSelector('#scLink');
  await page.click('#scHere'); await page.waitForSelector('iframe.map'); if (shop.lat !== 17.385) throw new Error('shop location not saved ' + shop.lat);
  const joinLink = await page.inputValue('#scLink'); if (!joinLink.includes('?join=' + shop.id)) throw new Error('join link ' + joinLink);
  step('owner set shop location on the map; join link ready');
  await page.click('#scAddOpen'); await page.fill('#scAddName', 'Sita Devi'); await page.fill('#scAddPhone', '12345'); await page.click('#scAddForm button[type=submit]');
  await page.waitForFunction(() => document.querySelector('#scCtErr').textContent.length > 0);
  await page.fill('#scAddPhone', '+91 90123 45678'); await page.click('#scAddForm button[type=submit]'); await page.waitForSelector('[data-invite="9012345678"]');
  if (!(await page.getAttribute('[data-invite="9012345678"]', 'href')).includes('wa.me/919012345678')) throw new Error('invite link');
  await page.$eval('[data-invite]', (a) => { a.removeAttribute('target'); a.addEventListener('click', (e) => e.preventDefault()); });
  await page.click('[data-invite="9012345678"]'); await page.waitForFunction(() => !document.querySelector('[data-invite]'));
  if (!circleContacts.find((c) => c.phone === '9012345678').invited_at) throw new Error('invite not marked');
  step('circle list: bad number refused, Sita Devi added → "Not joined" → WhatsApp invite marked sent');
  await page.click('[data-go=svideos]'); await page.fill('#svTitle', 'Inhaler use'); await page.fill('#svYt', 'https://youtu.be/dQw4w9WgXcQ?si=x'); await page.click('#svForm button[type=submit]');
  await page.waitForSelector('.vbox iframe'); if (videosRows[0].youtube_id !== 'dQw4w9WgXcQ') throw new Error('yt id');
  await page.fill('#svTitle', 'Bad'); await page.fill('#svYt', 'hello'); await page.click('#svForm button[type=submit]'); await page.waitForFunction(() => document.querySelector('#svErr').textContent.length > 0);
  await page.click('[data-back=scircle]'); await page.click('[data-go=splaces]'); await page.click('details summary');
  await page.fill('#plName', 'Area Hospital Siddipet'); await page.fill('#plPhone', '08457 220000'); await page.check('#pl24'); await page.click('#plLoc'); await page.waitForFunction(() => document.querySelector('#plLoc').textContent.includes('✓'));
  await page.click('#plForm button[type=submit]'); await page.waitForFunction(() => document.querySelector('#spList').textContent.includes('Area Hospital'));
  if (!placesRows[0].approved || placesRows[0].lat == null) throw new Error('place ' + JSON.stringify(placesRows[0]));
  step('shop added a YouTube video (bad link refused) and a 24h hospital with location');

  // number on the shop's list logs in → already in the circle, can say no
  { const sctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    const sp = await sctx.newPage(); sp.on('pageerror', (e) => errors.push('sita pageerror: ' + e.message));
    await sp.route('https://xeedfxkxecegmkxuqpti.supabase.co/**', handle); await sp.goto('http://localhost:8765/app/index.html');
    await sp.fill('#otpPhone', '9012345678'); await sp.fill('#otpCode', '123456'); await sp.click('#otpForm button[type=submit]');
    await sp.waitForSelector('#chWelcome'); if (!(await sp.textContent('.shopline')).includes(shop.trade_name)) throw new Error('auto circle shop');
    if (!circleMembers.some((m) => m.phone === '9012345678' && m.name === 'Sita Devi')) throw new Error('auto member');
    await sp.click('#chNo'); await sp.waitForSelector('#stShop');
    if (circleMembers.some((m) => m.phone === '9012345678') || circleContacts.find((c) => c.phone === '9012345678').status !== 'declined') throw new Error('no thanks');
    await sctx.close(); }
  await page.click('[data-back=scircle]'); await page.click('[data-cttab=declined]'); await page.waitForFunction(() => document.querySelector('#scMembers').textContent.includes('Sita Devi'));
  step('Sita logs in with her number → already in the shop circle (no form) → "No thanks" → shop sees her under "Said no"');

  // customer joins with the link in a fresh browser
  const cctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, permissions: ['geolocation'], geolocation: { latitude: 17.39, longitude: 78.49 } });
  const cp = await cctx.newPage(); cp.on('pageerror', (e) => errors.push('customer pageerror: ' + e.message));
  await cp.route('https://xeedfxkxecegmkxuqpti.supabase.co/**', handle);
  await cp.goto(joinLink); await cp.waitForSelector('#otpPhone');
  await cp.fill('#otpPhone', '9988776655'); await cp.fill('#otpCode', '123456'); await cp.click('#otpForm button[type=submit]');
  await cp.waitForSelector('#jnForm'); await cp.fill('#jnName', 'Ravi Kumar'); await cp.check('input[name=jnType][value=professional]'); await cp.fill('#jnProf', 'Nurse');
  await cp.click('#jnForm button[type=submit]'); await cp.waitForSelector('[data-cgo=csend]'); await cp.screenshot({ path: path.join(OUT, '30-customer-home-te.png') });
  { const c = circleMembers.find((x) => x.name === 'Ravi Kumar'); if (!c || c.phone !== '9988776655' || c.account_type !== 'professional' || c.profession !== 'Nurse') throw new Error('member ' + JSON.stringify(c)); }
  if (new URL(cp.url()).search) throw new Error('join param left');
  step('customer opened the shop link → OTP → joined as professional (nurse)');
  // stock search + request
  await cp.click('[data-cgo=csearch]'); await cp.fill('#cqInput', 'dolo'); await cp.waitForSelector('#cqList .li');
  if (!(await cp.textContent('#cqList')).match(/Dolo 650/)) throw new Error('search');
  await cp.fill('#cqInput', 'zifi'); await cp.waitForFunction(() => /Zifi/.test(document.querySelector('#cqList').textContent));
  const zifiAvail = await cp.$('#cqList [data-req]'); if (zifiAvail) { await zifiAvail.click(); await cp.waitForFunction(() => document.querySelector('#cqList [data-req]').textContent.includes('✓')); }
  else { await cp.click('#cqReqText'); await cp.waitForFunction(() => document.querySelector('#cqReqText').textContent.includes('✓')); }
  if (!shortage.some((x) => x.source === 'customer' && x.customer_name === 'Ravi Kumar')) throw new Error('request not in shortage book');
  step('customer searched stock (in stock / not) and asked the shop to get a medicine → shortage book');
  // send prescription with delivery location
  await cp.click('[data-cback=chome]'); await cp.click('[data-cgo=csend]'); await cp.waitForSelector('#csForm');
  await cp.setInputFiles('#csFile', { name: 'rx.png', mimeType: 'image/png', buffer: Buffer.from(rxPng, 'base64') }); await cp.waitForSelector('#csPrev img');
  await cp.check('#csDel'); await cp.click('#csLoc'); await cp.waitForFunction(() => document.querySelector('#csLoc').textContent.includes('✓')); await cp.fill('#csAddr', 'H.No 2-31, Ganesh Nagar');
  await cp.fill('#csNote', '5 days'); await cp.click('#csForm button[type=submit]'); await cp.waitForSelector('#coList .li');
  { const o = circleOrders[0]; if (!o || !o.delivery || o.lat !== 17.39 || !o.photo_path.startsWith(circleMembers.find((x) => x.name === 'Ravi Kumar').user_id + '/prescription/') || customerFiles.length !== 1) throw new Error('order ' + JSON.stringify(o)); }
  await cp.screenshot({ path: path.join(OUT, '31-customer-orders-te.png') });
  step('customer sent prescription photo + home delivery location → order "new"; photo kept in my files');
  // emergency
  await cp.click('[data-cback=chome]'); await cp.click('[data-cgo=cer]'); await cp.waitForSelector('a[href="tel:108"]');
  await cp.waitForFunction(() => document.querySelector('#erList').textContent.includes('Area Hospital')); await cp.click('#erNear'); await cp.waitForFunction(() => / కి.మీ| km/.test(document.querySelector('#erList').textContent));
  await cp.click('details summary'); await cp.fill('#plName', 'Lions Blood Bank'); await cp.selectOption('#plKind', 'blood_bank'); await cp.click('#plForm button[type=submit]'); await cp.waitForSelector('.notice.good');
  if (placesRows.find((x) => x.name === 'Lions Blood Bank').approved) throw new Error('customer place auto-approved');
  await cp.screenshot({ path: path.join(OUT, '32-customer-er-te.png') });
  step('emergency: 108/112/102/100/101 call buttons, shop hospital with distance, customer suggestion waits for approval');
  // files
  await cp.click('[data-cback=chome]'); await cp.click('[data-cgo=cfiles]'); await cp.click('[data-folder=hospital]'); await cp.fill('#cfTitle', 'Discharge summary');
  await cp.setInputFiles('#cfFile', { name: 'discharge.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n' + 'x'.repeat(3000)) }); await cp.waitForFunction(() => document.querySelector('#cfList').textContent.includes('Discharge summary'));
  { const [dl] = await Promise.all([cp.waitForEvent('download'), cp.click('[data-dl]')]); if (!dl.suggestedFilename().startsWith('hospital-Discharge')) throw new Error('file download ' + dl.suggestedFilename()); }
  step('my files: hospital PDF saved and downloaded');
  await cp.click('[data-cback=chome]'); await cp.click('[data-cgo=cvideos]'); await cp.waitForSelector('.vbox iframe[src*="youtube-nocookie.com/embed/dQw4w9WgXcQ"]');
  await cp.click('[data-cback=chome]'); await cp.click('[data-cgo=cmap]'); await cp.waitForSelector('iframe.map'); if (!(await cp.getAttribute('a[href*="google.com/maps/dir"]', 'href')).includes('17.385')) throw new Error('directions');
  step('customer: shop video plays, shop map + Google Maps directions');
  // shop handles the order
  await page.click('[data-nav=business]'); await page.waitForFunction(() => document.querySelector('#orderCount') && document.querySelector('#orderCount').textContent === '1');
  await page.click('[data-go=sorders]'); await page.waitForSelector('[data-step]'); if (!(await page.textContent('#soList')).includes('Ravi Kumar')) throw new Error('order list');
  if (!(await page.$('#soList a[href*="google.com/maps/dir/?api=1&destination=17.39,78.49"]'))) throw new Error('delivery directions missing');
  await shot('33-shop-orders-te');
  await page.click('[data-step][data-to=accepted]'); await page.waitForFunction(() => document.querySelector('[data-to=ready]'));
  if (circleOrders[0].status !== 'accepted') throw new Error('status');
  await cp.click('[data-cback=chome]'); await cp.click('[data-cgo=corders]'); await cp.waitForSelector('#coList .li'); if (await cp.$('[data-cancel]')) throw new Error('accepted order still cancellable');
  step('shop saw the order (photo, customer, delivery directions) and accepted it; customer sees the new status');
  { const w = await cp.evaluate(() => document.documentElement.scrollWidth); if (w > 390) throw new Error('customer overflow ' + w); }
  await cctx.close();
  { const w = await page.evaluate(() => document.documentElement.scrollWidth); if (w > 390) throw new Error('photo buttons overflow ' + w); }

  // ---- File import from billing software (Marg ERP sample purchase bill) ----
  { const reopen = async () => { await page.goto('http://localhost:8765/app/index.html'); await page.waitForSelector('[data-nav=stockhub], [data-open]'); if (!(await page.$('[data-nav=stockhub]'))) await page.click('[data-open]'); await page.waitForSelector('[data-nav=stockhub]'); };
    await reopen();
    const margCsv = 'SRI SAI DISTRIBUTORS\n' +
      'Supplier,Bill No,Bill Date,Item Name,Company,Pack,Batch,Expiry,Qty,Free,Rate,MRP,Disc %,CGST,SGST,HSN Code,Remarks\n' +
      "Sri Sai Pharma,SS/901,20/12/2026,DOLO 650 TAB,Micro Labs,15's,DX9,03/29,4,0,21.40,30.91,0,2.5,2.5,30049099,\n" +
      'Sri Sai Pharma,SS/901,20/12/2026,AZEE 500 TAB,Alembic,1x3,AZ9,08/28,2,0,60,71.50,0,6,6,30049099,\n' +
      "Sri Sai Pharma,SS/901,20/12/2026,ZIFI 200 TAB,FDC,15's,ZF9,11/28,1,0,80,109.50,0,2.5,2.5,30049099,\n" +
      'Sri Sai Pharma,SS/901,20/12/2026,UNKNOWNMED 5 TAB,X,10,UK1,01/29,1,0,5,10,0,2.5,2.5,,\n' +
      "Sri Sai Pharma,SS/901,20/12/2026,DOLO 650 TAB,Micro Labs,15's,DX9,03/29,4,0,21.40,30.91,0,2.5,2.5,30049099,\n";
    const openImport = async () => {
      await page.click('[data-nav=stockhub]'); await page.waitForSelector('[data-go=purchase]'); await page.click('[data-go=purchase]');
      await page.click('[data-go=erpimport]'); await page.waitForSelector('#erpFile');
      await page.click('[data-profile=marg_erp]'); await page.click('[data-kind=purchase]');
      await page.setInputFiles('#erpFile', { name: 'marg-purchase.csv', mimeType: 'text/csv', buffer: Buffer.from(margCsv) });
      await page.click('#erpRead'); await page.waitForSelector('#erpSummary');
    };
    // blank template download
    await page.click('[data-nav=stockhub]'); await page.waitForSelector('[data-go=purchase]'); await page.click('[data-go=purchase]'); await page.click('[data-go=erpimport]'); await page.waitForSelector('#erpTpl');
    const [tpl] = await Promise.all([page.waitForEvent('download'), page.click('#erpTpl')]);
    const tplText = fs.readFileSync(await tpl.path(), 'utf8');
    if (!tplText.includes('Supplier,Bill No,Bill Date,Item Name')) throw new Error('marg template ' + tplText.slice(0, 120));
    await openImport();
    const summary = await page.textContent('#erpSummary');
    if (!/^4 /.test(summary) || !summary.includes('2 ') || !/1 (to choose|మీరు)/.test(summary) || !/1 (not in catalog|కేటలాగ్)/.test(summary) || !/1 (repeated|రెండుసార్లు)/.test(summary)) throw new Error('import summary: ' + summary);
    if (!(await page.textContent('#erpUnmapped')).includes('Remarks')) throw new Error('unmapped column not shown');
    if ((await page.inputValue('#erpSup')) !== 'Sri Sai Pharma' || (await page.inputValue('#erpNo')) !== 'SS/901' || (await page.inputValue('#erpDate')) !== '2026-12-20') throw new Error('bill header not read');
    // Zifi: pack differs (15 vs catalog 10) -> must be chosen; unknown medicine stays out
    if (await page.isChecked('[data-eline="2"] [data-ef=include]')) throw new Error('unsure line included without a pick');
    if (!(await page.isDisabled('[data-eline="3"] [data-ef=include]'))) throw new Error('unknown medicine can be stocked');
    await shot('40-erp-import-review');
    await page.selectOption('[data-eline="2"] [data-ef=sku]', 'sku-zifi'); await page.waitForSelector('[data-eline="2"] [data-ef=include]:checked');
    const before = { stock: stock.length, lines: purchaseLines.length, money: money.length };
    await page.click('#erpSave'); await page.waitForSelector('.notice.good');
    const added = stock.slice(before.stock);
    const units = Object.fromEntries(added.map((b) => [b.sku_id, b.stock_units]));
    if (added.length !== 3 || units['sku-dolo'] !== 60 || units['sku-azee'] !== 6 || units['sku-zifi'] !== 10) throw new Error('import stock ' + JSON.stringify(added));
    const dolo = added.find((b) => b.sku_id === 'sku-dolo');
    if (dolo.expiry !== '2029-03-31' || dolo.batch_no !== 'DX9' || dolo.mrp_paise !== 3091) throw new Error('import batch ' + JSON.stringify(dolo));
    const pl = purchaseLines.slice(before.lines);
    if (pl.length !== 3 || pl.some((r) => r.source !== 'bill' || r.invoice_no !== 'SS/901')) throw new Error('import purchase lines ' + JSON.stringify(pl));
    const bill = money.slice(before.money).find((m) => m.kind === 'distributor_bill');
    if (!bill || bill.amount_paise !== 30828 || bill.note !== 'SS/901') throw new Error('import distributor bill ' + JSON.stringify(money.slice(before.money)));
    if (!shopAliases.some((a) => a.alias_key === 'zifi200tab|15s' && a.sku_id === 'sku-zifi' && a.source === 'marg_erp')) throw new Error('alias not remembered ' + JSON.stringify(shopAliases));
    step('file import (Marg sample): 2 auto-matched, Zifi pack differs -> chosen by hand, unknown kept out, duplicate skipped; 3 lines stocked, distributor bill ₹308.28 booked, purchase history saved');
    // same file again: Zifi now matches by itself from the shop's remembered name
    await openImport();
    const again = await page.textContent('#erpSummary');
    if (!/3 (matched|సరిపోయాయి)/.test(again)) throw new Error('alias not used on re-import: ' + again);
    if (!(await page.isChecked('[data-eline="2"] [data-ef=include]'))) throw new Error('remembered line not ticked');
    step('re-import: the pharmacist\'s earlier pick is remembered for the shop (3 matched)');
    await page.click('#erpAgain'); await page.waitForSelector('#erpFile');
    { const w = await page.evaluate(() => document.documentElement.scrollWidth); if (w > 390) throw new Error('import screen overflow ' + w); }
  }

  // ---- Distributor stock list (plan step 4): distributor publishes and shares; chemist sees dated list, no rates ----
  { const me = businesses.find((b) => members.some((m) => m.business_id === b.id && m.user_id === users['owner@test.local'].id));
    const origType = me.business_type;
    distPublished.push({ distributor_id: 'old-agency', distributor_name: 'Old Agency', as_of: '2020-01-01', shared_at: new Date().toISOString(), name: 'Paracetamol 500', strength: '500mg', pack: '10 Tab', qty: 5, availability: 'low', rate_paise: 100 });
    const reopen = async () => { await page.goto('http://localhost:8765/app/index.html'); await page.waitForSelector('[data-nav=stockhub], [data-open]'); if (!(await page.$('[data-nav=stockhub]'))) await page.click('[data-open]'); await page.waitForSelector('[data-nav=stockhub]'); };
    // distributor side
    me.business_type = 'distributor'; await reopen();
    await page.click('[data-nav=stockhub]'); await page.click('[data-go=distshare]'); await page.waitForSelector('#dsFile');
    await page.setInputFiles('#dsFile', { name: 'stock.csv', mimeType: 'text/csv', buffer: Buffer.from('Product,Strength,Pack,Batch,Qty,Rate,Status\nDolo 650,650mg,15 Tab,DL1,40,22.5,\nAzee 500,500mg,3 Tab,AZ1,0,50,\nDolo 650,650mg,15 Tab,DL1,40,22.5,\nDolo 650,650mg,15 Tab,DL2,60,22.5,\nPan 40,40mg,15 Tab,PN1,7,30,Low\n') });
    await page.waitForSelector('#dsPublishBtn');
    if (!(await page.textContent('#dsPreview')).includes('Azee 500')) throw new Error('preview missing rows');
    await page.click('#dsPublishBtn'); await page.waitForFunction(() => document.querySelector('.notice.good'));
    if (!distPublished.some((r) => r.name === 'Dolo 650' && r.rate_paise === 2250)) throw new Error('published rows missing');
    if (distPublished.filter((r) => r.name === 'Dolo 650' && r.distributor_id === me.id).length !== 2) throw new Error('batches not kept apart / repeat not dropped');
    await page.fill('#dsCode', 'RAVI01'); await page.click('#dsShareBtn'); await page.waitForFunction(() => document.querySelector('#dsGrants') && document.querySelector('#dsGrants').textContent.includes('Ravi Medicals'));
    step('distributor: CSV previewed (duplicate dropped), list published, shared with a shop by code');
    // share straight from the stock kept in the app (no file), and download it as Excel
    const fromApp = distPublished.length;
    await page.click('#dsFromApp'); await page.waitForSelector('#dsPublishBtn');
    if (!(await page.textContent('#dsPreview')).includes('Dolo 650')) throw new Error('app stock preview');
    await page.click('#dsPublishBtn'); await page.waitForFunction(() => document.querySelector('.notice.good'));
    const appRows = distPublished.slice(fromApp);
    if (!appRows.length || appRows.some((r) => r.source !== 'api' || r.rate_paise !== null)) throw new Error('app stock publish ' + JSON.stringify(appRows));
    const [xl] = await Promise.all([page.waitForEvent('download'), page.click('#dsXlsx')]);
    const XL = require('../app/vendor/xlsx.mini.min.js');
    const sheet = XL.utils.sheet_to_json(XL.read(fs.readFileSync(await xl.path())).Sheets.Stock, { header: 1 });
    if (sheet[0].join() !== 'Product,Pack,Batch,Expiry,Qty,Loose units,MRP,Rate' || !sheet.some((r) => r[0] === 'Dolo 650')) throw new Error('stock xlsx ' + JSON.stringify(sheet.slice(0, 3)));
    step(`distributor: shared ${appRows.length} lines from app stock (no rates), stock downloaded as Excel with owner rates`);
    distPublished.splice(fromApp); // the chemist checks below read the CSV list, so make it the latest again
    await page.click('#dsGrants [data-dsstop]'); await page.waitForFunction(() => document.querySelector('#dsGrants') && !document.querySelector('#dsGrants [data-dsstop]'));
    if (!distGrants[0].revoked_at) throw new Error('grant not revoked');
    // chemist side (same mocked shop, business back to its own type)
    me.business_type = origType; await reopen();
    await page.click('[data-nav=stockhub]'); await page.click('[data-go=distmine]'); await page.waitForSelector('#dmList .card');
    const dm = await page.textContent('#dmList');
    if (!dm.includes('Dolo 650') || !dm.includes('Old Agency')) throw new Error('chemist list');
    if (dm.split('Dolo 650').length !== 2) throw new Error('batches not shown as one product line');
    if (dm.includes('DL1') || dm.includes('DL2')) throw new Error('batch numbers leaked to chemist');
    const panRow = await page.$eval('#dmList [data-dshort="Pan 40"]', (b) => b.closest('.li').textContent);
    if (!/Low|తక్కువ/.test(panRow)) throw new Error('"low" not shown to chemist: ' + panRow);
    if (/\b(40|60|100|7)\b/.test(dm.replace(/650mg|500mg|40mg|Pan 40|Dolo 650|Azee 500|15 Tab|3 Tab|10 Tab|Paracetamol 500/g, ''))) throw new Error('quantity leaked to chemist view');
    if (!(await page.$('#dmList .notice.warn'))) throw new Error('old list not flagged');
    if (/22\.5|2250|₹/.test(dm)) throw new Error('rate leaked to chemist view');
    const before = shortage.length;
    await page.click('#dmList [data-dshort]'); await page.waitForSelector('#dmList .in');
    if (shortage.length !== before + 1) throw new Error('shortage not added');
    step('chemist: dated list with "old list" flag, "Low" kept, no rates/quantities/batches shown, one tap adds to shortage book');
  }

  console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no console errors');
  await browser.close(); server.close();
})().catch(async (e) => { try { console.error('URL', pageRef.url(), (await pageRef.content()).slice(-1500)); } catch {} console.error('FAILED:', e.message); console.error(errorsRef.join('\n')); process.exit(1); });
