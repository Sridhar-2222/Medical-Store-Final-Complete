// =====================================================================
// supabase/functions/extract-purchase-bill/index.ts
//
// Distributor purchase bill (photo or PDF) -> Gemini 2.5 Flash structured JSON
// -> each line matched to medicine_master (match_medicine_sku) -> saved on the
// shop_photos row (ai_items) for the pharmacist to check and put into stock.
//
// Secrets: GEMINI_API_KEY (required); SUPABASE_URL / SUPABASE_ANON_KEY (automatic).
// Request : POST { "photo_id": "<shop_photos.id>" }, Authorization: Bearer <user token>
//           Read with the caller's own rights; the shop must be operating.
// Response: 200 { supplier, invoice, lines[], totals, warnings[] }
// Nothing is written to stock here: the app saves stock only after the user checks it.
// =====================================================================

import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding@1/base64";

const GEMINI_MODEL = "gemini-2.5-flash";
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
const GEMINI_TIMEOUT_MS = 45_000;
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_LINES = 80;
const AUTO_MATCH_MIN_SIMILARITY = 0.85;
const REVIEW_MIN_SIMILARITY = 0.5;
const AMBIGUITY_GAP = 0.05;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const SYSTEM_INSTRUCTION = `You read one Indian pharmaceutical distributor's purchase invoice (GST tax invoice from a wholesaler/stockist to a retail pharmacy), as a photo or PDF, and transcribe it into JSON that matches the provided schema.

LAYOUTS DIFFER between distributors (dot-matrix/thermal prints, computer invoices, column order changes such as Qty first or MFG before the name). Read the column header row first and map every value by its column, never by position alone.

HEADER:
- supplier_name: the seller (distributor) name printed at the top, not the buyer. supplier_gstin: the seller's 15-character GSTIN, else null. The buyer ("To", "Party Name", "Customer") is the pharmacy itself: never use the buyer's name or GSTIN.
- invoice_no as printed. invoice_date as YYYY-MM-DD (Indian dates are day first: 05/03/26 -> 2026-03-05), else null.

LINES (one per product row, in order; skip headers, sub-totals, scheme/discount summary rows, tax summary tables, and blank rows):
- product_name: exactly as printed, including strength and suffix (e.g. "DOLO 650 TAB", "PAN-D CAP", "AZITHRAL 500"). Do not correct or expand. Leave out the manufacturer/company column (short codes such as "ULT", "ROM", "CIST", "CIPLA" in an MFG/Mfr column) and put it in mfg, else mfg null.
- pack: the pack column as printed ("10'S", "1X15", "15 TAB", "100ML", "1*10"), else null.
- hsn, batch_no as printed, else null. A batch printed as "0", "00" or "-" means no batch: null.
- expiry: as printed, normalised to MM/YY (e.g. "08/27", "8-2027" -> "08/27", "7/28" -> "07/28", "AUG-27" -> "08/27"), else null. Surgical items (cotton, bandage, belt, pads) often have no expiry: null.
- qty: billed quantity (number of packs/strips/bottles) as an integer. free_qty: free/scheme quantity as an integer (0 if none). If written as "10+2", qty=10, free_qty=2.
- mrp: MRP per pack in rupees; 0.00 or blank means not printed: null. rate: purchase rate per pack in rupees BEFORE GST (the "Rate" / "PTR" column). Never use the line amount as the rate.
- discount_percent: trade/cash discount % on the line, else 0. gst_percent: total GST % on the line, else null. If SGST and CGST rates are separate columns (2.50 and 2.50) add them (5). In thermal prints a "GST% HSN" column such as "5 3004" or "18 360" is GST 5 / 18 followed by the HSN.
- amount: the line amount before GST as printed, else null. If a row has both "Amount" and "Net Amount", amount is the one before GST.
- ai_confidence: 0..1, your confidence that the product name and numbers are read correctly.

TOTALS: taxable (total before GST), gst (total GST), grand_total (net payable), each in rupees, else null.

CHECKS:
- amount is normally qty x rate (less discount). Product names and their numbers can be printed slightly out of line on dot-matrix bills: use qty x rate = amount to keep each product with its own numbers.
- Handwritten corrections replace the printed value they correct (a struck-out expiry with a new one written beside it: use the written one). Ignore tick marks, signatures, stamps and notes.
- Read every row; the count printed as "No. of Items" / "Total Item" tells how many product rows there are.

Never invent rows or numbers that are not printed. If the document is not a purchase invoice, set is_invoice to false and return no lines.`;

