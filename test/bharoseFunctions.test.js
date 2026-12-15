'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Fn = require('../lib/bharoseFunctions');

// Tiny stand-in for the Supabase client: records every query and answers
// from `answer(table, query)`.
function fakeDb(answer) {
  const log = [];
  const builder = (table) => {
    const q = { table, ops: [] };
    log.push(q);
    const proxy = new Proxy({}, {
      get(_, op) {
        if (op === 'then') return (ok, bad) => Promise.resolve(answer(table, q)).then(ok, bad);
        return (...args) => { q.ops.push([op, ...args]); return proxy; };
      },
    });
    return proxy;
  };
  return {
    log,
    from: (t) => builder(t),
    rpc: (name, args) => { log.push({ rpc: name, args }); return Promise.resolve(answer('rpc:' + name, args)); },
  };
}
const has = (q, op, ...args) => q.ops.some((o) => o[0] === op && JSON.stringify(o.slice(1)) === JSON.stringify(args));

test('every function is listed with a label, kind and params', () => {
  const l = Fn.list();
  assert.ok(l.length >= 15);
  for (const f of l) {
    assert.ok(f.label.te && f.label.en, f.name);
    assert.ok(['read', 'write'].includes(f.kind), f.name);
  }
  assert.equal(Fn.get('orderShortage').confirm, true);
  assert.equal(Fn.get('removeShortage').confirm, true);
});

test('arguments are checked before the database is touched', async () => {
  const db = fakeDb(() => ({ data: [] }));
  assert.match((await Fn.call('markTold', { db, bizId: 'b1' }, {})).error.message, /missing id/);
  assert.match((await Fn.call('shortageList', { db, bizId: 'b1' }, { status: 'lost' })).error.message, /one of/);
  assert.match((await Fn.call('nope', { db, bizId: 'b1' })).error.message, /unknown/);
  assert.match((await Fn.call('shortageList', { db })).error.message, /no shop/);
  assert.equal(db.log.length, 0);
});

test('every query is limited to the shop', async () => {
  const db = fakeDb(() => ({ data: [] }));
  const env = { db, bizId: 'b1' };
  await Fn.call('shortageList', env, { status: 'open' });
  await Fn.call('markReceived', env, { id: 'x' });
  await Fn.call('markTold', env, { id: 'x' });
  await Fn.call('removeShortage', env, { id: 'x' });
  await Fn.call('orderShortage', env, { ids: ['x'], distributorId: 'd' });
  await Fn.call('distributors', env);
  for (const q of db.log) assert.ok(has(q, 'eq', 'business_id', 'b1'), q.table + ' ' + JSON.stringify(q.ops));
});

test('addShortage checks qty and phone, marks patient asks', async () => {
  const db = fakeDb(() => ({ data: null }));
  const env = { db, bizId: 'b1' };
  assert.equal((await Fn.call('addShortage', env, { name: 'Dolo', qty: 0 })).error.message, 'bad_qty');
  assert.equal((await Fn.call('addShortage', env, { name: 'Dolo', customerPhone: '12345' })).error.message, 'bad_phone');
  await Fn.call('addShortage', env, { name: ' Dolo 650 ', customerPhone: '+91 98480 22338' });
  const row = db.log[0].ops.find((o) => o[0] === 'insert')[1];
  assert.deepEqual(row, { business_id: 'b1', sku_id: null, name: 'Dolo 650', qty: 1, source: 'customer', customer_name: null, customer_phone: '9848022338' });
});

test('findMedicine reports whether the shop keeps stock at all', async () => {
  const answer = (stockRows, count) => (t) => {
    if (t === 'rpc:search_medicine_sku') return { data: [{ sku_id: 's1' }, { sku_id: 's2' }] };
    if (t === 'medicine_master') return { data: [{ id: 's2', brand_name: 'B' }, { id: 's1', brand_name: 'A' }] };
    if (t === 'stock_batches') return stockRows ? { data: stockRows } : { data: [], count };
    return { data: [] };
  };
  // Never entered stock: stockTracked false, so callers must not say "no stock".
  let db = fakeDb((t, q) => (q && q.ops && q.ops[0][2] && q.ops[0][2].head ? { count: 0 } : answer(null)(t)));
  let r = await Fn.call('findMedicine', { db, bizId: 'b1' }, { query: 'ab', withStock: true });
  assert.equal(r.data.stockTracked, false);
  assert.deepEqual(r.data.items.map((x) => x.brand_name), ['A', 'B']);
  // Keeps stock: units summed per medicine.
  db = fakeDb((t, q) => (q && q.ops && q.ops[0][2] && q.ops[0][2].head ? { count: 9 } : answer([{ sku_id: 's1', stock_units: 10 }, { sku_id: 's1', stock_units: 5 }])(t)));
  r = await Fn.call('findMedicine', { db, bizId: 'b1' }, { query: 'ab', withStock: true });
  assert.equal(r.data.stockTracked, true);
  assert.equal(r.data.items[0].stock_units, 15);
  assert.equal(r.data.items[1].stock_units, 0);
  // Too short: no queries.
  db = fakeDb(() => ({ data: [] }));
  assert.deepEqual((await Fn.call('findMedicine', { db, bizId: 'b1' }, { query: 'a' })).data.items, []);
  assert.equal(db.log.length, 0);
});

