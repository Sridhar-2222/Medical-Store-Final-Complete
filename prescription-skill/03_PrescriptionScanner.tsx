// =====================================================================
// 03_PrescriptionScanner.tsx
// Mobile-first prescription scanner: camera -> on-device compression ->
// extract-prescription Edge Function -> colour-coded confirmation cards
// -> "Confirm & Add to Order" (logs pharmacist corrections).
//
// Requirements: React 18+, Tailwind CSS 3+, @supabase/supabase-js 2.x
//
// Usage:
//   import { createClient } from "@supabase/supabase-js";
//   import PrescriptionScanner from "./PrescriptionScanner";
//   const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY);
//   <PrescriptionScanner supabase={supabase} onConfirm={(lines) => addToOrder(lines)} />
// =====================================================================

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FunctionsHttpError,
  type Session,
  type SupabaseClient,
} from "@supabase/supabase-js";

// ---------------------------------------------------------------------
// Contract types (mirror supabase/functions/extract-prescription)
// ---------------------------------------------------------------------
type MatchStatus = "auto_matched" | "needs_review" | "manual_required";
type DosageForm = "Tab" | "Cap" | "Syp" | "Inj" | "Oint" | "Drops" | "Other";

export interface SkuCandidate {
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

export interface ExtractedItem {
  line_no: number;
  raw_drug_name: string;
  strength: string | null;
  dosage_form: DosageForm;
  frequency: string | null;
  daily_doses: number | null;
  duration_days: number | null;
  prescribed_quantity: number | null;
  calculated_units: number | null;
  ai_confidence: number;
  status: MatchStatus;
  route_reason: string;
  top_similarity: number;
  selected_sku_id: string | null;
  candidates: SkuCandidate[];
}

export interface ExtractResponse {
  request_id: string;
  model: string;
  is_prescription: boolean;
  items: ExtractedItem[];
  summary: { total: number; auto_matched: number; needs_review: number; manual_required: number };
  warnings: string[];
  timings_ms: { gemini: number; matching: number; total: number };
}

export interface ConfirmedOrderLine {
  sku_id: string;
  brand_name: string;
  salt_composition: string;
  pack_label: string;
  pack_size: number;
  mrp: number;
  quantity: number;
  quantity_unit: "units" | "packs";
  packs_equivalent: number;
  line_total: number;
  raw_ai_text: string | null;
  match_status: MatchStatus | "added_manually";
  frequency: string | null;
  duration_days: number | null;
}

export interface PrescriptionScannerProps {
  supabase: SupabaseClient;
  onConfirm: (lines: ConfirmedOrderLine[]) => void | Promise<void>;
}

interface LineState {
  key: string;
  item: ExtractedItem | null; // null = pharmacist added a missing medicine
  selected: SkuCandidate | null;
  quantity: number;
  removed: boolean;
  searchOpen: boolean;
}

type Phase = "idle" | "compressing" | "extracting" | "review" | "submitting" | "done";

// ---------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------
const MAX_WIDTH = 1280;
const JPEG_QUALITY = 0.8;
const SEARCH_DEBOUNCE_MS = 250;

const STATUS_STYLE: Record<MatchStatus | "added_manually", { label: string; badge: string; card: string }> = {
  auto_matched: {
    label: "Auto-matched",
    badge: "bg-green-100 text-green-800 ring-green-600/30",
    card: "border-green-500",
  },
  needs_review: {
    label: "Needs review",
    badge: "bg-amber-100 text-amber-900 ring-amber-600/30",
    card: "border-amber-500",
  },
  manual_required: {
    label: "Manual required",
    badge: "bg-red-100 text-red-800 ring-red-600/30",
    card: "border-red-500",
  },
  added_manually: {
    label: "Added by you",
    badge: "bg-slate-100 text-slate-800 ring-slate-500/30",
    card: "border-slate-400",
  },
};

// ---------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------
function isLooseUnitForm(form: string): boolean {
  return form === "Tab" || form === "Cap";
}

/** Doctor's circled quantity wins, then frequency × days, then one pack. */
function defaultQuantity(sku: SkuCandidate, item: ExtractedItem | null): number {
  const loose = isLooseUnitForm(sku.dosage_form);
  const itemIsLoose = item ? isLooseUnitForm(item.dosage_form) : loose;
  if (item?.prescribed_quantity && item.prescribed_quantity > 0 && itemIsLoose === loose) {
    return item.prescribed_quantity;
  }
  if (!loose) return 1;
  if (item?.calculated_units && item.calculated_units > 0) return item.calculated_units;
  return sku.pack_size;
}

function lineTotal(sku: SkuCandidate, quantity: number): number {
  const value = isLooseUnitForm(sku.dosage_form)
    ? (sku.mrp / sku.pack_size) * quantity
    : sku.mrp * quantity;
  return Math.round(value * 100) / 100;
}

function formatInr(value: number): string {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(value);
}

function rawText(item: ExtractedItem): string {
  return [item.raw_drug_name, item.strength].filter(Boolean).join(" ").slice(0, 200);
}

function newKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("This file is not a readable image."));
    };
    img.src = url;
  });
}

