// =====================================================================
// lib/billService.js — bill pipeline shared by WhatsApp and the web app.
//   photo -> Gemini -> sanitise -> match_bill_item (catalog gate)
//   -> auto lines applied to stock, unclear lines held for staff
//   -> staff replies (2A, 2 dolo, 2Q10, 2N, 2X, UNDO) resolve them
//   -> every staff choice teaches an alias (used after 2 confirmations)
// =====================================================================

'use strict';

const crypto = require('crypto');
const rules = require('./billRules');
const { readBillWithGemini, BillReadError } = require('./geminiBill');

const DUPLICATE_WINDOW_DAYS = 30;
const UNDO_WINDOW_HOURS = 24;
const MATCH_CONCURRENCY = 8;
const APPLICABLE_STATUSES = ['auto_matched', 'resolved', 'created', 'needs_quantity'];

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

function lineRawText(line) {
  return [line.raw_name, line.strength].filter(Boolean).join(' ').slice(0, 120);
}

function toNumberOrNull(v) {
  return v === null || v === undefined ? null : Number(v);
}

function createBillService({ supabase, geminiApiKey }) {
  if (!supabase) throw new Error('createBillService: supabase client is required');
  if (!geminiApiKey) throw new Error('createBillService: GEMINI_API_KEY is required');

  async function run(query) {
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return data;
  }

  async function rpc(name, args) {
    const { data, error } = await supabase.rpc(name, args);
    if (error) throw new Error(`${name}: ${error.message}`);
    return data;
  }

  async function getBill(billId) {
    return run(supabase.from('bill_scans').select('*').eq('id', billId).single());
  }

  async function loadLines(billId) {
    const rows = await run(supabase.from('bill_scan_lines').select('*').eq('bill_id', billId).order('line_no'));
    return rows.map((l) => ({
      ...l,
      quantity: toNumberOrNull(l.quantity),
      free_quantity: toNumberOrNull(l.free_quantity),
      mrp: toNumberOrNull(l.mrp),
      units: toNumberOrNull(l.units),
      ai_confidence: Number(l.ai_confidence),
      candidates: Array.isArray(l.candidates) ? l.candidates : [],
    }));
  }

  async function loadSkus(ids) {
    const unique = [...new Set(ids.filter(Boolean))];
    if (!unique.length) return new Map();
    const rows = await run(
      supabase
        .from('medicine_master')
        .select('id, brand_name, salt_composition, dosage_form, pack_size, pack_label, mrp')
        .in('id', unique),
    );
    return new Map(rows.map((r) => [r.id, { ...r, sku_id: r.id, pack_size: Number(r.pack_size), mrp: Number(r.mrp) }]));
  }

  async function updateLine(lineId, patch) {
    await run(supabase.from('bill_scan_lines').update(patch).eq('id', lineId));
  }

  /** Apply every line that has a confirmed SKU and a quantity. */
  async function applyReady(bill) {
    if (!bill.bill_type || bill.status === 'undone') return;
    const lines = await loadLines(bill.id);
    const ready = lines.filter((l) => !l.applied && l.confirmed_sku_id && APPLICABLE_STATUSES.includes(l.status));
    const skus = await loadSkus(ready.map((l) => l.confirmed_sku_id));

    for (const line of ready) {
      const sku = skus.get(line.confirmed_sku_id);
      if (!sku) continue;
      const units = line.units !== null ? line.units : rules.toStockUnits(line, sku, bill.bill_type);
      if (units === null) {
        if (line.status !== 'needs_quantity') {
          await updateLine(line.id, { status: 'needs_quantity', route_reason: 'quantity unreadable' });
        }
        continue;
      }
      await updateLine(line.id, {
        units,
        status: line.status === 'needs_quantity' ? 'resolved' : line.status,
      });
      await rpc('apply_bill_line', { p_line_id: line.id });
    }
  }

  async function refreshStatus(billId) {
    const bill = await getBill(billId);
    if (bill.status === 'undone' || bill.status === 'awaiting_type') return bill;
    const lines = await loadLines(billId);
    const status = lines.some((l) => rules.PENDING_STATUSES.includes(l.status)) ? 'pending' : 'applied';
    return run(
      supabase.from('bill_scans').update({ status, updated_at: new Date().toISOString() }).eq('id', billId).select('*').single(),
    );
  }

  async function summaryText(billId) {
    const bill = await getBill(billId);
    const lines = await loadLines(billId);
    const skus = await loadSkus(lines.map((l) => l.confirmed_sku_id));
    return rules.formatBillSummary(bill, lines, skus);
  }

  async function pendingText(billId) {
    const bill = await getBill(billId);
    const lines = await loadLines(billId);
    const pending = lines.filter((l) => rules.PENDING_STATUSES.includes(l.status));
    if (!pending.length) return '🎉 Bill complete. Reply *UNDO* to reverse it.';
    return [`⚠️ Still waiting (${pending.length}):`, ...pending.map((l) => rules.formatPendingLine(l, bill.bill_type))].join('\n');
  }

  async function latestBill(chatKey, statuses, sinceHours) {
    let query = supabase
      .from('bill_scans')
      .select('*')
      .eq('chat_key', chatKey)
      .in('status', statuses)
      .order('created_at', { ascending: false })
      .limit(1);
    if (sinceHours) query = query.gte('created_at', new Date(Date.now() - sinceHours * 3600 * 1000).toISOString());
    const rows = await run(query);
    return rows[0] || null;
  }

  // -------------------------------------------------------------------
  // New bill
  // -------------------------------------------------------------------
  async function processBill({ source, chatKey, base64, mimeType, caption }) {
    const imageHash = crypto.createHash('sha256').update(base64).digest('hex');
    const since = new Date(Date.now() - DUPLICATE_WINDOW_DAYS * 86400 * 1000).toISOString();
    const dup = await run(
      supabase
        .from('bill_scans')
        .select('id, created_at')
        .eq('image_hash', imageHash)
        .neq('status', 'undone')
        .gte('created_at', since)
        .limit(1),
    );
    if (dup.length) {
      const when = new Date(dup[0].created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
      return {
        billId: dup[0].id,
        duplicate: true,
        reply: `⚠️ This exact photo was already processed on ${when}. Stock was NOT changed again.`,
      };
    }

    const raw = await readBillWithGemini(base64, mimeType, geminiApiKey);
    const parsed = rules.sanitizeBill(raw);
    if (!parsed.is_bill || parsed.lines.length === 0) {
      return {
        billId: null,
        reply: '❌ This does not look like a pharmacy bill, or nothing was readable. Send a flat, well-lit photo of one bill.',
      };
    }

    const billType = rules.billTypeFromCaption(caption) || parsed.bill_type;
    const bill = await run(
      supabase
        .from('bill_scans')
        .insert({
          source,
          chat_key: chatKey,
          image_hash: imageHash,
          bill_type: billType,
          status: billType ? 'pending' : 'awaiting_type',
          supplier_name: parsed.supplier_name,
          invoice_number: parsed.invoice_number,
          bill_date: parsed.bill_date,
          bill_total: parsed.bill_total,
          line_count: parsed.lines.length,
        })
        .select('*')
        .single(),
    );

    const candidateLists = await mapLimit(parsed.lines, MATCH_CONCURRENCY, (line) =>
      rpc('match_bill_item', { drug_name: line.raw_name, strength: line.strength, match_limit: rules.CANDIDATE_LIMIT }),
    );

    const rows = parsed.lines.map((line, i) => {
      const routed = rules.routeBillLine(line, rules.normalizeCandidates(candidateLists[i]));
      return {
        bill_id: bill.id,
        line_no: i + 1,
        raw_name: line.raw_name,
        strength: line.strength,
        dosage_form: line.dosage_form,
        pack_size: line.pack_size,
        quantity: line.quantity,
        quantity_unit: line.quantity_unit,
        free_quantity: line.free_quantity,
        mrp: line.mrp,
        batch: line.batch,
        expiry: line.expiry,
        ai_confidence: line.ai_confidence,
        status: routed.status,
        route_reason: routed.route_reason,
        candidates: routed.candidates,
        confirmed_sku_id: routed.confirmed_sku_id,
      };
    });
    await run(supabase.from('bill_scan_lines').insert(rows));

    await applyReady(bill);
    await refreshStatus(bill.id);
    let reply = await summaryText(bill.id);
    if (parsed.truncated) reply += '\n\n⚠️ Very long bill: only the first 60 lines were read.';
    return { billId: bill.id, reply };
  }

  // -------------------------------------------------------------------
  // Staff replies
  // -------------------------------------------------------------------
  async function handleCommand(chatKey, text) {
    const cmd = rules.parseCommand(text);
    if (!cmd) return null;

    if (cmd.type === 'help') return rules.HELP_TEXT;
    if (cmd.type === 'link') return rules.linkText(cmd.target, process.env.APP_URL || rules.APP_URL);

    if (cmd.type === 'undo') {
      const bill = await latestBill(chatKey, ['awaiting_type', 'pending', 'applied'], UNDO_WINDOW_HOURS);
      if (!bill) return `Nothing to undo from the last ${UNDO_WINDOW_HOURS} hours.`;
      const moves = await rpc('undo_bill', { p_bill_id: bill.id });
      return `↩️ Bill undone: ${moves} stock change${moves === 1 ? '' : 's'} reversed. You can now send the photo again.`;
    }

    if (cmd.type === 'pending') {
      const bill = await latestBill(chatKey, ['awaiting_type', 'pending']);
      return bill ? summaryText(bill.id) : '✅ No bill is waiting for you.';
    }

    if (cmd.type === 'set_type') {
      const bill = await latestBill(chatKey, ['awaiting_type']);
      if (!bill) return 'No bill is waiting for SALE / PURCHASE.';
      const updated = await run(
        supabase
          .from('bill_scans')
          .update({ bill_type: cmd.billType, status: 'pending', updated_at: new Date().toISOString() })
          .eq('id', bill.id)
          .select('*')
          .single(),
      );
      await applyReady(updated);
      await refreshStatus(bill.id);
      return summaryText(bill.id);
    }

    // Line commands act on the newest bill that still needs help.
    const bill = await latestBill(chatKey, ['awaiting_type', 'pending']);
    if (!bill) return '✅ No bill is waiting for you. Send a bill photo.';
    if (bill.status === 'awaiting_type') return 'First tell me the bill type: reply *S* (sale) or *P* (purchase).';

    const lines = await loadLines(bill.id);
    const line = lines.find((l) => l.line_no === cmd.lineNo);
    if (!line) return `Line ${cmd.lineNo} not found. This bill has ${lines.length} lines.`;
    if (line.applied || !rules.PENDING_STATUSES.includes(line.status)) {
      return `Line ${cmd.lineNo} is already done. Reply *UNDO* to reverse the whole bill.`;
    }

    if (cmd.type === 'choose') {
      const choice = line.candidates[cmd.option];
      if (!choice) return `Line ${cmd.lineNo} has no option ${'ABC'[cmd.option]}. Reply *${cmd.lineNo} <name>* to search.`;
      await updateLine(line.id, { confirmed_sku_id: choice.sku_id, status: 'resolved', route_reason: 'chosen by staff' });
      await rpc('confirm_alias', { p_raw_text: lineRawText(line), p_sku_id: choice.sku_id, p_source: 'bill' });
      await applyReady(bill);
      await refreshStatus(bill.id);
      return `✅ Line ${cmd.lineNo} → ${choice.brand_name}\n\n${await pendingText(bill.id)}`;
    }

    if (cmd.type === 'skip') {
      await updateLine(line.id, { status: 'skipped', route_reason: 'skipped by staff' });
      await refreshStatus(bill.id);
      return `⏭️ Line ${cmd.lineNo} skipped.\n\n${await pendingText(bill.id)}`;
    }

    if (cmd.type === 'new') {
      if (bill.bill_type !== 'purchase') {
        return `New products can only be added from PURCHASE bills. Reply *${cmd.lineNo} <name>* to search instead.`;
      }
      const skuId = await rpc('create_sku_from_line', { p_line_id: line.id });
      await updateLine(line.id, { confirmed_sku_id: skuId, status: 'created', route_reason: 'new product' });
      await applyReady(bill);
      await refreshStatus(bill.id);
      return `🆕 Line ${cmd.lineNo} added to catalog as "${lineRawText(line)}".\n\n${await pendingText(bill.id)}`;
    }

    if (cmd.type === 'quantity') {
      const patch = { units: cmd.quantity };
      if (line.confirmed_sku_id) patch.status = 'resolved';
      await updateLine(line.id, patch);
      if (line.confirmed_sku_id) {
        await applyReady(bill);
        await refreshStatus(bill.id);
        return `✅ Line ${cmd.lineNo} quantity set to ${cmd.quantity}.\n\n${await pendingText(bill.id)}`;
      }
      return `Quantity for line ${cmd.lineNo} set to ${cmd.quantity}. Now pick the product.\n\n${await pendingText(bill.id)}`;
    }

    if (cmd.type === 'search') {
      const found = rules.normalizeCandidates(
        await rpc('search_medicine_sku', { search_text: cmd.query, result_limit: rules.CANDIDATE_LIMIT }),
      );
      if (!found.length) {
        return `No product found for "${cmd.query}". Try another spelling${
          bill.bill_type === 'purchase' ? `, or *${cmd.lineNo}N* to add it as new` : ''
        }, or *${cmd.lineNo}X* to skip.`;
      }
      await updateLine(line.id, { candidates: found, status: 'needs_review', route_reason: `search "${cmd.query}"` });
      const updated = { ...line, candidates: found, status: 'needs_review' };
      return `🔎 Results for line ${cmd.lineNo}:\n${rules.formatPendingLine(updated, bill.bill_type)}`;
    }

    return null;
  }

  async function topSellers(limit = 20) {
    return run(supabase.from('sku_sales_30d').select('*').order('units_sold', { ascending: false }).limit(limit));
  }

  return { processBill, handleCommand, topSellers };
}

module.exports = { createBillService, BillReadError };
