// =====================================================================
// supabase/functions/verify-certificate/index.ts
//
// Shop certificate (GST registration, drug licence 20B / 21B) -> Gemini reads
// number, names, validity -> compared with what the owner typed -> result
// saved on the photo (ai_check, service role only) -> ai_review_business()
// approves the shop when the needed certificates pass.
//
// Secrets: GEMINI_API_KEY (custom); SUPABASE_URL, SUPABASE_ANON_KEY,
// SUPABASE_SERVICE_ROLE_KEY (provided by Supabase).
// Request : POST { "photo_id": "<shop_photos.id>" }, Authorization: Bearer <owner token>
// Response: { ok, checks, extracted, status }
// =====================================================================

import { createClient } from "jsr:@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding@1/base64";

const GEMINI_MODEL = "gemini-2.5-flash";
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
const GEMINI_TIMEOUT_MS = 25_000;
const MAX_BYTES = 4 * 1024 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const SYSTEM_INSTRUCTION = `You read one Indian business document (photo or PDF) and return JSON only.
Identify the document:
- "gst_registration": GST registration certificate (Form GST REG-06) showing a 15-character GSTIN.
- "drug_licence": a drug licence / licence to sell drugs (Forms 20, 21, 20B, 21B, 20A, 21C, 20F, 20G, 21F etc.) issued by a state drugs control authority.
- "other": anything else.
Copy values exactly as printed; do not guess or correct:
- gstin: the GSTIN if printed, else null.
- licence_numbers: every licence number printed (e.g. "TS/HYD/2024-12345", "20B/123/2020"), else [].
- forms: licence form numbers mentioned (e.g. "20B", "21B", "20", "21"), else [].
- legal_name and trade_name: the business names printed (legal name of business, trade name, name of the firm/licensee), else null.
- valid_upto: the expiry / valid-upto date as YYYY-MM-DD if printed, else null. GST certificates usually have none.
- issuing_state: the state printed, else null.
If the image is unreadable, return document "other" with nulls.`;

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    document: { type: "STRING", format: "enum", enum: ["gst_registration", "drug_licence", "other"] },
    gstin: { type: "STRING", nullable: true },
    licence_numbers: { type: "ARRAY", items: { type: "STRING" } },
    forms: { type: "ARRAY", items: { type: "STRING" } },
    legal_name: { type: "STRING", nullable: true },
    trade_name: { type: "STRING", nullable: true },
    valid_upto: { type: "STRING", nullable: true },
    issuing_state: { type: "STRING", nullable: true },
  },
  required: ["document", "gstin", "licence_numbers", "forms", "legal_name", "trade_name", "valid_upto", "issuing_state"],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
function env(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new HttpError(500, `Server is missing the ${name} secret.`);
  return v;
}

// "TS/HYD/2024-12345" and "ts hyd 2024 12345" compare equal.
export function normId(v: unknown): string {
  return typeof v === "string" ? v.toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
}

const NAME_STOP = new Set(["SRI", "SHRI", "SREE", "THE", "AND", "MEDICAL", "MEDICALS", "PHARMACY", "PHARMA", "PHARMACEUTICALS",
  "STORE", "STORES", "HALL", "AGENCY", "AGENCIES", "DISTRIBUTOR", "DISTRIBUTORS", "ENTERPRISES", "TRADERS", "CHEMIST", "CHEMISTS",
  "DRUG", "DRUGS", "HOUSE", "CENTRE", "CENTER", "GENERAL", "NEW", "M/S", "MS", "PVT", "LTD", "PRIVATE", "LIMITED", "LLP"]);

/** True when the typed shop name shares a distinctive word with a name on the certificate. */
export function nameMatches(typed: string, printed: (string | null)[]): boolean {
  const words = (s: string) => s.toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  const all = printed.filter((x): x is string => !!x).map(words).flat();
  if (!all.length) return false;
  const mine = words(typed);
  const key = mine.filter((w) => w.length >= 3 && !NAME_STOP.has(w));
  if (key.length) return key.some((w) => all.includes(w));
  const joined = all.join("");
  return mine.join("").length > 0 && joined.includes(mine.join(""));
}

interface Extracted {
  document: string;
  gstin: string | null;
  licence_numbers: string[];
  forms: string[];
  legal_name: string | null;
  trade_name: string | null;
  valid_upto: string | null;
  issuing_state: string | null;
}

