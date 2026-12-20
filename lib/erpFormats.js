// Billing-software file adapters: Marg ERP, ProfitMaker, generic distributor CSV.
// Pure logic (no database, no browser APIs). Same file runs in Node (tests) and the
// browser (globalThis.ErpFormats). Reads tables as arrays of arrays (from CSV or from
// SheetJS sheet_to_json(ws, { header: 1 })), maps them onto one Bharose master row
// shape, and writes rows back out in each software's import layout.
//
// IMPORTANT: the column names below are DRAFTS. They have not yet been checked against a
// real Marg or ProfitMaker export. Import is tolerant (many header spellings are accepted,
// see ALIASES), so small differences do not break it. Export headers should be confirmed
// against a real file from each software before chemists rely on them. Marg's own import
// lets the user map columns once ("Method"), so a differing header can be mapped there.
(function () {
  'use strict';

  const MAX_ROWS = 10000;
  const GST_RATES = [0, 5, 12, 18, 28];

  const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

  // ------------------------------------------------------------------ master schema
  // One internal row shape for every source. Money in rupees (number), dates ISO.
  const MASTER_FIELDS = [
    'sku_id', 'formulation_id', 'item_code', 'brand', 'company', 'salt', 'strength', 'dosage_form',
    'pack', 'pack_units', 'hsn', 'gst_pct', 'batch', 'expiry', 'mfg_date', 'mrp', 'ptr', 'pts', 'rate',
    'qty', 'free_qty', 'disc_pct', 'schedule', 'banned_flag', 'supplier', 'invoice_no', 'invoice_date',
  ];

  // Accepted header names, normalised (lower case, letters and digits only).
  const ALIASES = {
    sku_id: ['skuid'],
    formulation_id: ['formulationid'],
    pack_units: ['packunits', 'unitsperpack'],
    brand: ['itemname', 'item', 'product', 'productname', 'description', 'itemdescription', 'medicine', 'medicinename', 'brand', 'brandname', 'name', 'particulars', 'drug'],
    item_code: ['itemcode', 'code', 'productcode', 'icode', 'sku', 'skucode', 'itemid'],
    company: ['company', 'companyname', 'mfr', 'mfg', 'mfgr', 'manufacturer', 'comp', 'marketedby', 'make'],
    salt: ['salt', 'composition', 'generic', 'genericname', 'molecule', 'content', 'saltname'],
    strength: ['strength', 'power'],
    dosage_form: ['form', 'dosageform', 'itemtype', 'type'],
    pack: ['pack', 'packing', 'packsize', 'pkg', 'unit', 'uom', 'packunit'],
    hsn: ['hsn', 'hsncode', 'hsnsac', 'hsnsaccode'],
    gst_pct: ['gst', 'gstpct', 'gstper', 'gstrate', 'tax', 'taxpct', 'taxper', 'taxrate', 'igst', 'igstpct'],
    cgst_pct: ['cgst', 'cgstpct', 'cgstper'],
    sgst_pct: ['sgst', 'sgstpct', 'sgstper'],
    batch: ['batch', 'batchno', 'batchnumber', 'lot', 'lotno', 'bno'],
    expiry: ['exp', 'expiry', 'expirydate', 'expdate', 'expdt', 'expiry1'],
    mfg_date: ['mfgdate', 'mfgdt', 'mfd', 'manufacturingdate'],
    mrp: ['mrp', 'mrprs', 'maxretailprice', 'newmrp'],
    ptr: ['ptr', 'pricetoretailer', 'retailerrate', 'retailrate'],
    pts: ['pts', 'pricetostockist', 'stockistrate'],
    rate: ['rate', 'purchaserate', 'prate', 'purrate', 'netrate', 'cost', 'costrate', 'billrate', 'purchaseprice'],
    qty: ['qty', 'quantity', 'stock', 'closingstock', 'closing', 'closingqty', 'balance', 'stockqty', 'currentstock', 'billqty'],
    free_qty: ['free', 'freeqty', 'fqty', 'scheme', 'bonus', 'schemeqty'],
    disc_pct: ['disc', 'discount', 'discpct', 'discper', 'discountpct', 'discountper', 'cd', 'tradediscount'],
    schedule: ['schedule', 'sch', 'drugschedule', 'scheduletype', 'schedulecategory'],
    banned_flag: ['banned', 'bannedflag', 'isbanned'],
    supplier: ['supplier', 'suppliername', 'party', 'partyname', 'distributor', 'vendor', 'distributorname'],
    invoice_no: ['billno', 'invoiceno', 'invno', 'billnumber', 'invoicenumber', 'voucherno', 'vchno'],
    invoice_date: ['billdate', 'invoicedate', 'invdate', 'voucherdate', 'vchdate', 'date'],
  };

  // ------------------------------------------------------------------ software profiles
  // kinds: item_master (one row per medicine), stock (batch-wise stock), purchase (bill lines).
  // exportHeaders: [Header text, master field] in the order the import sheet uses.
  const PROFILES = {
    marg_erp: {
      label: 'Marg ERP',
      verified: false,
      expiryFormat: 'MM/YYYY',
      note: 'Marg: Transactions → Transaction Import (XLS/CSV). Map columns once in Marg ("Method"); headers here are drafts until checked with a real Marg export.',
      exportHeaders: {
        item_master: [['Item Name', 'brand'], ['Company', 'company'], ['Salt', 'salt'], ['Pack', 'pack'], ['HSN Code', 'hsn'], ['GST %', 'gst_pct'], ['MRP', 'mrp'], ['Rate', 'ptr'], ['Schedule', 'schedule'], ['Item Code', 'item_code']],
        stock: [['Item Name', 'brand'], ['Company', 'company'], ['Pack', 'pack'], ['Batch', 'batch'], ['Expiry', 'expiry'], ['Stock', 'qty'], ['MRP', 'mrp'], ['Rate', 'rate']],
        purchase: [['Supplier', 'supplier'], ['Bill No', 'invoice_no'], ['Bill Date', 'invoice_date'], ['Item Name', 'brand'], ['Company', 'company'], ['Pack', 'pack'], ['Batch', 'batch'], ['Expiry', 'expiry'], ['Qty', 'qty'], ['Free', 'free_qty'], ['Rate', 'rate'], ['MRP', 'mrp'], ['Disc %', 'disc_pct'], ['GST %', 'gst_pct'], ['HSN Code', 'hsn']],
      },
    },
    profitmaker: {
      label: 'ProfitMaker',
      verified: false,
      expiryFormat: 'MM/YYYY',
      note: 'ProfitMaker (Daxinsoft): Excel export of item list / batch stock, and purchase invoice import. Headers are drafts until checked with a real ProfitMaker export.',
      exportHeaders: {
        item_master: [['Product Name', 'brand'], ['Manufacturer', 'company'], ['Composition', 'salt'], ['Packing', 'pack'], ['HSN', 'hsn'], ['GST%', 'gst_pct'], ['MRP', 'mrp'], ['PTR', 'ptr'], ['Schedule', 'schedule'], ['Product Code', 'item_code']],
        stock: [['Product Name', 'brand'], ['Manufacturer', 'company'], ['Packing', 'pack'], ['Batch No', 'batch'], ['Exp Date', 'expiry'], ['Closing Stock', 'qty'], ['MRP', 'mrp'], ['Purchase Rate', 'rate']],
        purchase: [['Supplier Name', 'supplier'], ['Invoice No', 'invoice_no'], ['Invoice Date', 'invoice_date'], ['Product Name', 'brand'], ['Packing', 'pack'], ['Batch No', 'batch'], ['Exp Date', 'expiry'], ['Qty', 'qty'], ['Free Qty', 'free_qty'], ['Purchase Rate', 'rate'], ['MRP', 'mrp'], ['Discount %', 'disc_pct'], ['GST%', 'gst_pct'], ['HSN', 'hsn']],
      },
    },
    generic_distributor: {
      label: 'Distributor invoice (Excel/CSV)',
      verified: false,
      expiryFormat: 'MM/YYYY',
      note: 'Any distributor invoice or stock file exported as Excel/CSV (incl. files downloaded from ordering apps). Upload the file the chemist already has; no scraping.',
      exportHeaders: {
        item_master: [['Product', 'brand'], ['Company', 'company'], ['Pack', 'pack'], ['HSN', 'hsn'], ['GST %', 'gst_pct'], ['MRP', 'mrp'], ['PTR', 'ptr']],
        stock: [['Product', 'brand'], ['Pack', 'pack'], ['Batch', 'batch'], ['Expiry', 'expiry'], ['Qty', 'qty'], ['MRP', 'mrp'], ['PTR', 'ptr']],
        purchase: [['Invoice No', 'invoice_no'], ['Invoice Date', 'invoice_date'], ['Product', 'brand'], ['Pack', 'pack'], ['Batch', 'batch'], ['Expiry', 'expiry'], ['Qty', 'qty'], ['Free', 'free_qty'], ['PTR', 'ptr'], ['MRP', 'mrp'], ['Disc %', 'disc_pct'], ['GST %', 'gst_pct'], ['HSN', 'hsn']],
      },
    },
    bharose: {
      label: 'Bharose master',
      verified: true,
      expiryFormat: 'YYYY-MM-DD',
      note: 'The internal master format. Every field, ISO dates, rupees.',
      exportHeaders: {
        item_master: MASTER_FIELDS.map((f) => [f, f]),
        stock: MASTER_FIELDS.map((f) => [f, f]),
        purchase: MASTER_FIELDS.map((f) => [f, f]),
      },
    },
  };
  const KINDS = ['item_master', 'stock', 'purchase'];

  // ------------------------------------------------------------------ value parsers
  function parseNum(v) {
    if (v === undefined || v === null || v === '') return null;
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    const s = String(v).replace(/[₹,\s]|rs\.?/gi, '').replace(/%$/, '');
    if (s === '' || !/^-?\d*\.?\d+$/.test(s)) return null;
    return Number(s);
  }
  const money = (v) => { const n = parseNum(v); return n === null || n < 0 ? null : Math.round(n * 100) / 100; };
  const count = (v) => { const n = parseNum(v); return n === null || n < 0 ? null : n; };

  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  const pad = (n) => String(n).padStart(2, '0');
  const endOfMonth = (y, m) => `${y}-${pad(m)}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
  const year4 = (y) => (y < 100 ? 2000 + y : y);
  const validYm = (y, m) => m >= 1 && m <= 12 && y >= 1990 && y <= 2100;

  // Expiry / any date -> 'YYYY-MM-DD', or null. Month-only dates (MM/YY, Mon-YYYY) become the
  // last day of that month (pharmacy convention: "EXP 03/2027" means usable through March).
  // Excel serial numbers are accepted. Full dates are read day-first (Indian style).
  function parseDate(v) {
    if (v === undefined || v === null || v === '') return null;
    if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
    if (typeof v === 'number' || /^\d{5}(\.\d+)?$/.test(String(v).trim())) {
      const n = Number(v);
      if (n > 20000 && n < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000).toISOString().slice(0, 10);
      return null;
    }
    const s = clean(v).toLowerCase();
    let m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return validYm(+m[1], +m[2]) && +m[3] >= 1 && +m[3] <= 31 ? `${m[1]}-${pad(+m[2])}-${pad(+m[3])}` : null;
    if ((m = s.match(/^(\d{4})[-/](\d{1,2})$/))) return validYm(+m[1], +m[2]) ? endOfMonth(+m[1], +m[2]) : null;
    if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/))) {
      const d = +m[1]; const mo = +m[2]; const y = year4(+m[3]);
      return validYm(y, mo) && d >= 1 && d <= 31 ? `${y}-${pad(mo)}-${pad(d)}` : null;
    }
    if ((m = s.match(/^(\d{1,2})[-/.\s](\d{2}|\d{4})$/))) { const y = year4(+m[2]); return validYm(y, +m[1]) ? endOfMonth(y, +m[1]) : null; }
    if ((m = s.match(/^(?:(\d{1,2})[-/\s])?([a-z]{3})[a-z]*[-/.,'\s]*(\d{2}|\d{4})$/)) && MONTHS[m[2]]) {
      const y = year4(+m[3]); const mo = MONTHS[m[2]];
      if (!validYm(y, mo)) return null;
      return m[1] ? `${y}-${pad(mo)}-${pad(+m[1])}` : endOfMonth(y, mo);
    }
    return null;
  }

  // 'YYYY-MM-DD' -> text in a profile's format.
  function formatDate(iso, fmt) {
    if (!iso) return '';
    const [y, mo, d] = String(iso).slice(0, 10).split('-');
    if (fmt === 'MM/YYYY') return `${mo}/${y}`;
    if (fmt === 'MM/YY') return `${mo}/${y.slice(2)}`;
    if (fmt === 'DD/MM/YYYY') return `${d}/${mo}/${y}`;
    return `${y}-${mo}-${d}`;
  }

  // Pack text -> number of countable units (tablets, capsules) per pack, or null when the pack
  // is a volume/weight (100 ml, 15 g) or unreadable. "1x10" -> 10, "10x10" -> 100, "15's" -> 15.
  function packUnits(pack) {
    const s = clean(pack).toLowerCase();
    if (!s) return null;
    if (/\d\s*(ml|l|ltr|gm|g|kg|mg|mcg)\b/.test(s)) return null;
    let m;
    if ((m = s.match(/(\d+)\s*[x*×]\s*(\d+)/))) return +m[1] * +m[2];
    if ((m = s.match(/(\d+)/))) return +m[1] > 0 ? +m[1] : null;
    return null;
  }

  // GST: one column, or CGST + SGST halves. Returns a standard rate or the raw number.
  function gstFrom(gst, cgst, sgst) {
    const g = parseNum(gst);
    if (g !== null) return g;
    const c = parseNum(cgst); const s = parseNum(sgst);
    if (c !== null && s !== null) return c + s;
    return null;
  }

  function normSchedule(v) {
    const s = clean(v).toUpperCase().replace(/^SCH(EDULE)?\.?\s*/, '');
    if (!s) return '';
    if (/NDPS|NARCOTIC/.test(s)) return 'NDPS';
    if (/^H\s*-?\s*1$|^H1$/.test(s)) return 'H1';
    if (/^[HXGC]$/.test(s)) return s;
    return s.slice(0, 10);
  }
  const yes = (v) => /^(y|yes|true|1|banned)$/i.test(clean(v));

  // ------------------------------------------------------------------ name splitting
  const FORMS = {
    tablet: ['tab', 'tabs', 'tablet', 'tablets', 'tb'],
    capsule: ['cap', 'caps', 'capsule', 'capsules'],
    syrup: ['syp', 'syr', 'syrup'],
    suspension: ['susp', 'suspension'],
    injection: ['inj', 'injection', 'vial', 'amp'],
    cream: ['cream', 'crm'],
    ointment: ['oint', 'ointment'],
    gel: ['gel'],
    drops: ['drop', 'drops', 'drp'],
    lotion: ['lotion', 'lot'],
    powder: ['powder', 'pwd', 'sachet'],
    inhaler: ['inhaler', 'rotacap', 'respule', 'respules'],
  };
  const FORM_OF = {}; for (const [f, list] of Object.entries(FORMS)) for (const w of list) FORM_OF[w] = f;
  function normForm(v) { const w = norm(v); return FORM_OF[w] || (FORMS[w] ? w : w); }

  // "DOLO 650 TAB 15'S" -> { brand: 'DOLO', strength: '650', form: 'tablet' }. Used only when the
  // file has no separate strength/form columns. Variant words (SR, XR, DSR, LS, CV, MD, Plus,
  // Forte, D3...) stay part of the brand, so "Pan D" and "Pan 40" never collapse together.
  function splitName(name) {
    const words = clean(name).split(' ');
    let form = ''; let strength = '';
    const keep = [];
    for (const w of words) {
      const lw = norm(w);
      if (!form && FORM_OF[lw]) { form = FORM_OF[lw]; continue; }
      if (/^\d+'?s$/i.test(w)) continue; // pack like 15's
      if (!strength && /^\d+(\.\d+)?(mg|mcg|g|gm|iu|ml|%)?$/i.test(w)) { strength = lw.replace(/gm$/, 'g'); continue; }
      keep.push(w);
    }
    return { brand: keep.join(' '), strength, form };
  }

  // ------------------------------------------------------------------ reading a file
  // Finds the header row (it may sit under title rows) and each field's column.
  function findColumns(table) {
    const rows = (table || []).map((r) => (Array.isArray(r) ? r : []));
    for (let h = 0; h < Math.min(rows.length, 20); h++) {
      const headers = rows[h].map((x) => norm(x));
      const map = {}; const used = new Set();
      for (const [field, names] of Object.entries(ALIASES)) {
        for (const n of names) { // alias order = preference
          const at = headers.findIndex((x, i) => x && x === n && !used.has(i));
          if (at >= 0) { map[field] = at; used.add(at); break; }
        }
      }
      if (map.brand !== undefined && Object.keys(map).length >= 2) {
        const unmapped = rows[h].map((x, i) => (clean(x) && !used.has(i) ? clean(x) : null)).filter(Boolean);
        return { headerRow: h, map, rows, unmapped };
      }
    }
    return { headerRow: -1, map: {}, rows, unmapped: [], error: 'no_item_name_column' };
  }

  // Table -> { rows: master rows, errors, warnings, duplicates, unmapped, profile, kind }.
  // `today` (YYYY-MM-DD) is only used to warn about expired batches.
  function importTable(table, { profile = 'generic_distributor', kind = 'purchase', today = null } = {}) {
    if (!PROFILES[profile]) throw new Error(`unknown_profile:${profile}`);
    if (!KINDS.includes(kind)) throw new Error(`unknown_kind:${kind}`);
    const found = findColumns(table);
    const out = { rows: [], errors: [], warnings: [], duplicates: [], unmapped: found.unmapped, profile, kind, verified: PROFILES[profile].verified };
    if (found.headerRow < 0) { out.errors.push({ line: 0, message: 'no_item_name_column' }); return out; }
    const { map, rows, headerRow } = found;
    const seen = new Map(); let counted = 0;
    for (let i = headerRow + 1; i < rows.length; i++) {
      const r = rows[i]; const line = i + 1;
      if (!r.some((x) => clean(x) !== '')) continue;
      const raw = (f) => (map[f] !== undefined ? r[map[f]] : undefined);
      const txt = (f) => clean(raw(f));
      const name = txt('brand');
      if (!name) { out.errors.push({ line, message: 'no_item_name' }); continue; }
      if (/^(total|grand ?total|sub ?total|net ?amount)\b/i.test(name)) continue; // footer lines
      if (++counted > MAX_ROWS) { out.errors.push({ line, message: 'too_many_rows' }); break; }
      const split = splitName(name);
      const row = {
        item_code: txt('item_code'),
        brand: name,
        company: txt('company'),
        salt: txt('salt'),
        strength: txt('strength') || split.strength,
        dosage_form: txt('dosage_form') ? normForm(txt('dosage_form')) : split.form,
        pack: txt('pack'),
        pack_units: count(raw('pack_units')) ?? packUnits(txt('pack')),
        hsn: txt('hsn').replace(/\.0+$/, ''),
        gst_pct: gstFrom(raw('gst_pct'), raw('cgst_pct'), raw('sgst_pct')),
        batch: txt('batch').toUpperCase(),
        expiry: parseDate(raw('expiry')),
        mfg_date: parseDate(raw('mfg_date')),
        mrp: money(raw('mrp')),
        ptr: money(raw('ptr')),
        pts: money(raw('pts')),
        rate: money(raw('rate')),
        qty: count(raw('qty')),
        free_qty: count(raw('free_qty')),
        disc_pct: parseNum(raw('disc_pct')),
        schedule: normSchedule(raw('schedule')),
        banned_flag: map.banned_flag !== undefined ? yes(raw('banned_flag')) : false,
        supplier: txt('supplier'),
        invoice_no: txt('invoice_no'),
        invoice_date: parseDate(raw('invoice_date')),
        sku_id: txt('sku_id') || null,
        formulation_id: txt('formulation_id') || null,
        line,
      };
      const w = (message) => out.warnings.push({ line, message });
      if (map.expiry !== undefined && txt('expiry') && !row.expiry) w('expiry_unreadable');
      if (row.expiry && today && row.expiry < today) w('expired');
      if (row.gst_pct !== null && !GST_RATES.includes(row.gst_pct)) w('gst_not_standard');
      const cost = row.rate ?? row.ptr;
      if (row.mrp !== null && cost !== null && cost > row.mrp) w('rate_above_mrp');
      if (kind !== 'item_master' && !row.batch) w('no_batch');
      if (kind !== 'item_master' && map.expiry !== undefined && !row.expiry && !txt('expiry')) w('no_expiry');
      if (!row.pack) w('no_pack');
      if (row.banned_flag) w('banned_item');
      const key = [norm(row.brand), norm(row.pack), row.batch, kind === 'purchase' ? row.invoice_no : ''].join('|');
      if (seen.has(key)) { out.duplicates.push({ line, of: seen.get(key), brand: row.brand }); continue; }
      seen.set(key, line);
      out.rows.push(row);
    }
    return out;
  }

  // ------------------------------------------------------------------ writing a file
  // Master rows -> array of arrays (first row = headers) in a software's import layout.
  function exportRows(rows, { profile = 'marg_erp', kind = 'purchase' } = {}) {
    const p = PROFILES[profile];
    if (!p) throw new Error(`unknown_profile:${profile}`);
    const cols = p.exportHeaders[kind];
    if (!cols) throw new Error(`unknown_kind:${kind}`);
    const out = [cols.map(([h]) => h)];
    for (const r of rows || []) {
      out.push(cols.map(([, f]) => {
        const v = r[f];
        if (v === null || v === undefined) return '';
        if (f === 'expiry' || f === 'mfg_date' || f === 'invoice_date') return formatDate(v, f === 'invoice_date' && p.expiryFormat !== 'YYYY-MM-DD' ? 'DD/MM/YYYY' : p.expiryFormat);
        if (f === 'banned_flag') return v ? 'Y' : '';
        return v;
      }));
    }
    return out;
  }

  // Array of arrays -> CSV text (quotes where needed, CRLF for Excel on Windows).
  function toCsv(table) {
    return (table || []).map((r) => r.map((v) => {
      const s = String(v ?? '');
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }).join(',')).join('\r\n') + '\r\n';
  }

  // ------------------------------------------------------------------ SKU matching
  // A medicine is identified by brand + strength + form + pack units. Never by brand alone:
  // "Pan 40" and "Pan D", or Dolo 650 15's and Dolo 650 10's, are different SKUs.
  function matchKey(x) {
    const s = splitName(x.brand || '');
    const brand = norm(s.brand || x.brand);
    const strength = norm(x.strength || s.strength).replace(/mg$/, '');
    const form = normForm(x.dosage_form || s.form || '');
    const units = x.pack_units ?? packUnits(x.pack);
    return [brand, strength, form, units ?? ''].join('|');
  }
  // What the shop's file called it: remembered per shop once a pharmacist confirms the match.
  function aliasKey(row) { return [norm(row.brand), norm(row.pack)].join('|'); }

  // row: an imported master row. catalog: [{ sku_id, brand, strength, dosage_form, pack, pack_units }].
  // aliases: { [aliasKey]: sku_id } for this shop.
  // -> { status: 'alias' | 'exact' | 'confirm' | 'new', sku_id, candidates }
  //    'alias' / 'exact' may be applied automatically; 'confirm' must be shown to the pharmacist.
  function matchSku(row, catalog, aliases = {}) {
    const ak = aliasKey(row);
    if (aliases[ak]) return { status: 'alias', sku_id: aliases[ak], candidates: [] };
    const key = matchKey(row);
    const [b, s, f, u] = key.split('|');
    const exact = (catalog || []).filter((c) => matchKey(c) === key);
    if (exact.length === 1 && b && (s || f) && u) return { status: 'exact', sku_id: exact[0].sku_id, candidates: [] };
    // Candidates: same brand stem; ranked by how many of strength / form / pack agree.
    const scored = [];
    for (const c of catalog || []) {
      const [cb, cs, cf, cu] = matchKey(c).split('|');
      if (!cb || !b) continue;
      if (s && cs && s !== cs) continue; // a different strength is never a candidate
      // A prefix ("pan" vs "pand") is only close enough when both strengths are known and equal:
      // a variant letter (D, DSR, LS, CV, Plus) makes a different medicine.
      if (cb !== b && !((cb.startsWith(b) || b.startsWith(cb)) && s && s === cs)) continue;
      let score = cb === b ? 3 : 1;
      if (s && s === cs) score += 3;
      if (f && f === cf) score += 2;
      if (u && String(u) === String(cu)) score += 2;
      scored.push({ sku_id: c.sku_id, brand: c.brand, strength: c.strength || '', pack: c.pack || '', score });
    }
    scored.sort((x, y) => y.score - x.score);
    return { status: scored.length ? 'confirm' : 'new', sku_id: null, candidates: scored.slice(0, 5) };
  }
  // After the pharmacist picks: returns a new alias map (does not mutate).
  function rememberAlias(aliases, row, skuId) { return { ...(aliases || {}), [aliasKey(row)]: skuId }; }

  // ------------------------------------------------------------------ templates
  // Empty import sheet (headers + one example line) for a profile and kind.
  const EXAMPLE = {
    sku_id: '', formulation_id: '', item_code: 'EX001', brand: 'EXAMPLE PARACETAMOL 650 TAB', company: 'Example Pharma', salt: 'Paracetamol 650mg',
    strength: '650mg', dosage_form: 'tablet', pack: '1x15', pack_units: 15, hsn: '30049099', gst_pct: 5, batch: 'EXB001', expiry: '2028-03-31',
    mfg_date: '2026-04-30', mrp: 30.0, ptr: 21.43, pts: 19.29, rate: 21.43, qty: 10, free_qty: 1, disc_pct: 0, schedule: '', banned_flag: false,
    supplier: 'Example Distributors', invoice_no: 'EX/0001', invoice_date: '2026-12-20',
  };
  function template(profile, kind) { return exportRows([EXAMPLE], { profile, kind }); }

  const api = {
    MASTER_FIELDS, ALIASES, PROFILES, KINDS, GST_RATES, MAX_ROWS,
    parseNum, parseDate, formatDate, packUnits, normSchedule, splitName, findColumns, importTable,
    exportRows, toCsv, matchKey, aliasKey, matchSku, rememberAlias, template,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.ErpFormats = api;
})();
