---
name: prescription-sku-extraction
description: Maintain or extend the Prescription-to-SKU Extraction module (Gemini 2.5 Flash vision -> pg_trgm validation gate -> pharmacist confirmation cards -> correction log). Use for any change to prescription scanning, the extract-prescription Edge Function, match_medicine_sku / search_medicine_sku RPCs, medicine_master, prescription_corrections, match thresholds, or the PrescriptionScanner React component.
---

# Prescription-to-SKU Extraction Skill (04_SKILL.md)

Converts a phone photo of an Indian doctor's prescription (handwritten or printed) into
verified medicine order lines. The AI only **reads**; the database **decides**; the
pharmacist **confirms**. No drug name produced by the AI ever reaches an order without
passing the deterministic catalog gate.

## Files

| # | Path | Role |
|---|------|------|
| 01 | `prescription-skill/01_supabase_schema.sql` | pg_trgm, `normalize_drug_text`, `medicine_master` (+GIN trigram indexes, 10 seed SKUs), `prescription_corrections`, `match_medicine_sku`, `search_medicine_sku`, RLS + grants. Idempotent. |
| 02 | `supabase/functions/extract-prescription/index.ts` | Edge Function: auth, image validation, Gemini call, sanitising, RPC matching, routing. |
| 03 | `prescription-skill/03_PrescriptionScanner.tsx` | Mobile React + Tailwind UI: capture, compress, cards, quantity, confirm, correction logging. |
| 04 | `.claude/skills/prescription-sku-extraction/SKILL.md` | This contract. |

## Pipeline

```
Camera/Gallery ─► compress on device (≤1280px wide, JPEG q0.8) ─► base64
   ─► POST extract-prescription  (Bearer = signed-in pharmacy user)
        1. auth.getUser(token)                      401 if invalid
        2. validate image (jpeg/png/webp, 2 KB–4 MB)
        3. Gemini 2.5 Flash, temperature 0, thinkingBudget 0,
           responseMimeType application/json + strict responseSchema
        4. sanitizeLine(): clamp/clean every field, recompute dose maths
        5. match_medicine_sku(drug_name, strength, 3)  per line, in parallel
        6. routeLine(): deterministic status per line
   ◄─ ExtractResponse
UI cards ─► pharmacist resolves every line ─► insert prescription_corrections ─► onConfirm(lines)
```

## Gemini prompt rules (do not weaken)

1. **PII stripping**: never output patient name/age/sex/phone/address/IDs, doctor name,
   registration no., clinic header/footer, signature, diagnosis, vitals or dates. The
   response schema has no field for them.
2. **Only medicine lines**: lines after `Rx` or starting with a dosage form. Ignore
   investigations (CBC, LFT, X-ray…), advice and diagnoses.
3. **Literal transcription**: `raw_drug_name` is what is written (brand number/suffix kept,
   form prefix dropped). The model must not "correct" to a brand it guesses — uncertainty is
   expressed only through a lower `ai_confidence`.
4. **Schema fields** (all required, nullable where shown):
   `raw_drug_name` string · `strength` string|null · `dosage_form` enum
   `Tab|Cap|Syp|Inj|Oint|Drops|Other` · `frequency` string|null · `daily_doses` number|null ·
   `duration_days` integer|null · `prescribed_quantity` integer|null ·
   `calculated_units` integer|null · `ai_confidence` 0–1.
   Wrapped in `{ is_prescription: boolean, medicines: [...] }`.
5. **Indian shorthand**: OD=1, BD=2, TDS=3, QID=4, HS=1, `1-0-1`=2, `1-1-1`=3, `0-0-1`=1,
   `½-0-½`=1, SOS/STAT/PRN/weekly/L/A = null. BF/BBF/AF are meal timing, appended to `frequency`.
6. **Timeline notation** (Telangana/AP): a line = morning→night, a `0`/`o`/`1` on it = a dose
   at that position. `0——0`→`1-0-1`, `0———`→`1-0-0`, `———0`→`0-0-1`, `——0——`→`0-1-0`.
7. **Circled number = total quantity to dispense** → `prescribed_quantity` (tabs/caps for
   Tab/Cap, packs for everything else). null if overwritten. Never derived.
8. **Brace durations**: `} 20 days` applies to every grouped line. "R/A 10 days" (review
   after) is NOT a duration.
