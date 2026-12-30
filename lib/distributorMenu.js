// Distributor QR menu (Scan, Tick, Send): pure logic, no database and no browser APIs.
// Same file runs in Node (tests) and the browser (globalThis.DistMenu).
(function () {
  'use strict';

  const CODE = /^[0-9a-f]{32}$/;
  const MAX_QTY = 9999; // same limits as menu_send in the SQL
  const MAX_LINES = 1000;

  // The text inside a scanned QR -> the distributor's code, or null when it is any other QR.
  // Only this app's own menu page counts, and nothing in the QR is ever opened as a link.
  function codeFromQr(text, menuUrl) {
    let u; let own;
    try { u = new URL(String(text || '').trim()); own = new URL(menuUrl); } catch (_) { return null; }
    if (u.origin !== own.origin || u.pathname !== own.pathname) return null;
    const d = u.searchParams.get('d') || '';
    return CODE.test(d) ? d : null;
  }

  // [k, name, strength, pack, availability] lines -> items ready to show and search.
  function toItems(lines) {
    return (lines || []).map(([k, name, strength, pack, a]) => {
      const label = [name, strength, pack].filter(Boolean).join(' ');
      return { k, label, find: label.toLowerCase(), a };
    });
  }

  // Every typed word must be in the name, in any order. Names that start with the text come first.
  function search(items, q) {
    const text = String(q || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (!text) return items;
    const words = text.split(' ');
    const first = []; const rest = [];
    for (const it of items) if (words.every((w) => it.find.includes(w))) (it.find.startsWith(text) ? first : rest).push(it);
    return first.concat(rest);
  }

  function qty(v) {
    const n = Math.floor(Number(String(v ?? '').trim()));
    return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_QTY) : 0;
  }

  // Ticked items (k -> qty) against the list of today: what can be sent, and what fell out.
  function keep(cart, items) {
    const ok = new Set(items.filter((i) => i.a !== 'out').map((i) => i.k));
    const kept = {}; let gone = 0;
    for (const [k, n] of Object.entries(cart || {})) if (ok.has(k) && qty(n)) kept[k] = qty(n); else gone++;
    return { cart: kept, gone };
  }

  // Order lines in list order, with the total. total is null when prices are not shown or a line
  // has none (the server works it out the same way); known is the part that has a price.
  function order(cart, items, prices) {
    const lines = items.filter((i) => cart[i.k]).map((i) => {
      const rate = prices && prices[i.k] != null ? prices[i.k] : null;
      return { k: i.k, label: i.label, qty: cart[i.k], rate, sum: rate === null ? null : rate * cart[i.k] };
    });
    const noPrice = lines.filter((l) => l.sum === null).length;
    const known = lines.reduce((s, l) => s + (l.sum || 0), 0);
    return { lines, known, noPrice, total: prices && !noPrice ? known : null };
  }

  // Which rows of a long list are on the screen. Only these are drawn, so 5,000 products stay fast.
  function rowsInView(count, rowHeight, listTop, screenHeight, spare = 6) {
    const from = Math.max(0, Math.floor(-listTop / rowHeight) - spare);
    const to = Math.min(count, Math.ceil((screenHeight - listTop) / rowHeight) + spare);
    return { from: Math.min(from, count), to: Math.max(Math.min(from, count), to) };
  }

  const api = { codeFromQr, toItems, search, qty, keep, order, rowsInView, CODE, MAX_QTY, MAX_LINES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.DistMenu = api;
})();
