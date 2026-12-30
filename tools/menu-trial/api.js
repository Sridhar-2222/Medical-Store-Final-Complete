/* Made-up data for the private trial page. Same answers as supabase-bharose-distributor-menu.sql,
 * kept in this page only: nothing is sent anywhere. Never loaded by the app. */
(() => {
  'use strict';
  const day = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const SHORT = [['Cotton roll', '100 g', 42, 1], ['Crepe bandage', '8 cm', 96, 1], ['Surgical tape', '1 inch', 38, 1], ['Hand gloves', 'box of 100', 310, 0], ['Face mask', 'box of 50', 120, 1], ['Digital thermometer', '', 145, 1], ['Adult diapers L', '10 pcs', 385, 1], ['Baby wipes', '72 pcs', 88, 1], ['Baby diapers M', '20 pcs', 240, 0], ['Hot water bag', '', 165, 1], ['Hand sanitizer', '500 ml', 130, 1], ['Glucose powder', '500 g', 98, 1], ['Cough drops', 'jar of 200', 175, 1], ['Pain balm', '25 g', 64, 0], ['Bath soap', 'pack of 3', 105, 1], ['Tooth paste', '150 g', 92, 1], ['BP machine, digital', '', 1180, 1], ['Weighing scale', '', 720, 1], ['Walking stick', '', 260, 0], ['Knee cap', 'pair', 190, 1]];
  // 5,000 made-up products: 50 kinds x 10 makers x 10 sizes.
  const KINDS = ['Adhesive bandage', 'Adult diapers', 'Aloe gel', 'Baby diapers', 'Baby lotion', 'Baby powder', 'Baby shampoo', 'Baby soap', 'Baby wipes', 'Bath soap', 'Body lotion', 'Cold cream', 'Comb', 'Cotton buds', 'Cotton roll', 'Crepe bandage', 'Dish wash', 'Face mask', 'Face wash', 'Feeding bottle', 'Floor cleaner', 'Gauze roll', 'Glucose powder', 'Hair oil', 'Hand gloves', 'Hand sanitizer', 'Hand wash', 'Hot water bag', 'Ice bag', 'Knee cap', 'Lip balm', 'Mosquito coil', 'Mouth wash', 'Nail cutter', 'Pain balm', 'Paper tissue', 'Razor', 'Room freshener', 'Rose water', 'Sanitary pads', 'Shampoo', 'Shaving cream', 'Shoe insole', 'Sun cream', 'Surgical tape', 'Talc powder', 'Tooth brush', 'Tooth paste', 'Walking stick', 'Wrist band'];
  const MAKERS = ['Akshara', 'Bhoomi', 'Chandra', 'Deepa', 'Ekta', 'Gayatri', 'Harita', 'Indu', 'Jyoti', 'Kamala'];
  const LONG = [];
  KINDS.forEach((k, a) => MAKERS.forEach((m, b) => { for (let c = 1; c <= 10; c++) LONG.push([`${k} ${m}`, `size ${c}`, 20 + ((a * 37 + b * 11 + c * 23) % 480), (a * 7 + b * 3 + c) % 9 ? 1 : 0]); }));
  const make = (id, code, name, rows, on) => ({ id, code, name, on, lines: rows.map(([n, pack, r, inn], i) => ({ k: `${id}-${i}`, name: n, pack: pack || null, a: inn ? 'in' : 'out', rate: r * 100 })) });
  const D = [make('d1', '1'.repeat(32), 'Sri Sample Agencies', SHORT, true), make('d2', '2'.repeat(32), 'Long List Agencies', LONG, true)];
  const shop = { id: 'c1', name: 'Sample Medicals', type: 'pharmacy' };
  const orders = []; const joined = new Set(['d2']);
  let who = 'chemist'; let signed = false; let n = 0;
  const fail = (m) => { throw new Error(m); };
  const byCode = (c) => D.find((d) => d.code === c) || fail('menu_not_found');
  const fns = {
    menu_open: ({ p_code }) => { const d = D.find((x) => x.code === p_code); return d ? { name: d.name, as_of: day, items: d.lines.map((l) => [l.k, l.name, null, l.pack, l.a]) } : null; },
    menu_join: ({ p_code }) => { const d = byCode(p_code); joined.add(d.id); return { prices: d.on ? Object.fromEntries(d.lines.map((l) => [l.k, l.rate])) : null }; },
    menu_send: ({ p_code, p_items, p_total, p_client }) => {
      const d = byCode(p_code); const old = orders.find((o) => o.client === p_client); if (old) return { id: old.id, items: old.items.length };
      const items = p_items.map((i) => { const l = d.lines.find((x) => x.k === i.k && x.a !== 'out') || fail('menu_changed'); return { name: l.name, strength: null, pack: l.pack, qty: i.qty, rate_paise: d.on ? l.rate : null }; });
      const total = d.on ? items.reduce((s, i) => s + i.qty * i.rate_paise, 0) : null; if (total !== p_total) fail('menu_changed');
      const o = { id: `o${++n}`, client: p_client, dist: d.id, at: new Date().toISOString(), status: 'new', items, total }; orders.unshift(o); return { id: o.id, items: items.length };
    },
    menu_mine: () => D.filter((d) => joined.has(d.id)).map((d) => ({ name: d.name, code: d.code })).sort((a, b) => a.name.localeCompare(b.name)),
    menu_my_qr: ({ p_distributor }) => { const d = D.find((x) => x.id === p_distributor); return { code: d.code, show_prices: d.on, owner: true, name: d.name, as_of: day, new_orders: orders.filter((o) => o.dist === d.id && o.status === 'new').length, rates: d.lines.slice(0, 3).map((l) => [l.name, l.rate]) }; },
    menu_set_prices: ({ p_distributor, p_on }) => { D.find((x) => x.id === p_distributor).on = p_on; return p_on; },
    menu_orders: ({ p_business }) => orders.filter((o) => p_business === 'c1' || o.dist === p_business).map((o) => ({ id: o.id, at: o.at, status: o.status, items: o.items, total_paise: o.total, received: p_business !== 'c1', name: p_business === 'c1' ? D.find((d) => d.id === o.dist).name : shop.name, phone: null })),
    menu_order_done: ({ p_order }) => { orders.find((o) => o.id === p_order).status = 'done'; return null; },
  };
  window.menuTrialApi = {
    trialOnly: 'This works in the real app, not in this trial page.',
    trialScan: D[0].code, trialLogin: { mobile: '9000000000', pin: '123456' },
    async signedIn() { return who === 'distributor' || signed; },
    async shops() { return who === 'distributor' ? D.map((d) => ({ id: d.id, name: d.name, type: 'distributor' })) : [shop]; },
    async signIn() { signed = true; return true; },
    async rpc(name, args) { return JSON.parse(JSON.stringify(fns[name](args))); },
    be(x) { who = x; },
  };
})();