9. **Ignore**: medicine strips/boxes lying on the paper, list numbering, non-English script,
   C/O complaints, fibre diet etc. Skip a line only if the drug name is fully struck through.
   Products inside instructions are kept ("Betadine gargle", "Sitz bath with Betadine").
10. Syrup per-dose volume ("15 ml") goes in `frequency` ("15 ml HS"), never in `strength`.

## Server-side sanitising (never trust model output)

- `daily_doses` is **recomputed** by `parseDailyDoses(frequency)`; the model's value is used
  only when the parser returns null and the value is in (0, 8].
- `calculated_units = ceil(daily_doses × duration_days)` only for Tab/Cap; else null.
  The model's `calculated_units` is always discarded.
- `prescribed_quantity` outside 1–1000 → null.
- `duration_days` outside 1–365 → null. `ai_confidence` clamped to [0,1], missing → 0.
- Unknown `dosage_form` → `Other`. Names shorter than 2 chars dropped. Max 25 lines.
- Logs contain counts and timings only — never image data or medicine text.

## Deterministic gate

### Normalisation (`normalize_drug_text`, SQL, IMMUTABLE)
lower-case → strip units glued to numbers (`650mg`→`650`) → remove form words
(tab, cap, syp, syrup, inj, oint, cream, gel, drops, gtt, lotion…) → non-alphanumerics
to spaces (`Pan-D`→`pan d`) → collapse spaces. Used for **both** the stored
`brand_norm`/`salt_norm` columns and RPC input, so comparisons are like-for-like.

### RPC contract — `match_medicine_sku`

```sql
match_medicine_sku(drug_name text, strength text default null, match_limit int default 3)
returns table (sku_id uuid, brand_name text, salt_composition text, dosage_form text,
               pack_size int, pack_label text, mrp numeric,
               similarity_score real, match_source text)  -- 'brand' | 'salt'
```
- Score = max of `similarity()` over {name, name+strength} × {brand_norm, salt_norm}.
- Candidate pre-filter: `pg_trgm.similarity_threshold = 0.3` (uses GIN index via `%`).
- Ordered by score desc, brand score desc, brand_name. Limit clamped to 1–10.
- Plain `similarity()` is deliberate: `word_similarity()` would score "Pan" 1.0 against
  "Pan-D" and auto-fill the wrong drug.
- `SECURITY INVOKER`; executable by `authenticated` and `service_role` only.

### RPC contract — `search_medicine_sku`
```sql
search_medicine_sku(search_text text, result_limit int default 8)  -- same columns
```
Prefix/substring/word-similarity search (threshold 0.4) for the manual search box. Never
used for automatic selection.

### Routing (`routeLine` in the Edge Function) — the only place a SKU is auto-selected

| Status | Rule | UI |
|--------|------|----|
| `auto_matched` | top `similarity_score ≥ 0.85` **and** `match_source = 'brand'` **and** `ai_confidence ≥ 0.70` **and** (no 2nd candidate or gap ≥ 0.05) **and** every number written on the Rx appears in the SKU's brand/salt text | Green badge, SKU pre-selected, "Change" opens search |
| `needs_review` | top score `≥ 0.60` but any auto rule fails | Amber badge, top-3 radio pills, **nothing pre-selected**, "None of these — search" |
| `manual_required` | top score `< 0.60` or no candidate | Red badge, raw AI text + instant search, **candidates array is empty** |

`route_reason` explains the routing in plain words and is shown on amber/red cards.

Constants live at the top of `index.ts`:
`AUTO_MATCH_MIN_SIMILARITY=0.85`, `REVIEW_MIN_SIMILARITY=0.60`,
`AUTO_MATCH_MIN_AI_CONFIDENCE=0.70`, `AMBIGUITY_GAP=0.05`, `CANDIDATE_LIMIT=3`.