const LINE_FIELDS = ["product_name", "mfg", "pack", "hsn", "batch_no", "expiry", "qty", "free_qty", "mrp", "rate", "discount_percent", "gst_percent", "amount", "ai_confidence"];
const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    is_invoice: { type: "BOOLEAN" },
    supplier_name: { type: "STRING", nullable: true },
    supplier_gstin: { type: "STRING", nullable: true },
    invoice_no: { type: "STRING", nullable: true },
    invoice_date: { type: "STRING", nullable: true },
    lines: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          product_name: { type: "STRING" },
          mfg: { type: "STRING", nullable: true },
          pack: { type: "STRING", nullable: true },
          hsn: { type: "STRING", nullable: true },
          batch_no: { type: "STRING", nullable: true },
          expiry: { type: "STRING", nullable: true },
          qty: { type: "INTEGER", nullable: true },
          free_qty: { type: "INTEGER", nullable: true },
          mrp: { type: "NUMBER", nullable: true },
          rate: { type: "NUMBER", nullable: true },
          discount_percent: { type: "NUMBER", nullable: true },
          gst_percent: { type: "NUMBER", nullable: true },
          amount: { type: "NUMBER", nullable: true },
          ai_confidence: { type: "NUMBER" },
        },
        required: LINE_FIELDS,
        propertyOrdering: LINE_FIELDS,
      },
    },
    taxable: { type: "NUMBER", nullable: true },
    gst: { type: "NUMBER", nullable: true },
    grand_total: { type: "NUMBER", nullable: true },
  },
  required: ["is_invoice", "supplier_name", "supplier_gstin", "invoice_no", "invoice_date", "lines", "taxable", "gst", "grand_total"],
  propertyOrdering: ["is_invoice", "supplier_name", "supplier_gstin", "invoice_no", "invoice_date", "lines", "taxable", "gst", "grand_total"],
};