/** Resize to max 1280px wide and re-encode as JPEG 0.8 on the device. */
async function compressImage(file: File): Promise<{ base64: string; previewUrl: string; bytes: number }> {
  let source: CanvasImageSource;
  let width: number;
  let height: number;
  let bitmap: ImageBitmap | null = null;

  if (typeof createImageBitmap === "function") {
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      bitmap = null;
    }
  }
  if (bitmap) {
    source = bitmap;
    width = bitmap.width;
    height = bitmap.height;
  } else {
    const img = await loadImageElement(file);
    source = img;
    width = img.naturalWidth;
    height = img.naturalHeight;
  }
  if (!width || !height) throw new Error("This file is not a readable image.");

  const scale = Math.min(1, MAX_WIDTH / width);
  const targetW = Math.round(width * scale);
  const targetH = Math.round(height * scale);

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Image compression is not supported on this device.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, targetW, targetH);
  bitmap?.close();

  const dataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  return { base64, previewUrl: dataUrl, bytes: Math.floor((base64.length * 3) / 4) };
}

async function readFunctionError(error: unknown): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = await error.context.json();
      if (body && typeof body.error === "string") return body.error;
    } catch {
      return "The server returned an unreadable error.";
    }
  }
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please retry.";
}

// ---------------------------------------------------------------------
// Small UI pieces
// ---------------------------------------------------------------------
function Spinner({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
    </svg>
  );
}