### Verified behaviour on seed data
| AI text (name, strength) | Result |
|---|---|
| Dolo, 650 mg (conf .95) | Dolo 650 · 1.00 · **auto** |
| Dolo, 650 mg (conf .50) | **review** (handwriting confidence) |
| Telma, 80 | Telma 40 · 0.67 · **review** (strength mismatch) |
| Paracetamol, 650mg | Dolo 650 · 1.00 salt · **review** (generic → brand is pharmacist's choice) |
| Augmentin, 625 | Augmentin 625 Duo · 0.78 · **review** |
| Pan-D / Pan, 40 | Pan-D 1.00 / Pan 40 1.00 · **auto** (each other at ≤0.67) |
| xyzabc | no candidates · **manual** |

Re-run these after any change to normalisation, thresholds or the RPC.

## Edge Function I/O

Request: `POST /functions/v1/extract-prescription`,
`Authorization: Bearer <user access token>`,
body `{ "image_base64": "<base64 or data URL>", "mime_type": "image/jpeg" }`.

Response 200:
```json
{
  "request_id": "uuid", "model": "gemini-2.5-flash", "is_prescription": true,
  "items": [{
    "line_no": 1, "raw_drug_name": "Dolo", "strength": "650 mg", "dosage_form": "Tab",
    "frequency": "1-0-1 AF", "daily_doses": 2, "duration_days": 5, "prescribed_quantity": 10,
    "calculated_units": 10,
    "ai_confidence": 0.93, "status": "auto_matched",
    "route_reason": "Catalog similarity 1.00 on brand name.", "top_similarity": 1,
    "selected_sku_id": "uuid",
    "candidates": [{ "sku_id": "uuid", "brand_name": "Dolo 650", "salt_composition": "Paracetamol 650mg",
      "dosage_form": "Tab", "pack_size": 15, "pack_label": "Strip of 15 tablets", "mrp": 33.6,
      "similarity_score": 1, "match_source": "brand" }]
  }],
  "summary": { "total": 1, "auto_matched": 1, "needs_review": 0, "manual_required": 0 },
  "warnings": [], "timings_ms": { "gemini": 1800, "matching": 40, "total": 2000 }
}
```
Errors: `{ "error": "<human message>", "request_id": "uuid" }` with 400/401/405/413/415/422/429/500/502/504.

## Default quantity in the UI

`prescribed_quantity` (if its unit type matches the chosen SKU) → else `calculated_units`
for Tab/Cap → else one strip (`pack_size` units) for Tab/Cap, 1 pack for other forms.

## Dry-run log

Real-prescription dry-runs live in `prescription-skill/dry-runs/`. Read the latest before
changing the prompt; add a new file after every prompt change. Never commit prescription
photos or patient details (the repository is public).

## Learning loop

On confirm, the UI inserts one `prescription_corrections` row per line where:
- status was `manual_required` (pharmacist searched), or
- the confirmed SKU differs from the AI's suggestion
  (`selected_sku_id` for green, `candidates[0]` for amber).

Row: `pharmacy_id` (= `auth.uid()`, enforced by RLS), `raw_ai_text` (name + strength,
≤200 chars, no PII), `confirmed_sku_id`, `suggested_sku_id`, `match_status`, `created_at`.
Lines the pharmacist added by hand are not logged (no AI text). A failed insert never
blocks the order.

Useful query — most common misreads:
```sql
select raw_ai_text, m.brand_name, count(*) from prescription_corrections c
join medicine_master m on m.id = c.confirmed_sku_id
group by 1,2 order by 3 desc limit 50;
```

## Invariants — any change that breaks one is a bug

1. No code path auto-selects a SKU except `routeLine` returning `auto_matched`.
2. `manual_required` responses carry `candidates: []`; the UI never pre-fills a red card.
3. Amber pills start unselected.
4. "Confirm & Add to Order" is disabled while any non-removed line has no SKU.
5. The same `normalize_drug_text` is used for stored columns and RPC input.
6. Gemini output is sanitised and dose maths recomputed before use.
7. Images and prescription text are never logged or stored server-side.
8. `anon` cannot read the catalog, call the RPCs, or write corrections.

## Extending safely

- **Add SKUs**: insert into `medicine_master` (brand_name as printed on the strip, e.g.
  `"Augmentin 625 Duo"`); `brand_norm`/`salt_norm` and indexes update automatically.
- **Use corrections as aliases**: add a `medicine_alias(alias text, sku_id uuid)` table
  with its own normalised GIN index and include it in `match_medicine_sku` as a third
  score source labelled `'alias'`; treat `'alias'` like `'brand'` in `routeLine` only after
  an alias is confirmed by ≥3 distinct pharmacies.
- **Change thresholds**: edit the constants in `index.ts`, update the tables in this file,
  re-run the verified-behaviour cases.
- **New dosage form**: update the enum in the SQL check constraint, `DOSAGE_FORMS` in the
  Edge Function, the `DosageForm` type in the component, and `normalize_drug_text` form words.
- **Model change**: keep `responseSchema`, temperature 0 and the system instruction; re-run a
  dry-run on real prescriptions and compare `ai_confidence` calibration before switching.
