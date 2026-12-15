// Bharose functions library: every shop action as one named function.
// Screens, workspaces and (later) the Ask box call these instead of writing
// their own database code, so a capability exists once and any page can use it.
//
// Each entry:  name, kind ('read' | 'write'), confirm (needs the user's OK
// before it runs), label {te,en}, params {field: {type, required}}, run(env, args)
// env = { db: supabase client, bizId }.  call() always returns { data, error }.
// Same file runs in Node (tests) and in the browser (globalThis.BharoseFn).
(function () {
  'use strict';

  const STATUS = ['open', 'ordered', 'received'];
  const uniq = (a) => [...new Set((a || []).filter(Boolean))];
  const SKU_COLS = 'id,brand_name,salt_composition,dosage_form,pack_size,pack_label,mrp,schedule,category,gst_rate,hsn,verified';

  // Indian mobile: 10 digits starting 6-9 (a leading 0 / 91 / +91 is dropped).
  function mobile(raw) {
    const d = String(raw || '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
    return /^[6-9]\d{9}$/.test(d) ? d : null;
  }
  function todayIST(now = Date.now()) { return new Date(now + 5.5 * 3600000).toISOString().slice(0, 10); }

  // Days of cover and order quantity from a stock_sales_summary row (90 days of sales).
  function stockCover(r) {
    const monthly = Math.max(0, r.sold_90d_units) / 3;
    const perDay = Math.max(0, r.sold_90d_units) / 90;
    const cover = perDay > 0 ? Math.round(r.closing_units / perDay) : null;
    const excess = r.closing_units > 0 && (cover === null || cover > 90);
    const orderUnits = Math.max(0, Math.ceil(monthly - r.closing_units));
    return { monthly, cover, excess, orderPacks: Math.ceil(orderUnits / (r.pack_size || 1)), noSale: r.closing_units > 0 && r.sold_90d_units <= 0 };
  }

  const F = {};
  function def(name, spec) { F[name] = { name, kind: 'read', confirm: false, params: {}, ...spec }; }

  // ---------------------------------------------------------------- medicines & stock
  def('findMedicine', {
    label: { te: 'మందు వెతుకు', en: 'Find medicine' },
    params: { query: { type: 'string', required: true }, withStock: { type: 'boolean' }, limit: { type: 'number' } },
    // stockTracked=false means this shop has never entered stock: callers must
    // not say "out of stock" (or "in stock") from units they do not have.
    async run({ db, bizId }, { query, withStock, limit }) {
      const q = String(query).trim();
      if (q.length < 2) return { data: { items: [], stockTracked: null } };
      const s = await db.rpc('search_medicine_sku', { search_text: q, result_limit: limit || 8 });
      if (s.error) return { error: s.error };
      const ids = (s.data || []).map((r) => r.sku_id);
      if (!ids.length) return { data: { items: [], stockTracked: null } };
      const d = await db.from('medicine_master').select(SKU_COLS).in('id', ids);
      if (d.error) return { error: d.error };
      const byId = Object.fromEntries((d.data || []).map((x) => [x.id, x]));
      const items = ids.map((id) => byId[id]).filter(Boolean);
      let stockTracked = null;
      if (withStock) {
        const units = await stockUnits(db, bizId, ids);
        if (units.error) return { error: units.error };
        stockTracked = await hasStockData(db, bizId);
        for (const it of items) it.stock_units = units.data[it.id] || 0;
      }
      return { data: { items, stockTracked } };
    },
  });

  async function stockUnits(db, bizId, ids) {
    const { data, error } = await db.from('stock_batches').select('sku_id,stock_units').eq('business_id', bizId).in('sku_id', ids).gt('stock_units', 0);
    if (error) return { error };
    const out = {};
    for (const r of data || []) out[r.sku_id] = (out[r.sku_id] || 0) + r.stock_units;
    return { data: out };
  }
  async function hasStockData(db, bizId) {
    const { count, error } = await db.from('stock_batches').select('id', { count: 'exact', head: true }).eq('business_id', bizId);
    return error ? null : (count || 0) > 0;
  }

  def('stockBatches', {
    label: { te: 'బ్యాచ్‌లు', en: 'Batches in stock' },
    params: { skuId: { type: 'string', required: true } },
    async run({ db, bizId }, { skuId }) {
      return db.from('stock_batches').select('*').eq('business_id', bizId).eq('sku_id', skuId).gt('stock_units', 0).order('expiry', { ascending: true, nullsFirst: false });
    },
  });

  def('lowStock', {
    label: { te: 'తక్కువ స్టాక్', en: 'Low and excess stock' },
    params: { days: { type: 'number' } },
    async run({ db, bizId }, { days }) {
      const to = todayIST();
      const from = new Date(Date.parse(to) - ((days || 90) - 1) * 86400000).toISOString().slice(0, 10);
      const { data, error } = await db.rpc('stock_sales_summary', { p_business: bizId, p_from: from, p_to: to });
      if (error) return { error };
      const low = []; const excess = [];
      for (const r of data || []) {
        const a = stockCover(r);
        if (a.orderPacks > 0) low.push({ ...r, a });
        if (a.excess) excess.push({ ...r, a });
      }
      return { data: { low, excess } };
    },
  });

  def('distributors', {
    label: { te: 'డిస్ట్రిబ్యూటర్లు', en: 'Distributors' },
    async run({ db, bizId }) { return db.from('distributors').select('id,name,phone').eq('business_id', bizId).order('name'); },
  });

  // ---------------------------------------------------------------- shortage book
  def('shortageList', {
    label: { te: 'షార్టేజ్ బుక్', en: 'Shortage book' },
    params: { status: { type: 'string', oneOf: STATUS } },
    async run({ db, bizId }, { status }) {
      let q = db.from('shortage_items').select('*').eq('business_id', bizId);
      if (status) q = q.eq('status', status);
      return q.order('created_at', { ascending: false }).limit(300);
    },
  });

  def('addShortage', {
    kind: 'write',
    label: { te: 'షార్టేజ్‌లో చేర్చు', en: 'Add to shortage book' },
    params: { name: { type: 'string', required: true }, skuId: { type: 'string' }, qty: { type: 'number' }, customerName: { type: 'string' }, customerPhone: { type: 'string' }, source: { type: 'string', oneOf: ['manual', 'customer', 'low'] } },
    async run({ db, bizId }, a) {
      const qty = a.qty == null ? 1 : a.qty;
      if (!Number.isInteger(qty) || qty < 1) return { error: { message: 'bad_qty' } };
      let phone = null;
      if (a.customerPhone) { phone = mobile(a.customerPhone); if (!phone) return { error: { message: 'bad_phone' } }; }
      const cust = (a.customerName || '').trim() || null;
      const source = a.source || (cust || phone ? 'customer' : 'manual');
      return db.from('shortage_items').insert({ business_id: bizId, sku_id: a.skuId || null, name: String(a.name).trim(), qty, source, customer_name: cust, customer_phone: phone });
    },
  });

  // Low-stock medicines not already waiting in the book. Returns how many were added.
  def('addLowToShortage', {
    kind: 'write',
    label: { te: 'తక్కువ స్టాక్ షార్టేజ్‌లోకి', en: 'Add low stock to shortage book' },
    async run(env) {
      const [lowR, have] = await Promise.all([
        call('lowStock', env, {}),
        env.db.from('shortage_items').select('sku_id').eq('business_id', env.bizId).in('status', ['open', 'ordered']).limit(1000),
      ]);
      if (lowR.error) return lowR;
      if (have.error) return { error: have.error };
      const got = new Set((have.data || []).map((x) => x.sku_id).filter(Boolean));
      const add = lowR.data.low.filter((r) => !got.has(r.sku_id)).map((r) => ({ business_id: env.bizId, sku_id: r.sku_id, name: r.brand_name, qty: r.a.orderPacks, source: 'low' }));
      if (add.length) { const { error } = await env.db.from('shortage_items').insert(add); if (error) return { error }; }
      return { data: { added: add.length } };
    },
  });

  // Marks lines ordered from a distributor. The caller sends the WhatsApp
  // message (orderText) itself: this only records it.
  def('orderShortage', {
    kind: 'write', confirm: true,
    label: { te: 'డిస్ట్రిబ్యూటర్‌కు ఆర్డర్', en: 'Order from distributor' },
    params: { ids: { type: 'array', required: true }, distributorId: { type: 'string', required: true } },
    async run({ db, bizId }, { ids, distributorId }) {
      if (!ids.length) return { error: { message: 'nothing_to_order' } };
      return db.from('shortage_items').update({ status: 'ordered', distributor_id: distributorId }).eq('business_id', bizId).in('id', ids);
    },
  });

  // Packs that came in for one line. With no qty the whole line came in.
  // The line closes (received) only when everything ordered has come.
  def('markReceived', {
    kind: 'write',
    label: { te: 'వచ్చింది', en: 'Mark received' },
    params: { id: { type: 'string', required: true }, qty: { type: 'number' } },
    async run({ db, bizId }, { id, qty }) {
      if (qty != null && !(Number.isInteger(qty) && qty >= 1 && qty <= 100000)) return { error: { message: 'bad_qty' } };
      const cur = await db.from('shortage_items').select('id,qty,received_qty,status').eq('business_id', bizId).eq('id', id).maybeSingle();
      if (cur.error) return cur;
      if (!cur.data) return { error: { message: 'not_found' } };
      return db.from('shortage_items').update(receivePatch(cur.data, qty == null ? pendingOf(cur.data) : qty)).eq('business_id', bizId).eq('id', id);
    },
  });

  def('removeShortage', {
    kind: 'write', confirm: true,
    label: { te: 'తీసివేయి', en: 'Remove from shortage book' },
    params: { id: { type: 'string', required: true } },
    async run({ db, bizId }, { id }) { return db.from('shortage_items').delete().eq('business_id', bizId).eq('id', id); },
  });

  // ---------------------------------------------------------------- patient reminders
  def('waitingPatients', {
    label: { te: 'చెప్పాల్సిన పేషెంట్లు', en: 'Patients to tell' },
    params: { countOnly: { type: 'boolean' } },
    async run({ db, bizId }, { countOnly }) {
      const q = db.from('shortage_items').select(countOnly ? 'id' : '*', countOnly ? { count: 'exact', head: true } : undefined)
        .eq('business_id', bizId).eq('status', 'received').not('customer_phone', 'is', null).is('notified_at', null);
      if (!countOnly) return q.order('created_at', { ascending: false }).limit(300);
      const { count, error } = await q;
      return error ? { error } : { data: count || 0 };
    },
  });

  def('markTold', {
    kind: 'write',
    label: { te: 'పేషెంట్‌కు చెప్పాం', en: 'Patient told' },
    params: { id: { type: 'string', required: true } },
    async run({ db, bizId }, { id }) { return db.from('shortage_items').update({ notified_at: new Date().toISOString() }).eq('business_id', bizId).eq('id', id); },
  });

  // Stock came in. items: [{ skuId, packs }] (packs counts free packs too).
  // The packs fill the oldest ordered lines first, then open ones; a line
  // closes (received) only when all it asked for has come, so a part delivery
  // leaves the rest pending. skuIds alone (older callers) close the lines.
  // Returns the closed lines where a patient is waiting to be told.
  def('stockArrived', {
    kind: 'write',
    label: { te: 'స్టాక్ వచ్చింది', en: 'Stock arrived' },
    params: { skuIds: { type: 'array' }, items: { type: 'array' } },
    async run({ db, bizId }, { skuIds, items }) {
      const left = new Map();
      for (const it of items || []) {
        if (!it || !it.skuId) continue;
        const n = Number.isFinite(Number(it.packs)) && Number(it.packs) > 0 ? Math.floor(Number(it.packs)) : Infinity;
        left.set(it.skuId, (left.get(it.skuId) || 0) + n);
      }
      for (const id of uniq(skuIds)) if (!left.has(id)) left.set(id, Infinity);
      if (!left.size) return { data: [] };
      const { data: lines, error } = await db.from('shortage_items').select('*')
        .eq('business_id', bizId).in('sku_id', [...left.keys()]).in('status', ['open', 'ordered'])
        .order('created_at', { ascending: true }).limit(500);
      if (error) return { error };
      const order = [...(lines || [])].sort((a, b) => (a.status === b.status ? 0 : a.status === 'ordered' ? -1 : 1));
      const closed = [];
      for (const r of order) {
        const have = left.get(r.sku_id) || 0;
        if (have <= 0) continue;
        const take = Math.min(have, pendingOf(r));
        left.set(r.sku_id, have - take);
        const patch = receivePatch(r, take);
        const u = await db.from('shortage_items').update(patch).eq('business_id', bizId).eq('id', r.id);
        if (u.error) return { error: u.error };
        if (patch.status === 'received') closed.push({ ...r, ...patch });
      }
      return { data: closed.filter(isWaiting) };
    },
  });
  function pendingOf(r) { return Math.max(0, (r.qty || 0) - (r.received_qty || 0)); }
  function receivePatch(r, packs) {
    const got = Math.min(r.qty || 0, (r.received_qty || 0) + Math.max(0, packs));
    return got >= (r.qty || 0) ? { received_qty: got, status: 'received' } : { received_qty: got };
  }
  function isWaiting(r) { return r.status === 'received' && !!r.customer_phone && !r.notified_at; }

  // ---------------------------------------------------------------- purchase history
  def('recordPurchases', {
    kind: 'write',
    label: { te: 'కొనుగోలు రికార్డు', en: 'Record purchase lines' },
    params: { rows: { type: 'array', required: true } },
    async run({ db, bizId }, { rows }) {
      if (!rows.length) return { data: 0 };
      const { error } = await db.from('purchase_lines').insert(rows.map((r) => ({ ...r, business_id: bizId })));
      return error ? { error } : { data: rows.length };
    },
  });

  // Newest purchase per medicine: { sku_id: row }.
  def('lastPurchases', {
    label: { te: 'చివరి కొనుగోలు', en: 'Last bought' },
    params: { skuIds: { type: 'array', required: true } },
    async run({ db, bizId }, { skuIds }) {
      const ids = uniq(skuIds);
      if (!ids.length) return { data: {} };
      const { data, error } = await db.from('purchase_lines').select('sku_id,distributor_name,rate_paise,invoice_date,created_at,distributor:distributors(name)')
        .eq('business_id', bizId).in('sku_id', ids).order('created_at', { ascending: false }).limit(Math.min(500, ids.length * 5));
      if (error) return { error };
      const out = {};
      for (const r of data || []) if (!out[r.sku_id]) out[r.sku_id] = r;
      return { data: out };
    },
  });

  // ---------------------------------------------------------------- distributor stock (plan step 4)
  // A chemist's view: the latest list of each distributor that shares with them.
  // Never includes a distributor's prices (the database function does not return them).
  def('chemistDistributorStock', {
    label: { te: 'డిస్ట్రిబ్యూటర్ స్టాక్', en: 'Distributor stock' },
    async run({ db, bizId }) { return db.rpc('chemist_distributor_stock', { p_chemist: bizId }); },
  });

  def('distributorGrants', {
    label: { te: 'షేర్ చేసిన షాపులు', en: 'Shops sharing stock' },
    async run({ db, bizId }) { return db.rpc('distributor_grants_list', { p_distributor: bizId }); },
  });

  // Publish a dated list. Items come from lib/distributorStock.js toItems().
  def('publishDistributorStock', {
    kind: 'write', confirm: true,
    label: { te: 'స్టాక్ లిస్ట్ పంపు', en: 'Publish stock list' },
    params: { asOf: { type: 'string', required: true }, source: { type: 'string', oneOf: ['excel', 'csv', 'api', 'desktop'] }, fileName: { type: 'string' }, items: { type: 'array', required: true } },
    async run({ db, bizId }, { asOf, source, fileName, items }) {
      return db.rpc('distributor_publish', { p_distributor: bizId, p_as_of: asOf, p_source: source || 'csv', p_file_name: fileName || '', p_items: items });
    },
  });

  def('grantChemist', {
    kind: 'write',
    label: { te: 'షాపుతో షేర్ చేయి', en: 'Share with a shop' },
    params: { code: { type: 'string', required: true } },
    async run({ db, bizId }, { code }) { return db.rpc('distributor_grant', { p_distributor: bizId, p_chemist_code: code }); },
  });

  def('grantOwnShop', {
    kind: 'write',
    label: { te: 'నా షాపుతో షేర్ చేయి', en: 'Share with my own shop' },
    params: { chemistId: { type: 'string', required: true } },
    async run({ db, bizId }, { chemistId }) { return db.rpc('distributor_grant_own', { p_distributor: bizId, p_chemist: chemistId }); },
  });

  def('revokeChemist', {
    kind: 'write', confirm: true,
    label: { te: 'షేరింగ్ ఆపు', en: 'Stop sharing' },
    params: { chemistId: { type: 'string', required: true } },
    async run({ db, bizId }, { chemistId }) { return db.rpc('distributor_revoke', { p_distributor: bizId, p_chemist: chemistId }); },
  });

  // ---------------------------------------------------------------- calling
  function checkArgs(fn, args) {
    for (const [k, p] of Object.entries(fn.params)) {
      const v = args[k];
      if (v == null || v === '') { if (p.required) return `missing ${k}`; continue; }
      const ok = p.type === 'array' ? Array.isArray(v) : typeof v === p.type;
      if (!ok) return `${k} must be ${p.type}`;
      if (p.oneOf && !p.oneOf.includes(v)) return `${k} must be one of ${p.oneOf.join(', ')}`;
    }
    return null;
  }

  async function call(name, env, args = {}) {
    const fn = F[name];
    if (!fn) return { error: { message: `unknown function ${name}` } };
    if (!env || !env.db || !env.bizId) return { error: { message: 'no shop' } };
    const bad = checkArgs(fn, args || {});
    if (bad) return { error: { message: bad } };
    try {
      const r = await fn.run(env, args || {});
      return { data: r && 'data' in r ? r.data : null, error: (r && r.error) || null, ...(r && r.count != null ? { count: r.count } : {}) };
    } catch (e) {
      return { error: { message: e && e.message ? e.message : String(e) } };
    }
  }

  // What a page or the Ask box may offer: name, label, kind, confirm, params.
  function list() {
    return Object.values(F).map(({ name, label, kind, confirm, params }) => ({ name, label, kind, confirm, params }));
  }

  const api = { call, list, get: (n) => F[n] || null, stockCover, isWaiting, pendingOf, mobile, todayIST };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.BharoseFn = api;
})();
