// Distributor daily stock list: pure logic (no database, no browser APIs).
// A distributor shares a file (Excel, CSV or structured data) once a day. This turns the
// file's rows into clean items, drops duplicates, and says how old the list is.
// Same file runs in Node (tests) and the browser (globalThis.DistStock).
(function () {
  'use strict';

  const MAX_ROWS = 5000;
  const STALE_DAYS = 2; // a list older than this is shown as outdated
  // Accepted header names (normalised: lower case, letters and digits only).
  const ALIASES = {
    name: ['product', 'productname', 'item', 'itemname', 'medicine', 'medicinename', 'brand', 'brandname', 'name', 'description', 'drug'],
    strength: ['strength', 'power', 'dose', 'mg'],
    pack: ['pack', 'packing', 'packsize', 'pkg', 'package', 'unit'],
    batch: ['batch', 'batchno', 'batchnumber', 'lot', 'lotno'],
    qty: ['qty', 'quantity', 'stock', 'available', 'availableqty', 'availability', 'balance', 'closing', 'closingqty', 'closingstock', 'stockonhand', 'units', 'stockqty'],
    status: ['status', 'stockstatus', 'availabilitystatus', 'remarks'],
    rate: ['rate', 'price', 'ptr', 'pts', 'netrate'], // private: never shown to chemists (MRP is public, not read)
  };

  const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

  // CSV text -> array of rows. Handles quotes, CRLF, a BOM, and ; or tab separators.
  function parseCsv(text) {
    let src = String(text ?? '');
    if (src.charCodeAt(0) === 0xfeff) src = src.slice(1);
    const firstLine = src.split(/\r?\n/, 1)[0] || '';
    const counts = { ',': 0, ';': 0, '\t': 0 };
    let inQ = false;
    for (const ch of firstLine) { if (ch === '"') inQ = !inQ; else if (!inQ && ch in counts) counts[ch]++; }
    const sep = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
    const rows = []; let row = []; let cell = ''; let q = false;
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (q) {
        if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
      } else if (c === '"') q = true;
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && src[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  // Excel or CSV table (array of arrays, as read from a sheet) -> the header row and
  // its column positions. The header may sit a few rows down (titles above it).
  function findColumns(table) {
    const rows = (table || []).map((r) => (Array.isArray(r) ? r : []));
    for (let h = 0; h < Math.min(rows.length, 15); h++) {
      const headers = rows[h].map((x) => norm(x));
      const map = {};
      for (const [field, names] of Object.entries(ALIASES)) {
        const at = headers.findIndex((x) => x && names.includes(x));
        if (at >= 0) map[field] = at;
      }
      if (map.name !== undefined) return { headerRow: h, map, rows };
    }
    return { headerRow: -1, map: {}, rows, error: 'no_name_column' };
  }

  // 'in' | 'low' | 'out' | 'unknown', from a quantity and/or a status word.
  function availability(qty, status) {
    const s = norm(status);
    if (qty !== null && qty !== undefined) {
      if (qty <= 0) return 'out';
      if (/low|few|limited|short/.test(s)) return 'low';
      return 'in';
    }
    if (/out|nil|notavail|nostock|finished|over|zero/.test(s)) return 'out';
    if (/low|few|limited|short/.test(s)) return 'low';
    if (/avail|instock|yes|ok|in|have/.test(s)) return 'in';
    return 'unknown';
  }

  function parseQty(v) {
    if (v === undefined || v === null || v === '') return null;
    const n = Number(String(v).replace(/[,\s]/g, ''));
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
  }
  // Rupees (text or number) -> paise, or null.
  function parseRatePaise(v) {
    if (v === undefined || v === null || v === '') return null;
    const n = Number(String(v).replace(/[₹,\s]/g, ''));
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
  }

  // The identity of a line: same medicine, strength, pack and batch = same line.
  // Different batches of one medicine are separate lines (summed for chemists, see aggregateByProduct).
  function skuKey(name, strength, pack, batch) {
    return [name, strength, pack, batch].map(norm).join('|');
  }

  // Lines (one per batch) -> one line per medicine for the chemist view. Mirrors the SQL
  // function chemist_distributor_stock: no quantity, no batch; the best batch wins
  // (in > low > out > unknown).
  const RANK = { in: 3, low: 2, out: 1, unknown: 0 };
  function aggregateByProduct(lines) {
    const byKey = new Map();
    for (const l of lines) {
      const k = [l.name, l.strength, l.pack].map(norm).join('|');
      if (!byKey.has(k)) byKey.set(k, { name: l.name, strength: l.strength || '', pack: l.pack || '', availability: 'unknown', batches: 0 });
      const g = byKey.get(k);
      g.batches++;
      const a = l.availability || availability(l.qty ?? null, '');
      if (RANK[a] > RANK[g.availability]) g.availability = a;
    }
    return [...byKey.values()];
  }

  // Table -> { items, errors, duplicates, totals }. Items are clean and unique by sku_key.
  // A duplicate keeps the first line and is reported with its line number.
  function toItems(table) {
    const found = findColumns(table);
    if (found.headerRow < 0) return { items: [], errors: [{ line: 0, message: 'no_name_column' }], duplicates: [], totals: zero() };
    const { map, rows, headerRow } = found;
    const items = []; const errors = []; const duplicates = []; const seen = new Map();
    let counted = 0;
    for (let i = headerRow + 1; i < rows.length; i++) {
      const r = rows[i];
      const line = i + 1;
      if (!r.some((x) => clean(x) !== '')) continue; // blank line
      counted++;
      if (counted > MAX_ROWS) { errors.push({ line, message: 'too_many_rows' }); break; }
      const get = (f) => (map[f] !== undefined ? clean(r[map[f]]) : '');
      const name = get('name');
      if (!name) { errors.push({ line, message: 'no_name' }); continue; }
      const strength = get('strength');
      const pack = get('pack');
      const qty = parseQty(map.qty !== undefined ? r[map.qty] : undefined);
      const status = get('status');
      const batch = get('batch');
      const key = skuKey(name, strength, pack, batch);
      if (seen.has(key)) { duplicates.push({ line, of: seen.get(key), name }); continue; }
      seen.set(key, line);
      items.push({
        name, strength, pack, batch, qty,
        availability: availability(qty, status),
        rate_paise: map.rate !== undefined ? parseRatePaise(r[map.rate]) : null,
        sku_key: key,
        line,
      });
    }
    return { items, errors, duplicates, totals: summarise(items) };
  }

  function zero() { return { lines: 0, in: 0, low: 0, out: 0, unknown: 0 }; }
  function summarise(items) {
    const t = zero(); t.lines = items.length;
    for (const it of items) t[it.availability]++;
    return t;
  }

  // Is a list dated `asOf` (YYYY-MM-DD) outdated today? Dates are shop-local (IST).
  function istToday(now = Date.now()) { return new Date(now + 5.5 * 3600000).toISOString().slice(0, 10); }
  function daysBetween(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 86400000); }
  function freshness(asOf, now = Date.now()) {
    const age = daysBetween(asOf, istToday(now));
    if (!Number.isFinite(age)) return { outdated: true, ageDays: null, label: 'unknown' };
    if (age < 0) return { outdated: false, ageDays: 0, label: 'today' };
    return { outdated: age > STALE_DAYS - 1, ageDays: age, label: age === 0 ? 'today' : age === 1 ? 'yesterday' : `${age}d` };
  }

  const api = { parseCsv, findColumns, toItems, availability, parseQty, parseRatePaise, skuKey, aggregateByProduct, summarise, freshness, istToday, MAX_ROWS, STALE_DAYS, ALIASES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.DistStock = api;
})();