test('stockArrived returns only patients still to be told', async () => {
  const db = fakeDb((t, q) => (q.ops && q.ops.some((o) => o[0] === 'select') ? { data: [
    { id: 1, sku_id: 's1', qty: 2, received_qty: 0, status: 'ordered', customer_phone: '9848022338', notified_at: null },
    { id: 2, sku_id: 's1', qty: 2, received_qty: 0, status: 'ordered', customer_phone: null, notified_at: null },
    { id: 3, sku_id: 's1', qty: 2, received_qty: 0, status: 'ordered', customer_phone: '9848022338', notified_at: '2026-12-01' },
  ] } : { data: null }));
  const r = await Fn.call('stockArrived', { db, bizId: 'b1' }, { skuIds: ['s1', 's1', null] });
  assert.deepEqual(r.data.map((x) => x.id), [1]);
  assert.ok(has(db.log[0], 'in', 'sku_id', ['s1']));
  assert.deepEqual((await Fn.call('stockArrived', { db, bizId: 'b1' }, { skuIds: [] })).data, []);
});

test('a part delivery fills ordered lines first and leaves the rest pending', async () => {
  const lines = [
    { id: 'open1', sku_id: 's1', qty: 3, received_qty: 0, status: 'open', created_at: '1' },
    { id: 'A', sku_id: 's1', qty: 10, received_qty: 0, status: 'ordered', created_at: '2' },
    { id: 'B', sku_id: 's1', qty: 5, received_qty: 0, status: 'ordered', created_at: '3', customer_phone: '9848022338' },
  ];
  const db = fakeDb((t, q) => (q.ops.some((o) => o[0] === 'select') ? { data: lines } : { data: null }));
  const r = await Fn.call('stockArrived', { db, bizId: 'b1' }, { items: [{ skuId: 's1', packs: 6 }] });
  const ups = db.log.filter((q) => q.ops.some((o) => o[0] === 'update'));
  assert.equal(ups.length, 1, 'only distributor A gets the 6 packs');
  assert.deepEqual(ups[0].ops.find((o) => o[0] === 'update')[1], { received_qty: 6 });
  assert.ok(has(ups[0], 'eq', 'id', 'A'));
  for (const q of ups) assert.ok(has(q, 'eq', 'business_id', 'b1'));
  assert.deepEqual(r.data, [], 'nothing closed, no patient to tell yet');
});

test('a delivery that covers a line closes it and carries the rest on', async () => {
  const lines = [
    { id: 'A', sku_id: 's1', qty: 10, received_qty: 6, status: 'ordered', created_at: '1' },
    { id: 'B', sku_id: 's1', qty: 5, received_qty: 0, status: 'ordered', created_at: '2', customer_phone: '9848022338', notified_at: null },
  ];
  const db = fakeDb((t, q) => (q.ops.some((o) => o[0] === 'select') ? { data: lines } : { data: null }));
  const r = await Fn.call('stockArrived', { db, bizId: 'b1' }, { items: [{ skuId: 's1', packs: 9 }] });
  const ups = db.log.filter((q) => q.ops.some((o) => o[0] === 'update')).map((q) => q.ops.find((o) => o[0] === 'update')[1]);
  assert.deepEqual(ups, [{ received_qty: 10, status: 'received' }, { received_qty: 5, status: 'received' }]);
  assert.deepEqual(r.data.map((x) => x.id), ['B']);
});

