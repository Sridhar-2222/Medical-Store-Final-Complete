// =====================================================================
// lib/geminiBill.js — read one bill image/PDF with Gemini 2.5 Flash
// (REST, strict JSON schema). Output is raw: always pass it through
// billRules.sanitizeBill() before use.
// =====================================================================

'use strict';

const GEMINI_MODEL = 'gemini-2.5-flash';
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
const GEMINI_TIMEOUT_MS = 45000;

const SYSTEM_INSTRUCTION = `You transcribe Indian retail pharmacy bills into JSON matching the provided schema. Two kinds of bills arrive:
1. SALE bills: handwritten counter bills written by pharmacy staff for a customer (stock goes out).
2. PURCHASE bills: printed GST invoices from a distributor/wholesaler to the pharmacy (stock comes in). They usually show GSTIN, HSN, batch, expiry, PTR/rate, MRP and the supplier's name.

PRIVACY (mandatory): never output a customer's name, phone number or address, or a doctor's name. They have no field in the schema. supplier_name is only the distributor's business name on PURCHASE invoices.

bill_type: "sale", "purchase" or "unknown" (use unknown when you cannot tell).

LINES: one entry per medicine/product line. Skip totals, GST rows, discounts, round-off, signatures and headers.
- raw_name: product name exactly as written, without a dosage-form prefix (Tab/Cap/Syp/T./C.). Keep numbers and suffixes that are part of the brand ("Dolo 650", "Pan-D", "Augmentin 625 Duo"). Do not correct spelling or replace abbreviations with a brand you think was meant; lower ai_confidence instead. Never invent a product.
- strength: only when written separately from the name ("500 mg"), else null.
- dosage_form: Tab, Cap, Syp (syrup/suspension), Inj, Oint (ointment/cream/gel), Drops, or Other. Infer from prefix or obvious context, else Other.
- pack_size: units per pack when shown: "10's", "1x10", "10 TAB" -> 10; "15 CAP" -> 15; syrup "100ML" -> 100. null if not shown.
- quantity: the quantity sold or purchased on that line (not free goods). quantity_unit: "packs" when it counts strips/bottles/boxes (purchase invoices almost always count packs; "1 strip", "2 str" on sale bills), "units" when it counts single tablets/capsules (e.g. "10 tabs", "Dolo x 6"), "unknown" when not clear.
- free_quantity: scheme/free quantity on purchase invoices ("Free", "Sch"), else null.
- mrp: MRP per pack in rupees if shown, else null. Do not use rate/PTR or line amount as MRP.
- batch: batch number if shown, else null. expiry: as written ("06/28", "JUN-2028"), else null.
- ai_confidence: 0.0-1.0, your confidence that raw_name is read correctly letter for letter. Use 0.5 or lower when handwriting is unclear.

Also give invoice_number, bill_date (as written) and bill_total when visible, else null.
If the image is not a pharmacy bill, set is_bill false and return an empty lines array.`;

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    is_bill: { type: 'BOOLEAN' },
    bill_type: { type: 'STRING', format: 'enum', enum: ['sale', 'purchase', 'unknown'] },
    supplier_name: { type: 'STRING', nullable: true },
    invoice_number: { type: 'STRING', nullable: true },
    bill_date: { type: 'STRING', nullable: true },
    bill_total: { type: 'NUMBER', nullable: true },
    lines: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          raw_name: { type: 'STRING' },
          strength: { type: 'STRING', nullable: true },
          dosage_form: { type: 'STRING', format: 'enum', enum: ['Tab', 'Cap', 'Syp', 'Inj', 'Oint', 'Drops', 'Other'] },
          pack_size: { type: 'INTEGER', nullable: true },
          quantity: { type: 'NUMBER', nullable: true },
          quantity_unit: { type: 'STRING', format: 'enum', enum: ['units', 'packs', 'unknown'] },
          free_quantity: { type: 'NUMBER', nullable: true },
          mrp: { type: 'NUMBER', nullable: true },
          batch: { type: 'STRING', nullable: true },
          expiry: { type: 'STRING', nullable: true },
          ai_confidence: { type: 'NUMBER' },
        },
        required: [
          'raw_name', 'strength', 'dosage_form', 'pack_size', 'quantity', 'quantity_unit',
          'free_quantity', 'mrp', 'batch', 'expiry', 'ai_confidence',
        ],
        propertyOrdering: [
          'raw_name', 'strength', 'dosage_form', 'pack_size', 'quantity', 'quantity_unit',
          'free_quantity', 'mrp', 'batch', 'expiry', 'ai_confidence',
        ],
      },
    },
  },
  required: ['is_bill', 'bill_type', 'supplier_name', 'invoice_number', 'bill_date', 'bill_total', 'lines'],
  propertyOrdering: ['is_bill', 'bill_type', 'supplier_name', 'invoice_number', 'bill_date', 'bill_total', 'lines'],
};

class BillReadError extends Error {
  constructor(message, userMessage) {
    super(message);
    this.userMessage = userMessage;
  }
}

/**
 * @param {string} base64   image or PDF bytes, base64
 * @param {string} mimeType image/jpeg | image/png | image/webp | application/pdf
 * @param {string} apiKey   GEMINI_API_KEY
 * @returns {Promise<object>} raw parsed JSON (unsanitised)
 */
async function readBillWithGemini(base64, mimeType, apiKey) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
  let response;
  try {
    response = await fetch(GEMINI_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType, data: base64 } },
              { text: 'Transcribe this pharmacy bill following the rules exactly. Return only the JSON object.' },
            ],
          },
        ],
        generationConfig: {
          temperature: 0,
          topP: 0.1,
          maxOutputTokens: 8192,
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
          thinkingConfig: { thinkingBudget: 0 },
        },
      }),
    });
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new BillReadError('Gemini timeout', 'The AI took too long. Send the photo again.');
    }
    throw new BillReadError(`Gemini network error: ${err.message}`, 'Could not reach the AI service. Try again.');
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    if (response.status === 429) {
      throw new BillReadError(`Gemini 429: ${detail.slice(0, 300)}`, 'AI limit reached. Wait a minute and send again.');
    }
    throw new BillReadError(
      `Gemini HTTP ${response.status}: ${detail.slice(0, 300)}`,
      response.status === 400 || response.status === 403
        ? 'AI rejected the request. Check GEMINI_API_KEY on the server.'
        : 'AI service error. Try again.',
    );
  }

  const payload = await response.json();
  if (payload && payload.promptFeedback && payload.promptFeedback.blockReason) {
    throw new BillReadError(`Gemini blocked: ${payload.promptFeedback.blockReason}`, 'The AI could not process this image.');
  }
  const candidate = payload && payload.candidates && payload.candidates[0];
  const text = ((candidate && candidate.content && candidate.content.parts) || [])
    .map((p) => p.text || '')
    .join('')
    .trim();
  if (!text) throw new BillReadError('Gemini empty response', 'Could not read anything. Send a clearer photo.');
  try {
    return JSON.parse(text);
  } catch {
    throw new BillReadError('Gemini returned invalid JSON', 'The AI returned bad data. Send the photo again.');
  }
}

module.exports = { readBillWithGemini, BillReadError, GEMINI_MODEL };
