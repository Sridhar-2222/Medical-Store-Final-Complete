// =====================================================================
// supabase/functions/extract-prescription/index.ts
// (deliverable 02_edge_function_index.ts)
//
// Prescription photo -> Gemini 2.5 Flash structured JSON -> deterministic
// pg_trgm validation gate (match_medicine_sku) -> routed line items.
//
// Secrets (Supabase Dashboard -> Edge Functions -> Secrets):
//   GEMINI_API_KEY            required
//   SUPABASE_URL              provided automatically by Supabase
//   SUPABASE_ANON_KEY         provided automatically by Supabase
//
// Request : POST { "photo_id": "<shop_photos.id>" }
//           Authorization: Bearer <signed-in user's access token>
//           The photo is read from the private "shop-photos" bucket with the
//           caller's own rights; the shop must be operating (can_operate).
//           The medicine lines (no patient details) are saved on the photo row.
// Response: 200 ExtractResponse (see bottom of SKILL.md for the contract)
// =====================================================================

import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding@1/base64";

// ---------------------------------------------------------------------
// Fixed configuration — the deterministic gate. Change only together
// with SKILL.md.
// ---------------------------------------------------------------------
const GEMINI_MODEL = "gemini-2.5-flash";
const GEMINI_URL =
  `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
const GEMINI_TIMEOUT_MS = 20_000;
const GEMINI_THINKING_BUDGET = 0; // 0 = no thinking tokens: lowest latency for transcription

const AUTO_MATCH_MIN_SIMILARITY = 0.85;
const REVIEW_MIN_SIMILARITY = 0.6;
const AUTO_MATCH_MIN_AI_CONFIDENCE = 0.7;
const AMBIGUITY_GAP = 0.05;
const CANDIDATE_LIMIT = 3;

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_LINES = 25;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

const DOSAGE_FORMS = ["Tab", "Cap", "Syp", "Inj", "Oint", "Drops", "Other"] as const;
type DosageForm = (typeof DOSAGE_FORMS)[number];
type MatchStatus = "auto_matched" | "needs_review" | "manual_required";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};

// ---------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------
interface ExtractedLine {
  raw_drug_name: string;
  strength: string | null;
  dosage_form: DosageForm;
  frequency: string | null;
  daily_doses: number | null;
  duration_days: number | null;
  prescribed_quantity: number | null;
  calculated_units: number | null;
  ai_confidence: number;
}

interface SkuCandidate {
  sku_id: string;
  brand_name: string;
  salt_composition: string;
  dosage_form: string;
  pack_size: number;
  pack_label: string;
  mrp: number;
  similarity_score: number;
  match_source: "brand" | "salt";
}

interface RoutedItem extends ExtractedLine {
  line_no: number;
  status: MatchStatus;
  route_reason: string;
  top_similarity: number;
  selected_sku_id: string | null;
  candidates: SkuCandidate[];
}

interface ExtractResponse {
  request_id: string;
  model: string;
  is_prescription: boolean;
  items: RoutedItem[];
  summary: { total: number; auto_matched: number; needs_review: number; manual_required: number };
  warnings: string[];
  timings_ms: { gemini: number; matching: number; total: number };
}

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// ---------------------------------------------------------------------
// Gemini prompt + schema
// ---------------------------------------------------------------------
const SYSTEM_INSTRUCTION = `You are a prescription transcription engine for Indian retail pharmacies. You read one photo of a doctor's prescription (handwritten or printed) and transcribe ONLY the medicine lines into JSON that matches the provided schema.

PRIVACY (mandatory):
- Never output the patient's name, age, sex, phone number, address, UHID/OP/IP numbers, the doctor's name, registration number, clinic name, letterhead, footer, signature, diagnosis, vitals or dates. The schema has no field for them; never put them in any field.