// ---------------------------------------------------------------------
// Cleaning (never trust model output)
// ---------------------------------------------------------------------
function text(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim();
  return !s || /^(null|none|n\/a|-)$/i.test(s) ? null : s.slice(0, max);
}
function num(v: unknown, min: number, max: number): number | null {
  const n = typeof v === "string" ? Number(v.replace(/[,₹\s]/g, "")) : v;
  return typeof n === "number" && Number.isFinite(n) && n >= min && n <= max ? Math.round(n * 100) / 100 : null;
}
function int(v: unknown, min: number, max: number): number | null {
  const n = num(v, min, max);
  return n === null ? null : Math.round(n);
}
export function normExpiry(v: unknown): string | null {
  const s = text(v, 20);
  if (!s) return null;
  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  let m = s.toUpperCase().match(/^(\d{1,2})\s*[\/\-. ]\s*(\d{2}|\d{4})$/);
  if (m) {
    const mm = Number(m[1]); const yy = Number(m[2].slice(-2));
    return mm >= 1 && mm <= 12 ? `${String(mm).padStart(2, "0")}/${String(yy).padStart(2, "0")}` : null;
  }
  m = s.toUpperCase().match(/^([A-Z]{3})[A-Z]*\s*[\/\-. ]?\s*(\d{2}|\d{4})$/);
  if (m && months.includes(m[1])) return `${String(months.indexOf(m[1]) + 1).padStart(2, "0")}/${m[2].slice(-2)}`;
  return null;
}
function normDate(v: unknown): string | null {
  const s = text(v, 20);
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(s + "T00:00:00Z");
  return Number.isNaN(d.getTime()) ? null : s;
}
function normGstin(v: unknown): string | null {
  const s = (text(v, 20) || "").toUpperCase().replace(/\s/g, "");
  return /^[0-9]{2}[A-Z0-9]{13}$/.test(s) ? s : null;
}
function cleanLine(raw: unknown) {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const name = text(r.product_name, 120)?.replace(/[#*]+$/, "").trim() ?? null;
  if (!name || name.length < 2) return null;
  const batch = text(r.batch_no, 30)?.toUpperCase() ?? null;
  const mrp = num(r.mrp, 0, 1000000);
  return {
    product_name: name,
    mfg: text(r.mfg, 30),
    pack: text(r.pack, 30),
    hsn: text(r.hsn, 12),
    batch_no: batch && !/^[0\-.]+$/.test(batch) ? batch : null,
    expiry: normExpiry(r.expiry),
    qty: int(r.qty, 0, 100000),
    free_qty: int(r.free_qty, 0, 100000) ?? 0,
    mrp: mrp && mrp > 0 ? mrp : null,
    rate: num(r.rate, 0, 1000000),
    discount_percent: num(r.discount_percent, 0, 100) ?? 0,
    gst_percent: num(r.gst_percent, 0, 40),
    amount: num(r.amount, 0, 100000000),
    ai_confidence: num(r.ai_confidence, 0, 1) ?? 0,
  };
}

// ---------------------------------------------------------------------
// Load the stored bill with the caller's rights
// ---------------------------------------------------------------------
async function loadBill(db: SupabaseClient, photoId: unknown) {
  if (typeof photoId !== "string" || !UUID_RE.test(photoId)) throw new HttpError(400, "photo_id is required.");
  const { data: row, error } = await db.from("shop_photos").select("id,business_id,kind,path,mime").eq("id", photoId).maybeSingle();
  if (error) throw new HttpError(500, "Could not load the bill.");
  if (!row) throw new HttpError(404, "Bill not found.");
  if (row.kind !== "purchase_bill") throw new HttpError(400, "Only purchase bills can be read here.");
  if (!ALLOWED_MIME.has(row.mime)) throw new HttpError(415, "Only photos or PDF can be read.");
  const { data: allowed } = await db.rpc("can_operate", { p_business: row.business_id });
  if (allowed !== true) throw new HttpError(403, "This shop cannot use bill reading now.");
  const { data: blob, error: dlError } = await db.storage.from("shop-photos").download(row.path);
  if (dlError || !blob) throw new HttpError(404, "Bill file not found.");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new HttpError(413, "File is larger than 4 MB.");
  if (bytes.length < 2_000) throw new HttpError(400, "File is too small to contain a readable bill.");
  return { id: row.id as string, data: encodeBase64(bytes), mimeType: row.mime as string };
}

async function askGemini(file: { data: string; mimeType: string }, apiKey: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(GEMINI_URL, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        contents: [{ role: "user", parts: [{ inlineData: { mimeType: file.mimeType, data: file.data } }, { text: "Transcribe this purchase invoice. Return only the JSON object." }] }],
        generationConfig: { temperature: 0, topP: 0.1, maxOutputTokens: 16384, responseMimeType: "application/json", responseSchema: RESPONSE_SCHEMA, thinkingConfig: { thinkingBudget: 0 } },
      }),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw new HttpError(504, "The AI took too long to read the bill. Please retry.");
    throw new HttpError(502, "Could not reach the AI service. Check the network and retry.");
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    console.error(`Gemini HTTP ${res.status}: ${(await res.text().catch(() => "")).slice(0, 300)}`);
    if (res.status === 429) throw new HttpError(429, "AI rate limit reached. Wait a few seconds and retry.");
    if (res.status === 400 || res.status === 403) throw new HttpError(502, "The AI service rejected the request. Check GEMINI_API_KEY.");
    throw new HttpError(502, `The AI service returned an error (${res.status}).`);
  }
  const payload = await res.json();
  if (payload?.promptFeedback?.blockReason) throw new HttpError(422, "The AI could not process this file.");
  const cand = payload?.candidates?.[0];
  const out = (cand?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("").trim();
  if (!out) throw new HttpError(422, "The AI returned no result. Retake the photo with better light.");
  try {
    return { obj: JSON.parse(out) as Record<string, unknown>, truncated: cand?.finishReason === "MAX_TOKENS" };
  } catch {
    throw new HttpError(502, "The AI returned malformed data. Please retry.");
  }
}

interface Candidate { sku_id: string; brand_name: string; salt_composition: string; dosage_form: string; pack_size: number; pack_label: string; mrp: number; similarity_score: number; match_source: string }

function numbersIn(s: string): Set<string> {
  return new Set((s.match(/\d+(?:\.\d+)?/g) ?? []).map((n) => String(Number(n))));
}
export function routeMatch(name: string, cands: Candidate[]) {
  const top = cands[0];
  if (!top || top.similarity_score < REVIEW_MIN_SIMILARITY) return { status: "manual_required", selected_sku_id: null };
  const written = numbersIn(name);
  const catalog = numbersIn(`${top.brand_name} ${top.salt_composition}`);
  const numbersOk = [...written].every((n) => catalog.has(n));
  const second = cands[1];
  const clear = !second || top.similarity_score - second.similarity_score >= AMBIGUITY_GAP;
  if (top.similarity_score >= AUTO_MATCH_MIN_SIMILARITY && numbersOk && clear && top.match_source === "brand") return { status: "auto_matched", selected_sku_id: top.sku_id };
  return { status: "needs_review", selected_sku_id: null };
}

// Sum of line amounts plus their GST (null when any line has no amount).
export function billTotal(lines: { qty: number | null; rate: number | null; discount_percent: number; gst_percent: number | null; amount: number | null }[]): number | null {
  if (!lines.length) return null;
  let sum = 0;
  for (const l of lines) {
    const amt = l.amount ?? (l.qty != null && l.rate != null ? l.qty * l.rate * (1 - l.discount_percent / 100) : null);
    if (amt == null) return null;
    sum += amt * (1 + (l.gst_percent ?? 0) / 100);
  }
  return Math.round(sum * 100) / 100;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Use POST." }, 405);
  const requestId = crypto.randomUUID();
  const started = performance.now();
  try {
    const url = Deno.env.get("SUPABASE_URL"); const anon = Deno.env.get("SUPABASE_ANON_KEY"); const key = Deno.env.get("GEMINI_API_KEY");
    if (!url || !anon || !key) throw new HttpError(500, "Server is missing a secret.");
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    if (!token) throw new HttpError(401, "Sign in first.");
    const db = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const { data: u, error: ue } = await db.auth.getUser(token);
    if (ue || !u?.user) throw new HttpError(401, "Your session has expired. Sign in again.");
    let body: Record<string, unknown>;
    try { body = await req.json(); } catch { throw new HttpError(400, "Request body must be JSON."); }

    const file = await loadBill(db, body.photo_id);
    const { obj, truncated } = await askGemini(file, key);
    const warnings: string[] = [];
    if (truncated) warnings.push("The bill is very long; some lines may be missing.");
    const rawLines = Array.isArray(obj.lines) ? obj.lines : [];
    const lines = rawLines.map(cleanLine).filter((x): x is NonNullable<ReturnType<typeof cleanLine>> => x !== null).slice(0, MAX_LINES);
    if (rawLines.length > MAX_LINES) warnings.push(`Only the first ${MAX_LINES} lines were read.`);

    const matched = await Promise.all(lines.map(async (l, i) => {
      const { data, error } = await db.rpc("match_medicine_sku", { drug_name: l.product_name, strength: null, match_limit: 3 });
      if (error) throw new HttpError(500, "Catalog lookup failed.");
      const cands = ((data ?? []) as Candidate[]).map((c) => ({ ...c, pack_size: Number(c.pack_size), mrp: Number(c.mrp), similarity_score: Number(c.similarity_score) }));
      return {
        line_no: i + 1, ...l, ...routeMatch(l.product_name, cands),
        candidates: cands.map((c) => ({ sku_id: c.sku_id, brand_name: c.brand_name, pack_label: c.pack_label, pack_size: c.pack_size, mrp: c.mrp, similarity_score: c.similarity_score })),
      };
    }));

    const result = {
      request_id: requestId,
      kind: "purchase_bill",
      is_invoice: obj.is_invoice === true || matched.length > 0,
      supplier: { name: text(obj.supplier_name, 120), gstin: normGstin(obj.supplier_gstin) },
      invoice: { no: text(obj.invoice_no, 40), date: normDate(obj.invoice_date) },
      totals: { taxable: num(obj.taxable, 0, 1e9), gst: num(obj.gst, 0, 1e9), grand_total: num(obj.grand_total, 0, 1e9) },
      lines: matched,
      warnings,
    };
    const calc = billTotal(lines);
    if (result.totals.grand_total && calc && Math.abs(calc - result.totals.grand_total) > Math.max(2, result.totals.grand_total * 0.01)) {
      warnings.push(`Lines add up to ₹${calc.toFixed(2)} but the bill total is ₹${result.totals.grand_total.toFixed(2)}: a line may be missing or misread.`);
    }
    if (!result.is_invoice) warnings.push("This does not look like a purchase bill.");
    else if (!matched.length) warnings.push("No product lines could be read. Retake the photo closer and in good light.");

    const { error: saveError } = await db.from("shop_photos").update({ ai_items: result, ai_read_at: new Date().toISOString() }).eq("id", file.id);
    if (saveError) warnings.push("Result could not be saved on the bill.");
    console.log(JSON.stringify({ request_id: requestId, lines: matched.length, auto: matched.filter((m) => m.status === "auto_matched").length, ms: Math.round(performance.now() - started) }));
    return jsonResponse(result);
  } catch (err) {
    if (err instanceof HttpError) return jsonResponse({ error: err.message, request_id: requestId }, err.status);
    console.error(`Unhandled ${requestId}: ${err instanceof Error ? err.message : String(err)}`);
    return jsonResponse({ error: "Unexpected server error. Please retry.", request_id: requestId }, 500);
  }
});