export function checkCertificate(
  docType: string,
  x: Extracted,
  b: { trade_name: string; gstin: string | null; drug_licence_1: string | null; drug_licence_2: string | null },
  today: string,
) {
  const expected = docType === "gst" ? b.gstin : docType === "dl20" ? b.drug_licence_1 : b.drug_licence_2;
  const kind = docType === "gst" ? x.document === "gst_registration" : x.document === "drug_licence";
  const printed = docType === "gst" ? [x.gstin] : x.licence_numbers;
  const number = !!expected && printed.some((n) => normId(n) !== "" && normId(n) === normId(expected));
  const valid = !x.valid_upto || !/^\d{4}-\d{2}-\d{2}$/.test(x.valid_upto) || x.valid_upto >= today;
  const name = nameMatches(b.trade_name, [x.legal_name, x.trade_name]);
  return { ok: kind && number && valid && name, checks: { kind, number, number_missing: !expected, valid, name } };
}

async function readWithGemini(data: string, mimeType: string, apiKey: string): Promise<Extracted> {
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
        contents: [{ role: "user", parts: [{ inlineData: { mimeType, data } }, { text: "Read this document. Return only the JSON object." }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 2048, responseMimeType: "application/json", responseSchema: RESPONSE_SCHEMA, thinkingConfig: { thinkingBudget: 0 } },
      }),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw new HttpError(504, "The AI took too long. Please retry.");
    throw new HttpError(502, "Could not reach the AI service. Please retry.");
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    console.error(`Gemini HTTP ${res.status}: ${(await res.text().catch(() => "")).slice(0, 300)}`);
    if (res.status === 429) throw new HttpError(429, "AI rate limit reached. Wait a minute and retry.");
    throw new HttpError(502, `The AI service returned an error (${res.status}).`);
  }
  const payload = await res.json();
  const text = (payload?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("").trim();
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(text || "{}");
  } catch {
    throw new HttpError(502, "The AI returned malformed data. Please retry.");
  }
  const s = (v: unknown, n = 120) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
  const arr = (v: unknown) => (Array.isArray(v) ? v.map((x) => s(x, 60)).filter((x): x is string => !!x).slice(0, 10) : []);
  return {
    document: ["gst_registration", "drug_licence"].includes(o.document as string) ? (o.document as string) : "other",
    gstin: s(o.gstin, 20),
    licence_numbers: arr(o.licence_numbers),
    forms: arr(o.forms),
    legal_name: s(o.legal_name),
    trade_name: s(o.trade_name),
    valid_upto: s(o.valid_upto, 10),
    issuing_state: s(o.issuing_state, 40),
  };
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  try {
    const url = env("SUPABASE_URL");
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    if (!token) throw new HttpError(401, "Sign in first.");
    const user = createClient(url, env("SUPABASE_ANON_KEY"), {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: u, error: ue } = await user.auth.getUser(token);
    if (ue || !u?.user) throw new HttpError(401, "Your session has expired. Sign in again.");

    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      throw new HttpError(400, "Request body must be JSON.");
    }
    if (typeof body.photo_id !== "string" || !UUID_RE.test(body.photo_id)) throw new HttpError(400, "photo_id is required.");

    // Everything below is read with the owner's own rights.
    const { data: p } = await user.from("shop_photos").select("id,business_id,kind,doc_type,path,mime").eq("id", body.photo_id).maybeSingle();
    if (!p || p.kind !== "certificate") throw new HttpError(404, "Certificate not found.");
    const { data: owner } = await user.rpc("is_owner", { p_business: p.business_id });
    if (owner !== true) throw new HttpError(403, "Only the owner can verify certificates.");
    const { data: b } = await user.from("businesses").select("id,trade_name,gstin,drug_licence_1,drug_licence_2,status").eq("id", p.business_id).maybeSingle();
    if (!b) throw new HttpError(404, "Shop not found.");
    const { data: blob, error: de } = await user.storage.from("shop-photos").download(p.path);
    if (de || !blob) throw new HttpError(404, "Certificate file not found.");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (bytes.length > MAX_BYTES) throw new HttpError(413, "File is larger than 4 MB.");

    const extracted = await readWithGemini(encodeBase64(bytes), p.mime, env("GEMINI_API_KEY"));
    const today = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
    const result = checkCertificate(p.doc_type, extracted, b, today);

    // Only the service role may write the result and approve.
    const admin = createClient(url, env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
    const ai_check = { ...result, extracted, checked_at: new Date().toISOString() };
    const { error: we } = await admin.from("shop_photos").update({ ai_check }).eq("id", p.id);
    if (we) throw new HttpError(500, "Could not save the result.");
    const { data: status, error: re } = await admin.rpc("ai_review_business", { p_business: p.business_id });
    if (re) console.error(`ai_review_business: ${re.message}`);

    console.log(JSON.stringify({ doc: p.doc_type, ok: result.ok, ...result.checks, status }));
    return json({ ok: result.ok, checks: result.checks, extracted, status: status ?? b.status });
  } catch (err) {
    if (err instanceof HttpError) return json({ error: err.message }, err.status);
    console.error(`verify-certificate: ${err instanceof Error ? err.message : String(err)}`);
    return json({ error: "Unexpected server error. Please retry." }, 500);
  }
});