WHAT COUNTS AS A MEDICINE LINE:
- Lines after the "Rx" symbol, or any line that starts with a dosage form (Tab, Tal, T., T-, Cap, C., Syp, Syr, Susp, Inj, Oint, Cream, Gel, Lotion, Drops, Gtt, Sachet, Inhaler, Powder).
- Include dispensable products named inside an instruction, with dosage_form Other: "Betadine gargle" -> "Betadine gargle"; "Sitz bath with Betadine" -> "Betadine".
- Skip a line only when the doctor has struck through the whole medicine name. A small tick or cross in the margin does not remove a line.
- Ignore investigations (CBC, LFT, KFT, TSH, X-ray, USG, ECG), advice (diet, fibre diet, rest, plenty of fluids, "R/A" or review after N days), allergies, complaints (C/O) and diagnoses.
- Ignore printed text on medicine strips, boxes, bottles or labels lying on or near the paper. Transcribe only what the doctor wrote or printed on the prescription itself.
- Ignore list numbering (1., 2., circled numbers) and any non-English script.

FIELD RULES:
- raw_drug_name: the drug name exactly as written, keeping any number or suffix that is part of the brand (examples: "Dolo 650", "Augmentin 625 Duo", "Pan-D", "Telma 40", "Montair LC"). Do NOT include the dosage-form prefix (Tab/Cap/Syp ...). Do NOT correct, expand, or replace it with a brand you think was intended. If letters are unclear, write your best literal reading and lower ai_confidence. Never invent a medicine that is not written.
- strength: only when written separately from the name (examples: "500 mg", "40mg"); otherwise null. Never repeat a number already inside raw_drug_name. A per-dose volume for a syrup or drops ("15 ml", "5 ml", "10 drops") is NOT strength: put it at the start of frequency, e.g. "15 ml HS".
- dosage_form: exactly one of Tab, Cap, Syp (syrup, syr, suspension, susp), Inj, Oint (ointment, cream, gel, lotion), Drops (drops, gtt, eye/ear/nasal drops), Other (sachet, inhaler, powder, soap, anything else). If no prefix is written, infer only from obvious context; otherwise Other.
- frequency: the schedule in standard Indian shorthand: OD, BD, TDS, QID, HS, SOS, STAT, or the dose pattern such as 1-0-1, 1-1-1, 0-0-1, 1-0-0, 0-1-0, 1-1-1-1, ½-0-½. Append meal timing when written: BF/BBF (before food / before breakfast) or AF (after food), e.g. "1-0-1 AF", "OD BF". Convert words: once daily -> OD, twice daily -> BD, thrice daily -> TDS, 3 times -> TDS, four times -> QID, at bedtime/night -> HS, when needed -> SOS, local application -> L/A. A tick (✓) after an injection means given in clinic -> STAT. null if not written.
- Timeline notation (very common in Telangana and Andhra Pradesh): a horizontal line under or beside the drug is the day from morning (left) to night (right); a "0", "o" or "1" marks a dose at that position. Convert it to the dose pattern: "0——0" or "1——1" or "o o" -> "1-0-1"; "0———" or "1———" -> "1-0-0"; "———0" -> "0-0-1"; "——0——" -> "0-1-0"; "0—0—0" -> "1-1-1". An "x" at one end means no dose at that time; an arrow means continue and adds no dose.
- daily_doses: doses per day implied by frequency: OD=1, BD=2, TDS=3, QID=4, HS=1, 1-0-1=2, 1-1-1=3, 0-0-1=1, 1-0-0=1, 1-1-1-1=4, ½-0-½=1. SOS, STAT, PRN, weekly or alternate-day -> null. null when frequency is null.
- duration_days: total days as an integer: "x 5 days" -> 5, "5/7" -> 5, "1 wk" -> 7, "2 weeks" -> 14, "1 month" -> 30. When a brace or bracket groups several lines with one duration (e.g. "} 20 days"), give that duration to every grouped line. null if not written, written as "continue", or only given as "review after N days".
- prescribed_quantity: the total quantity to dispense when the doctor writes it, usually a number inside a circle at the end of the line, e.g. (10), (20), (1). For Tab/Cap it counts tablets/capsules; for every other form it counts packs, bottles or tubes. If the number is overwritten or unclear, null. Never derive it from frequency or duration.
- calculated_units: when dosage_form is Tab or Cap and both daily_doses and duration_days are not null, daily_doses multiplied by duration_days, rounded up to a whole number; otherwise null.
- ai_confidence: 0.0 to 1.0, your confidence that raw_drug_name is read correctly letter for letter. Use 0.5 or lower whenever the handwriting is ambiguous.

