# Prescription-to-SKU Extraction

Snap a prescription photo → verified medicine order lines. Full contract:
[`.claude/skills/prescription-sku-extraction/SKILL.md`](../.claude/skills/prescription-sku-extraction/SKILL.md).

| Deliverable | File |
|---|---|
| 01_supabase_schema.sql | [`prescription-skill/01_supabase_schema.sql`](01_supabase_schema.sql) |
| 02_edge_function_index.ts | [`supabase/functions/extract-prescription/index.ts`](../supabase/functions/extract-prescription/index.ts) |
| 03_PrescriptionScanner.tsx | [`prescription-skill/03_PrescriptionScanner.tsx`](03_PrescriptionScanner.tsx) |
| 04_SKILL.md | [`.claude/skills/prescription-sku-extraction/SKILL.md`](../.claude/skills/prescription-sku-extraction/SKILL.md) |

## Deploy

1. **Database** – Supabase Dashboard → SQL Editor → paste `01_supabase_schema.sql` → Run.
   The last result row should be `Dolo 650 | 1 | brand`.
2. **Gemini key** – Dashboard → Edge Functions → Secrets → add `GEMINI_API_KEY`
   (from Google AI Studio).
3. **Edge Function** – Dashboard → Edge Functions → Deploy a new function → name
   `extract-prescription` → paste `supabase/functions/extract-prescription/index.ts` → Deploy.
   CLI alternative: `supabase functions deploy extract-prescription`.
4. **Pharmacy login** – Dashboard → Authentication → Users → Add user (email + password)
   for each pharmacy. Scanning requires a signed-in user; `pharmacy_id` = that user's id.
5. **Frontend** – in a React + Tailwind app:
   ```tsx
   import { createClient } from "@supabase/supabase-js";
   import PrescriptionScanner from "./PrescriptionScanner";

   const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY);

   export default function App() {
     return <PrescriptionScanner supabase={supabase} onConfirm={(lines) => console.log(lines)} />;
   }
   ```
   Replace `console.log` with your order/billing insert.

MRPs in the seed rows are indicative — update them from your distributor price list.