test('markReceived: part quantity keeps the line open, no quantity closes it', async () => {
  const row = { id: 'A', qty: 10, received_qty: 2, status: 'ordered' };
  const db = fakeDb((t, q) => (q.ops.some((o) => o[0] === 'select') ? { data: row } : { data: null }));
  await Fn.call('markReceived', { db, bizId: 'b1' }, { id: 'A', qty: 4 });
  await Fn.call('markReceived', { db, bizId: 'b1' }, { id: 'A' });
  const ups = db.log.filter((q) => q.ops.some((o) => o[0] === 'update')).map((q) => q.ops.find((o) => o[0] === 'update')[1]);
  assert.deepEqual(ups, [{ received_qty: 6 }, { received_qty: 10, status: 'received' }]);
  assert.equal((await Fn.call('markReceived', { db, bizId: 'b1' }, { id: 'A', qty: 0 })).error.message, 'bad_qty');
  assert.equal(Fn.pendingOf({ qty: 10, received_qty: 6 }), 4);
});

test('lastPurchases keeps the newest row per medicine; recordPurchases forces the shop', async () => {
  const db = fakeDb((t) => (t === 'purchase_lines' ? { data: [{ sku_id: 's1', rate_paise: 900 }, { sku_id: 's1', rate_paise: 800 }, { sku_id: 's2', rate_paise: 100 }] } : { data: null }));
  const r = await Fn.call('lastPurchases', { db, bizId: 'b1' }, { skuIds: ['s1', 's2'] });
  assert.equal(r.data.s1.rate_paise, 900);
  await Fn.call('recordPurchases', { db, bizId: 'b1' }, { rows: [{ sku_id: 's1', business_id: 'other' }] });
  assert.equal(db.log[1].ops.find((o) => o[0] === 'insert')[1][0].business_id, 'b1');
});

test('addLowToShortage skips medicines already waiting', async () => {
  const db = fakeDb((t) => {
    if (t === 'rpc:stock_sales_summary') return { data: [
      { sku_id: 's1', brand_name: 'A', closing_units: 0, sold_90d_units: 90, pack_size: 10 },
      { sku_id: 's2', brand_name: 'B', closing_units: 0, sold_90d_units: 90, pack_size: 10 },
      { sku_id: 's3', brand_name: 'C', closing_units: 500, sold_90d_units: 3, pack_size: 10 },
    ] };
    if (t === 'shortage_items') return { data: [{ sku_id: 's2' }] };
    return { data: [] };
  });
  const r = await Fn.call('addLowToShortage', { db, bizId: 'b1' });
  assert.equal(r.data.added, 1);
  const ins = db.log.find((q) => q.ops && q.ops.some((o) => o[0] === 'insert'));
  assert.deepEqual(ins.ops.find((o) => o[0] === 'insert')[1], [{ business_id: 'b1', sku_id: 's1', name: 'A', qty: 3, source: 'low' }]);
});

test('waitingPatients count only', async () => {
  const db = fakeDb(() => ({ count: 4 }));
  assert.equal((await Fn.call('waitingPatients', { db, bizId: 'b1' }, { countOnly: true })).data, 4);
});

test('distributor stock functions are scoped to the shop passed in', async () => {
  const db = fakeDb(() => ({ data: [] }));
  const env = { db, bizId: 'd1' };
  await Fn.call('chemistDistributorStock', { db, bizId: 'c9' });
  await Fn.call('distributorGrants', env);
  await Fn.call('publishDistributorStock', env, { asOf: '2026-12-14', items: [{ name: 'Dolo', sku_key: 'dolo' }] });
  await Fn.call('grantChemist', env, { code: 'srisri' });
  await Fn.call('grantOwnShop', env, { chemistId: 'c7' });
  await Fn.call('revokeChemist', env, { chemistId: 'c9' });
  const rpcs = db.log.filter((q) => q.rpc);
  assert.deepEqual(rpcs.map((q) => q.rpc), ['chemist_distributor_stock', 'distributor_grants_list', 'distributor_publish', 'distributor_grant', 'distributor_grant_own', 'distributor_revoke']);
  assert.equal(rpcs[0].args.p_chemist, 'c9');
  for (const q of rpcs.slice(1)) assert.equal(q.args.p_distributor, 'd1');
  assert.equal(rpcs[4].args.p_chemist, 'c7');
  assert.equal(Fn.get('publishDistributorStock').confirm, true);
  assert.match((await Fn.call('publishDistributorStock', env, { asOf: '2026-12-14', items: 'x' })).error.message, /must be array/);
});