OUTPUT:
- Medicine lines in the order written. Set is_prescription to false and return an empty medicines array when the image is not a prescription or has no readable medicine line.`;

const USER_PROMPT =
  "Transcribe the medicine lines from this prescription image following the rules exactly. Return only the JSON object.";

const LINE_FIELDS = [
  "raw_drug_name",
  "strength",
  "dosage_form",
  "frequency",
  "daily_doses",
  "duration_days",
  "prescribed_quantity",
  "calculated_units",
  "ai_confidence",
];

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    is_prescription: { type: "BOOLEAN" },
    medicines: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          raw_drug_name: { type: "STRING" },
          strength: { type: "STRING", nullable: true },
          dosage_form: { type: "STRING", format: "enum", enum: [...DOSAGE_FORMS] },
          frequency: { type: "STRING", nullable: true },
          daily_doses: { type: "NUMBER", nullable: true },
          duration_days: { type: "INTEGER", nullable: true },
          prescribed_quantity: { type: "INTEGER", nullable: true },
          calculated_units: { type: "INTEGER", nullable: true },
          ai_confidence: { type: "NUMBER" },
        },
        required: LINE_FIELDS,
        propertyOrdering: LINE_FIELDS,
      },
    },
  },
  required: ["is_prescription", "medicines"],
  propertyOrdering: ["is_prescription", "medicines"],
};

// ---------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function requireEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new HttpError(500, `Server is missing the ${name} secret.`);
  return value;
}

function cleanText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (!trimmed || /^(null|none|n\/a|-)$/i.test(trimmed)) return null;
  return trimmed.slice(0, maxLength);
}

function finiteNumber(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

function parseDoseToken(token: string): number | null {
  const t = token.trim();
  if (t === "½") return 0.5;
  if (t === "¼") return 0.25;
  if (t === "¾") return 0.75;
  if (/^\d+\/\d+$/.test(t)) {
    const [a, b] = t.split("/").map(Number);
    return b > 0 ? a / b : null;
  }
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  return null;
}

/**
 * Deterministic daily-dose parser for Indian prescription shorthand.
 * Returns null for as-needed / non-daily schedules or unknown text.
 */
export function parseDailyDoses(frequency: string | null): number | null {
  if (!frequency) return null;
  const f = frequency.toUpperCase().replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();

  const pattern = f.match(/[\d½¼¾/.]+(?:\s*-\s*[\d½¼¾/.]+){2,3}/);
  if (pattern) {
    const parts = pattern[0].split("-").map(parseDoseToken);
    if (parts.every((p): p is number => p !== null)) {
      const total = parts.reduce((sum, p) => sum + p, 0);
      return total > 0 ? total : null;
    }
  }

  if (/\b(SOS|PRN|STAT|WEEKLY|ALTERNATE|AOD|QOD)\b/.test(f)) return null;
  if (/\b(QID|QDS)\b/.test(f)) return 4;
  if (/\b(TDS|TID)\b/.test(f)) return 3;
  if (/\b(BD|BID)\b/.test(f)) return 2;
  if (/\b(OD|QD|HS|QHS|ONCE)\b/.test(f)) return 1;
  return null;
}

function sanitizeLine(raw: unknown): ExtractedLine | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;

  const rawDrugName = cleanText(r.raw_drug_name, 120);
  if (!rawDrugName || rawDrugName.length < 2) return null;

  const dosageForm: DosageForm = DOSAGE_FORMS.includes(r.dosage_form as DosageForm)
    ? (r.dosage_form as DosageForm)
    : "Other";

  const frequency = cleanText(r.frequency, 40);

  const durationRaw = finiteNumber(r.duration_days);
  const durationDays =
    durationRaw !== null && durationRaw >= 1 && durationRaw <= 365 ? Math.round(durationRaw) : null;

  // Never trust model arithmetic: recompute from the frequency text first.
  const parsedDaily = parseDailyDoses(frequency);
  const aiDaily = finiteNumber(r.daily_doses);
  const dailyDoses =
    parsedDaily ?? (aiDaily !== null && aiDaily > 0 && aiDaily <= 8 && frequency ? aiDaily : null);

  const calculatedUnits =
    (dosageForm === "Tab" || dosageForm === "Cap") && dailyDoses !== null && durationDays !== null
      ? Math.ceil(dailyDoses * durationDays)
      : null;

  const quantityRaw = finiteNumber(r.prescribed_quantity);
  const prescribedQuantity =
    quantityRaw !== null && quantityRaw >= 1 && quantityRaw <= 1000 ? Math.round(quantityRaw) : null;

  const confidenceRaw = finiteNumber(r.ai_confidence);
  const aiConfidence =
    confidenceRaw === null ? 0 : Math.round(Math.min(1, Math.max(0, confidenceRaw)) * 100) / 100;

  return {
    raw_drug_name: rawDrugName,
    strength: cleanText(r.strength, 60),
    dosage_form: dosageForm,
    frequency,
    daily_doses: dailyDoses,
    duration_days: durationDays,
    prescribed_quantity: prescribedQuantity,
    calculated_units: calculatedUnits,
    ai_confidence: aiConfidence,
  };
}

function numbersIn(text: string): Set<string> {
  return new Set((text.match(/\d+(?:\.\d+)?/g) ?? []).map((n) => String(Number(n))));
}

/** True when every number the doctor wrote appears in the SKU's brand or salt text. */
function strengthConsistent(line: ExtractedLine, sku: SkuCandidate): boolean {
  const written = numbersIn(`${line.raw_drug_name} ${line.strength ?? ""}`);
  if (written.size === 0) return true;
  const catalog = numbersIn(`${sku.brand_name} ${sku.salt_composition}`);
  for (const n of written) if (!catalog.has(n)) return false;
  return true;
}

/** The deterministic gate. Pure function of (line, candidates). */
export function routeLine(
  line: ExtractedLine,
  candidates: SkuCandidate[],
): Pick<RoutedItem, "status" | "route_reason" | "top_similarity" | "selected_sku_id" | "candidates"> {
  const top = candidates[0];
  const topSimilarity = top ? top.similarity_score : 0;

  if (!top || topSimilarity < REVIEW_MIN_SIMILARITY) {
    return {
      status: "manual_required",
      route_reason: top
        ? `Best catalog similarity ${topSimilarity.toFixed(2)} is below ${REVIEW_MIN_SIMILARITY}.`
        : "No catalog medicine resembles this text.",
      top_similarity: topSimilarity,
      selected_sku_id: null,
      candidates: [],
    };
  }

  const blockers: string[] = [];
  if (topSimilarity < AUTO_MATCH_MIN_SIMILARITY) {
    blockers.push(`similarity ${topSimilarity.toFixed(2)} is below ${AUTO_MATCH_MIN_SIMILARITY}`);
  }
  if (top.match_source === "salt") {
    blockers.push("prescription names a generic salt; pharmacist must choose the brand");
  }
  if (line.ai_confidence < AUTO_MATCH_MIN_AI_CONFIDENCE) {
    blockers.push(`handwriting confidence ${line.ai_confidence.toFixed(2)} is below ${AUTO_MATCH_MIN_AI_CONFIDENCE}`);
  }
  const second = candidates[1];
  if (second && topSimilarity - second.similarity_score < AMBIGUITY_GAP) {
    blockers.push(`two catalog medicines score within ${AMBIGUITY_GAP}`);
  }
  if (!strengthConsistent(line, top)) {
    blockers.push("written strength does not match the catalog strength");
  }

  if (blockers.length === 0) {
    return {
      status: "auto_matched",
      route_reason: `Catalog similarity ${topSimilarity.toFixed(2)} on brand name.`,
      top_similarity: topSimilarity,
      selected_sku_id: top.sku_id,
      candidates: candidates.slice(0, CANDIDATE_LIMIT),
    };
  }

  return {
    status: "needs_review",
    route_reason: `Review needed: ${blockers.join("; ")}.`,
    top_similarity: topSimilarity,
    selected_sku_id: null,
    candidates: candidates.slice(0, CANDIDATE_LIMIT),
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Loads a stored prescription photo the caller may use, as base64. */
async function loadPhoto(db: SupabaseClient, photoId: unknown): Promise<{ id: string; image: { data: string; mimeType: string } }> {
  if (typeof photoId !== "string" || !UUID_RE.test(photoId)) throw new HttpError(400, "photo_id is required.");
  const { data: row, error } = await db.from("shop_photos").select("id,business_id,kind,path,mime").eq("id", photoId).maybeSingle();
  if (error) throw new HttpError(500, "Could not load the photo.");
  if (!row) throw new HttpError(404, "Photo not found.");
  if (row.kind !== "prescription") throw new HttpError(400, "Only prescription photos can be read.");
  if (!ALLOWED_MIME.has(row.mime)) throw new HttpError(415, "Only JPEG, PNG, WebP photos or PDF can be read.");
  const { data: allowed } = await db.rpc("can_operate", { p_business: row.business_id });
  if (allowed !== true) throw new HttpError(403, "This shop cannot use prescription reading now.");
  const { data: blob, error: dlError } = await db.storage.from("shop-photos").download(row.path);
  if (dlError || !blob) throw new HttpError(404, "Photo file not found.");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes.length > MAX_IMAGE_BYTES) throw new HttpError(413, "Image is larger than 4 MB.");
  if (bytes.length < 2_000) throw new HttpError(400, "Image is too small to contain a readable prescription.");
  return { id: row.id, image: { data: encodeBase64(bytes), mimeType: row.mime } };
}

// ---------------------------------------------------------------------
// Gemini call
// ---------------------------------------------------------------------
async function extractWithGemini(
  image: { data: string; mimeType: string },
  apiKey: string,
): Promise<{ isPrescription: boolean; lines: ExtractedLine[]; warnings: string[] }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(GEMINI_URL, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        contents: [
          {
            role: "user",
            parts: [
              { inlineData: { mimeType: image.mimeType, data: image.data } },
              { text: USER_PROMPT },
            ],
          },
        ],
        generationConfig: {
          temperature: 0,
          topP: 0.1,
          maxOutputTokens: 4096,
          responseMimeType: "application/json",
          responseSchema: RESPONSE_SCHEMA,
          thinkingConfig: { thinkingBudget: GEMINI_THINKING_BUDGET },
        },
      }),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new HttpError(504, "The AI took too long to read the prescription. Please retry.");
    }
    throw new HttpError(502, "Could not reach the AI service. Check the network and retry.");
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error(`Gemini HTTP ${response.status}: ${detail.slice(0, 500)}`);
    if (response.status === 429) {
      throw new HttpError(429, "AI rate limit reached. Wait a few seconds and retry.");
    }
    if (response.status === 400 || response.status === 403) {
      throw new HttpError(502, "The AI service rejected the request. Check GEMINI_API_KEY.");
    }
    throw new HttpError(502, `The AI service returned an error (${response.status}).`);
  }

  const payload = await response.json();
  if (payload?.promptFeedback?.blockReason) {
    throw new HttpError(422, "The AI could not process this image. Retake the photo.");
  }

  const candidate = payload?.candidates?.[0];
  const text: string = (candidate?.content?.parts ?? [])
    .map((p: { text?: string }) => p.text ?? "")
    .join("")
    .trim();

  if (!text) {
    throw new HttpError(422, "The AI returned no result. Retake the photo with better light.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new HttpError(502, "The AI returned malformed data. Please retry.");
  }

  const obj = (parsed ?? {}) as Record<string, unknown>;
  const rawList = Array.isArray(obj.medicines) ? obj.medicines : [];
  const warnings: string[] = [];

  if (candidate?.finishReason === "MAX_TOKENS") {
    warnings.push("The prescription is very long; some lines may be missing. Check the paper.");
  }

  const lines: ExtractedLine[] = [];
  for (const item of rawList) {
    const clean = sanitizeLine(item);
    if (clean) lines.push(clean);
    if (lines.length >= MAX_LINES) {
      warnings.push(`Only the first ${MAX_LINES} medicine lines were read.`);
      break;
    }
  }
  if (rawList.length > 0 && lines.length < Math.min(rawList.length, MAX_LINES)) {
    warnings.push("Some unreadable lines were skipped. Add them manually if needed.");
  }

  return { isPrescription: obj.is_prescription === true || lines.length > 0, lines, warnings };
}

// ---------------------------------------------------------------------
// Catalog matching
// ---------------------------------------------------------------------
async function matchLine(db: SupabaseClient, line: ExtractedLine): Promise<SkuCandidate[]> {
  const { data, error } = await db.rpc("match_medicine_sku", {
    drug_name: line.raw_drug_name,
    strength: line.strength,
    match_limit: CANDIDATE_LIMIT,
  });
  if (error) {
    console.error(`match_medicine_sku failed: ${error.message}`);
    throw new HttpError(500, "Catalog lookup failed.");
  }
  return ((data ?? []) as SkuCandidate[]).map((c) => ({
    ...c,
    pack_size: Number(c.pack_size),
    mrp: Number(c.mrp),
    similarity_score: Number(c.similarity_score),
  }));
}

// ---------------------------------------------------------------------
// HTTP handler
// ---------------------------------------------------------------------
Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Use POST." }, 405);

  const startedAt = performance.now();
  const requestId = crypto.randomUUID();

  try {
    const supabaseUrl = requireEnv("SUPABASE_URL");
    const supabaseAnonKey = requireEnv("SUPABASE_ANON_KEY");
    const geminiApiKey = requireEnv("GEMINI_API_KEY");

    const authHeader = req.headers.get("Authorization") ?? "";
    const accessToken = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!accessToken) throw new HttpError(401, "Sign in to scan prescriptions.");

    const db = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });

    const { data: userData, error: userError } = await db.auth.getUser(accessToken);
    if (userError || !userData?.user) {
      throw new HttpError(401, "Your session has expired. Sign in again.");
    }

    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      throw new HttpError(400, "Request body must be JSON.");
    }
    const photo = await loadPhoto(db, body.photo_id);
    const image = photo.image;

    const geminiStart = performance.now();
    const extraction = await extractWithGemini(image, geminiApiKey);
    const geminiMs = Math.round(performance.now() - geminiStart);

    const matchStart = performance.now();
    const candidateLists = await Promise.all(extraction.lines.map((line) => matchLine(db, line)));
    const matchingMs = Math.round(performance.now() - matchStart);

    const items: RoutedItem[] = extraction.lines.map((line, index) => ({
      line_no: index + 1,
      ...line,
      ...routeLine(line, candidateLists[index]),
    }));

    const warnings = [...extraction.warnings];
    if (!extraction.isPrescription) {
      warnings.push("This photo does not look like a prescription.");
    } else if (items.length === 0) {
      warnings.push("No medicine lines could be read. Retake the photo closer and in good light.");
    }

    const result: ExtractResponse = {
      request_id: requestId,
      model: GEMINI_MODEL,
      is_prescription: extraction.isPrescription,
      items,
      summary: {
        total: items.length,
        auto_matched: items.filter((i) => i.status === "auto_matched").length,
        needs_review: items.filter((i) => i.status === "needs_review").length,
        manual_required: items.filter((i) => i.status === "manual_required").length,
      },
      warnings,
      timings_ms: {
        gemini: geminiMs,
        matching: matchingMs,
        total: Math.round(performance.now() - startedAt),
      },
    };

    // Keep what was read on the photo row: medicine lines and matches only.
    const saved = items.map((i) => ({
      line_no: i.line_no, raw_drug_name: i.raw_drug_name, strength: i.strength, dosage_form: i.dosage_form,
      frequency: i.frequency, duration_days: i.duration_days, prescribed_quantity: i.prescribed_quantity,
      calculated_units: i.calculated_units, status: i.status, selected_sku_id: i.selected_sku_id,
      candidates: i.candidates.map((c) => ({ sku_id: c.sku_id, brand_name: c.brand_name, pack_label: c.pack_label, similarity_score: c.similarity_score })),
    }));
    const { error: saveError } = await db.from("shop_photos").update({ ai_items: saved, ai_read_at: new Date().toISOString() }).eq("id", photo.id);
    if (saveError) result.warnings.push("Result could not be saved on the photo.");

    // Log counts and timings only: never the image or medicine text.
    console.log(
      JSON.stringify({ request_id: requestId, ...result.summary, ...result.timings_ms }),
    );
    return jsonResponse(result, 200);
  } catch (err) {
    if (err instanceof HttpError) {
      return jsonResponse({ error: err.message, request_id: requestId }, err.status);
    }
    console.error(`Unhandled error ${requestId}: ${err instanceof Error ? err.message : String(err)}`);
    return jsonResponse({ error: "Unexpected server error. Please retry.", request_id: requestId }, 500);
  }
});