function StatusBadge({ status }: { status: MatchStatus | "added_manually" }) {
  const s = STATUS_STYLE[status];
  return (
    <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${s.badge}`}>
      {s.label}
    </span>
  );
}

function SkuSummary({ sku }: { sku: SkuCandidate }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-base font-semibold text-slate-900">{sku.brand_name}</p>
      <p className="truncate text-sm text-slate-600">{sku.salt_composition}</p>
      <p className="text-sm text-slate-500">
        {sku.pack_label} · MRP {formatInr(sku.mrp)}
      </p>
    </div>
  );
}

function QuantityStepper({
  sku,
  value,
  onChange,
}: {
  sku: SkuCandidate;
  value: number;
  onChange: (next: number) => void;
}) {
  const loose = isLooseUnitForm(sku.dosage_form);
  const unitLabel = loose ? (sku.dosage_form === "Cap" ? "caps" : "tabs") : "packs";
  const step = 1;
  const packs = loose ? value / sku.pack_size : value;

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-2">
      <button
        type="button"
        onClick={() => onChange(Math.max(1, value - step))}
        className="h-12 w-12 shrink-0 rounded-xl bg-white text-2xl font-bold text-slate-700 shadow-sm ring-1 ring-slate-200 active:bg-slate-100 disabled:opacity-40"
        disabled={value <= 1}
        aria-label="Decrease quantity"
      >
        −
      </button>
      <div className="flex flex-1 flex-col items-center">
        <div className="flex items-baseline gap-1">
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={9999}
            value={value}
            onChange={(e) => {
              const n = Math.floor(Number(e.target.value));
              if (Number.isFinite(n)) onChange(Math.min(9999, Math.max(1, n)));
            }}
            className="w-20 rounded-lg border border-slate-300 bg-white py-1 text-center text-xl font-bold text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
            aria-label={`Quantity in ${unitLabel}`}
          />
          <span className="text-sm font-medium text-slate-600">{unitLabel}</span>
        </div>
        <p className="mt-0.5 text-xs text-slate-500">
          {loose ? `≈ ${packs % 1 === 0 ? packs : packs.toFixed(1)} strip(s) · ` : ""}
          {formatInr(lineTotal(sku, value))}
        </p>
      </div>
      <button
        type="button"
        onClick={() => onChange(Math.min(9999, value + step))}
        className="h-12 w-12 shrink-0 rounded-xl bg-white text-2xl font-bold text-slate-700 shadow-sm ring-1 ring-slate-200 active:bg-slate-100"
        aria-label="Increase quantity"
      >
        +
      </button>
    </div>
  );
}

function SkuSearch({
  supabase,
  initialQuery,
  autoFocus,
  onPick,
}: {
  supabase: SupabaseClient;
  initialQuery: string;
  autoFocus: boolean;
  onPick: (sku: SkuCandidate) => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<SkuCandidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestSeq = useRef(0);

  useEffect(() => {
    const text = query.trim();
    if (text.length < 2) {
      setResults([]);
      setLoading(false);
      setError(null);
      return;
    }
    const seq = ++requestSeq.current;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      const { data, error: rpcError } = await supabase.rpc("search_medicine_sku", {
        search_text: text,
        result_limit: 8,
      });
      if (seq !== requestSeq.current) return;
      setLoading(false);
      if (rpcError) {
        setError("Search failed. Check your connection.");
        setResults([]);
        return;
      }
      setError(null);
      setResults(
        ((data ?? []) as SkuCandidate[]).map((c) => ({
          ...c,
          pack_size: Number(c.pack_size),
          mrp: Number(c.mrp),
          similarity_score: Number(c.similarity_score),
        })),
      );
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [query, supabase]);

  return (
    <div className="space-y-2">
      <div className="relative">
        <input
          type="search"
          value={query}
          autoFocus={autoFocus}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search brand or salt, e.g. Dolo or Paracetamol"
          className="h-12 w-full rounded-xl border border-slate-300 bg-white px-4 pr-10 text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
        />
        {loading && (
          <span className="absolute right-3 top-3 text-slate-400">
            <Spinner className="h-5 w-5" />
          </span>
        )}
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
      {!loading && !error && query.trim().length >= 2 && results.length === 0 && (
        <p className="text-sm text-slate-500">No medicine found in your catalog.</p>
      )}
      <ul className="space-y-2">
        {results.map((sku) => (
          <li key={sku.sku_id}>
            <button
              type="button"
              onClick={() => onPick(sku)}
              className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left active:bg-blue-50"
            >
              <SkuSummary sku={sku} />
              <span className="shrink-0 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white">Select</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PrescriptionLineCard({
  supabase,
  line,
  onSelect,
  onQuantity,
  onToggleRemove,
  onToggleSearch,
}: {
  supabase: SupabaseClient;
  line: LineState;
  onSelect: (sku: SkuCandidate) => void;
  onQuantity: (q: number) => void;
  onToggleRemove: () => void;
  onToggleSearch: (open: boolean) => void;
}) {
  const { item, selected, removed, searchOpen } = line;
  const status: MatchStatus | "added_manually" = item ? item.status : "added_manually";
  const style = STATUS_STYLE[status];

  if (removed) {
    return (
      <div className="flex items-center justify-between rounded-2xl border border-dashed border-slate-300 bg-white p-4">
        <p className="truncate text-sm text-slate-500 line-through">
          {item ? rawText(item) : selected?.brand_name ?? "Added medicine"}
        </p>
        <button
          type="button"
          onClick={onToggleRemove}
          className="h-11 shrink-0 rounded-xl px-4 text-sm font-semibold text-blue-700 active:bg-blue-50"
        >
          Undo
        </button>
      </div>
    );
  }

  return (
    <article className={`space-y-3 rounded-2xl border-l-8 bg-white p-4 shadow-sm ring-1 ring-slate-200 ${style.card}`}>
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <StatusBadge status={status} />
          {item && (
            <p className="text-sm text-slate-700">
              <span className="font-semibold">Rx {item.line_no}:</span>{" "}
              <span className="font-mono">
                {item.dosage_form !== "Other" ? `${item.dosage_form} ` : ""}
                {rawText(item)}
              </span>
            </p>
          )}
          {item && (
            <p className="text-xs text-slate-500">
              {[
                item.frequency,
                item.duration_days ? `${item.duration_days} days` : null,
                item.prescribed_quantity ? `Rx qty ${item.prescribed_quantity}` : null,
                `AI read ${Math.round(item.ai_confidence * 100)}%`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onToggleRemove}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-400 active:bg-slate-100"
          aria-label="Remove this line"
        >
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </header>

      {item && item.status !== "auto_matched" && (
        <p className="text-xs text-slate-500">{item.route_reason}</p>
      )}

      {/* AMBER: 1-tap radio pills of the top 3 catalog matches */}
      {item?.status === "needs_review" && !searchOpen && (
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-semibold text-amber-900">Tap the correct medicine</legend>
          {item.candidates.map((c) => {
            const checked = selected?.sku_id === c.sku_id;
            return (
              <label
                key={c.sku_id}
                className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-full border-2 px-4 py-2 ${
                  checked ? "border-amber-500 bg-amber-50" : "border-slate-200 bg-white"
                }`}
              >
                <input
                  type="radio"
                  name={`line-${line.key}`}
                  value={c.sku_id}
                  checked={checked}
                  onChange={() => onSelect(c)}
                  className="h-5 w-5 shrink-0 accent-amber-600"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-slate-900">{c.brand_name}</span>
                  <span className="block truncate text-xs text-slate-600">
                    {c.pack_label} · {formatInr(c.mrp)}
                  </span>
                </span>
                <span className="shrink-0 text-xs font-medium text-slate-500">{Math.round(c.similarity_score * 100)}%</span>
              </label>
            );
          })}
          {selected && !item.candidates.some((c) => c.sku_id === selected.sku_id) && (
            <div className="rounded-xl border-2 border-amber-500 bg-amber-50 p-3">
              <SkuSummary sku={selected} />
            </div>
          )}
          <button
            type="button"
            onClick={() => onToggleSearch(true)}
            className="h-12 w-full rounded-xl text-sm font-semibold text-blue-700 active:bg-blue-50"
          >
            None of these — search catalog
          </button>
        </fieldset>
      )}

      {/* GREEN (or any selected line not in amber pill mode): selected SKU */}
      {selected && !searchOpen && item?.status !== "needs_review" && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3">
          <SkuSummary sku={selected} />
          <button
            type="button"
            onClick={() => onToggleSearch(true)}
            className="h-11 shrink-0 rounded-xl px-3 text-sm font-semibold text-blue-700 active:bg-blue-100"
          >
            Change
          </button>
        </div>
      )}

      {/* RED (or Change / None of these): instant search, never auto-filled */}
      {(searchOpen || !selected) && !(item?.status === "needs_review" && !searchOpen) && (
        <div className="space-y-2">
          {item?.status === "manual_required" && !selected && (
            <p className="text-sm font-medium text-red-800">
              Could not verify this medicine. Read the paper and search below.
            </p>
          )}
          <SkuSearch
            supabase={supabase}
            initialQuery={item ? item.raw_drug_name : ""}
            autoFocus={searchOpen}
            onPick={(sku) => {
              onSelect(sku);
              onToggleSearch(false);
            }}
          />
          {searchOpen && (
            <button
              type="button"
              onClick={() => onToggleSearch(false)}
              className="h-11 w-full rounded-xl text-sm font-semibold text-slate-600 active:bg-slate-100"
            >
              Cancel
            </button>
          )}
        </div>
      )}

      {selected && !searchOpen && (
        <QuantityStepper sku={selected} value={line.quantity} onChange={onQuantity} />
      )}
    </article>
  );
}

// ---------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------
export default function PrescriptionScanner({ supabase, onConfirm }: PrescriptionScannerProps) {
  const [session, setSession] = useState<Session | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [lines, setLines] = useState<LineState[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [lastTimings, setLastTimings] = useState<ExtractResponse["timings_ms"] | null>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setAuthChecked(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [supabase]);

  useEffect(() => {
    if (phase !== "compressing" && phase !== "extracting") return;
    const started = performance.now();
    const timer = window.setInterval(() => setElapsedMs(performance.now() - started), 100);
    return () => window.clearInterval(timer);
  }, [phase]);

  const reset = useCallback(() => {
    setPhase("idle");
    setPreviewUrl(null);
    setLines([]);
    setWarnings([]);
    setError(null);
    setLastTimings(null);
    if (cameraInput.current) cameraInput.current.value = "";
    if (galleryInput.current) galleryInput.current.value = "";
  }, []);

  const handleFile = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      setError(null);
      setNotice(null);
      setWarnings([]);
      setLines([]);
      setPhase("compressing");

      try {
        const compressed = await compressImage(file);
        setPreviewUrl(compressed.previewUrl);
        setPhase("extracting");

        const { data, error: fnError } = await supabase.functions.invoke<ExtractResponse>("extract-prescription", {
          body: { image_base64: compressed.base64, mime_type: "image/jpeg" },
        });
        if (fnError) throw new Error(await readFunctionError(fnError));
        if (!data || !Array.isArray(data.items)) throw new Error("The server returned an empty result.");

        setLastTimings(data.timings_ms);
        setWarnings(data.warnings ?? []);
        setLines(
          data.items.map((item) => {
            const autoSku =
              item.status === "auto_matched"
                ? item.candidates.find((c) => c.sku_id === item.selected_sku_id) ?? null
                : null;
            return {
              key: newKey(),
              item,
              selected: autoSku,
              quantity: autoSku ? defaultQuantity(autoSku, item) : 1,
              removed: false,
              searchOpen: false,
            };
          }),
        );
        setPhase("review");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not read the prescription.");
        setPreviewUrl(null);
        setPhase("idle");
      } finally {
        if (cameraInput.current) cameraInput.current.value = "";
        if (galleryInput.current) galleryInput.current.value = "";
      }
    },
    [supabase],
  );

  const updateLine = useCallback((key: string, patch: (l: LineState) => Partial<LineState>) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch(l) } : l)));
  }, []);

  const addManualLine = useCallback(() => {
    setLines((prev) => [
      ...prev,
      { key: newKey(), item: null, selected: null, quantity: 1, removed: false, searchOpen: false },
    ]);
  }, []);

  const activeLines = useMemo(() => lines.filter((l) => !l.removed), [lines]);
  const unresolvedCount = activeLines.filter((l) => !l.selected).length;
  const orderTotal = useMemo(
    () => activeLines.reduce((sum, l) => (l.selected ? sum + lineTotal(l.selected, l.quantity) : sum), 0),
    [activeLines],
  );
  const counts = useMemo(
    () => ({
      auto: lines.filter((l) => l.item?.status === "auto_matched").length,
      review: lines.filter((l) => l.item?.status === "needs_review").length,
      manual: lines.filter((l) => l.item?.status === "manual_required").length,
    }),
    [lines],
  );

  const confirmOrder = useCallback(async () => {
    if (!session || unresolvedCount > 0 || activeLines.length === 0) return;
    setPhase("submitting");
    setError(null);

    const confirmed: ConfirmedOrderLine[] = activeLines.map((l) => {
      const sku = l.selected as SkuCandidate;
      const loose = isLooseUnitForm(sku.dosage_form);
      return {
        sku_id: sku.sku_id,
        brand_name: sku.brand_name,
        salt_composition: sku.salt_composition,
        pack_label: sku.pack_label,
        pack_size: sku.pack_size,
        mrp: sku.mrp,
        quantity: l.quantity,
        quantity_unit: loose ? "units" : "packs",
        packs_equivalent: loose ? Math.round((l.quantity / sku.pack_size) * 100) / 100 : l.quantity,
        line_total: lineTotal(sku, l.quantity),
        raw_ai_text: l.item ? rawText(l.item) : null,
        match_status: l.item ? l.item.status : "added_manually",
        frequency: l.item?.frequency ?? null,
        duration_days: l.item?.duration_days ?? null,
      };
    });

    // Learning loop: log every line where the pharmacist's choice differs
    // from the AI's top suggestion, and every manual search confirmation.
    const corrections = activeLines
      .filter((l): l is LineState & { item: ExtractedItem; selected: SkuCandidate } => !!l.item && !!l.selected)
      .filter((l) => {
        const suggested = l.item.selected_sku_id ?? l.item.candidates[0]?.sku_id ?? null;
        return l.item.status === "manual_required" || l.selected.sku_id !== suggested;
      })
      .map((l) => ({
        pharmacy_id: session.user.id,
        raw_ai_text: rawText(l.item),
        confirmed_sku_id: l.selected.sku_id,
        suggested_sku_id: l.item.selected_sku_id ?? l.item.candidates[0]?.sku_id ?? null,
        match_status: l.item.status,
      }));

    let correctionWarning: string | null = null;
    if (corrections.length > 0) {
      const { error: insertError } = await supabase.from("prescription_corrections").insert(corrections);
      if (insertError) correctionWarning = "Order added, but corrections could not be saved for learning.";
    }

    try {
      await onConfirm(confirmed);
      setPhase("done");
      setNotice(
        correctionWarning ??
          `${confirmed.length} item(s) added to order${corrections.length ? ` · ${corrections.length} correction(s) saved` : ""}.`,
      );
      setLines([]);
      setPreviewUrl(null);
      setWarnings([]);
    } catch (err) {
      setPhase("review");
      setError(err instanceof Error ? err.message : "Could not add items to the order.");
    }
  }, [session, unresolvedCount, activeLines, supabase, onConfirm]);

  // -------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------
  const busy = phase === "compressing" || phase === "extracting";

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col bg-slate-100">
      <header className="sticky top-0 z-10 flex items-center justify-between bg-white/95 px-4 py-3 shadow-sm backdrop-blur">
        <h1 className="text-lg font-bold text-slate-900">Scan Prescription</h1>
        {(phase === "review" || phase === "done") && (
          <button
            type="button"
            onClick={reset}
            className="h-11 rounded-xl px-3 text-sm font-semibold text-blue-700 active:bg-blue-50"
          >
            New scan
          </button>
        )}
      </header>

      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />
      <input
        ref={galleryInput}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />

      <main className="flex-1 space-y-4 px-4 pb-36 pt-4">
        {!authChecked && (
          <div className="flex justify-center py-16 text-slate-500">
            <Spinner />
          </div>
        )}

        {authChecked && !session && (
          <div className="rounded-2xl bg-white p-6 text-center shadow-sm">
            <p className="text-base font-semibold text-slate-900">Sign in required</p>
            <p className="mt-1 text-sm text-slate-600">
              Log in with your pharmacy account to scan prescriptions.
            </p>
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">
            {error}
          </div>
        )}

        {notice && phase === "done" && (
          <div role="status" className="rounded-2xl border border-green-200 bg-green-50 p-4 text-sm font-medium text-green-800">
            {notice}
          </div>
        )}

        {authChecked && session && (phase === "idle" || phase === "done") && (
          <section className="space-y-3">
            <button
              type="button"
              onClick={() => cameraInput.current?.click()}
              className="flex h-40 w-full flex-col items-center justify-center gap-2 rounded-3xl bg-blue-600 text-white shadow-lg active:bg-blue-700"
            >
              <svg viewBox="0 0 24 24" className="h-12 w-12" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path strokeLinejoin="round" d="M3 8a2 2 0 012-2h2l1.5-2h7L17 6h2a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V8z" />
                <circle cx="12" cy="13" r="4" />
              </svg>
              <span className="text-xl font-bold">Take Photo</span>
              <span className="text-sm text-blue-100">Flat paper · good light · fill the frame</span>
            </button>
            <button
              type="button"
              onClick={() => galleryInput.current?.click()}
              className="h-14 w-full rounded-2xl bg-white text-base font-semibold text-slate-800 shadow-sm ring-1 ring-slate-200 active:bg-slate-50"
            >
              Upload from Gallery
            </button>
            <p className="px-2 text-center text-xs text-slate-500">
              Photo is compressed on this phone. Patient and doctor details are not stored.
            </p>
          </section>
        )}

        {busy && (
          <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm">
            {previewUrl && (
              <img src={previewUrl} alt="Prescription preview" className="max-h-64 w-full rounded-xl object-contain opacity-60" />
            )}
            <div className="flex items-center justify-center gap-3 py-2 text-blue-700">
              <Spinner />
              <span className="text-base font-semibold">
                {phase === "compressing" ? "Preparing photo…" : "Reading prescription…"}
              </span>
              <span className="font-mono text-sm text-slate-500">{(elapsedMs / 1000).toFixed(1)}s</span>
            </div>
            <div className="space-y-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-20 animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          </section>
        )}

        {(phase === "review" || phase === "submitting") && (
          <section className="space-y-3">
            {previewUrl && (
              <details className="rounded-2xl bg-white p-3 shadow-sm">
                <summary className="flex h-8 cursor-pointer items-center text-sm font-semibold text-slate-700">
                  View prescription photo
                </summary>
                <img src={previewUrl} alt="Prescription" className="mt-2 w-full rounded-xl" />
              </details>
            )}

            <div className="flex flex-wrap gap-2 text-xs font-semibold">
              <span className="rounded-full bg-green-100 px-3 py-1 text-green-800">{counts.auto} matched</span>
              <span className="rounded-full bg-amber-100 px-3 py-1 text-amber-900">{counts.review} review</span>
              <span className="rounded-full bg-red-100 px-3 py-1 text-red-800">{counts.manual} manual</span>
              {lastTimings && (
                <span className="rounded-full bg-slate-200 px-3 py-1 text-slate-700">
                  {(lastTimings.total / 1000).toFixed(1)}s
                </span>
              )}
            </div>

            {warnings.map((w) => (
              <div key={w} className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                {w}
              </div>
            ))}

            {lines.map((line) => (
              <PrescriptionLineCard
                key={line.key}
                supabase={supabase}
                line={line}
                onSelect={(sku) =>
                  updateLine(line.key, (l) => ({
                    selected: sku,
                    quantity: l.selected?.sku_id === sku.sku_id ? l.quantity : defaultQuantity(sku, l.item),
                  }))
                }
                onQuantity={(q) => updateLine(line.key, () => ({ quantity: q }))}
                onToggleRemove={() => updateLine(line.key, (l) => ({ removed: !l.removed }))}
                onToggleSearch={(open) => updateLine(line.key, () => ({ searchOpen: open }))}
              />
            ))}

            <button
              type="button"
              onClick={addManualLine}
              className="h-14 w-full rounded-2xl border-2 border-dashed border-slate-300 bg-white text-base font-semibold text-slate-700 active:bg-slate-50"
            >
              + Add missing medicine
            </button>
          </section>
        )}
      </main>

      {(phase === "review" || phase === "submitting") && (
        <footer className="fixed inset-x-0 bottom-0 z-20 mx-auto w-full max-w-md bg-white/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-4px_12px_rgba(0,0,0,0.08)] backdrop-blur">
          {unresolvedCount > 0 && (
            <p className="mb-2 text-center text-sm font-medium text-red-700">
              Select a medicine for {unresolvedCount} line{unresolvedCount > 1 ? "s" : ""} to continue
            </p>
          )}
          <button
            type="button"
            onClick={confirmOrder}
            disabled={phase === "submitting" || unresolvedCount > 0 || activeLines.length === 0}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-green-600 text-lg font-bold text-white shadow-lg active:bg-green-700 disabled:bg-slate-300 disabled:text-slate-500 disabled:shadow-none"
          >
            {phase === "submitting" ? (
              <>
                <Spinner className="h-5 w-5" /> Adding…
              </>
            ) : (
              <>
                Confirm &amp; Add to Order · {activeLines.length} · {formatInr(orderTotal)}
              </>
            )}
          </button>
        </footer>
      )}
    </div>
  );
}
