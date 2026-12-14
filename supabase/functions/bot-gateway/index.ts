// =====================================================================
// supabase/functions/bot-gateway/index.ts
//
// What the WhatsApp bot may ask Bharose Pharma (docs/bot-screens-standard.md §5).
// Called by the bot's server only, with the shared bot key. No user data is
// returned: role names, or a button address.
//
// The key: the bot project's secret PHARMA_BOT_GATEWAY_KEY. Only its SHA-256 (the
// DIGEST Supabase shows next to the secret) is kept here, so this file holds nothing
// secret. To change the key: save a new value in the bot project, put its DIGEST in
// KEY_DIGESTS (or the BOT_GATEWAY_DIGESTS secret, comma-separated) and redeploy.
// Secrets: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (automatic).
// Deploy with verify_jwt = false: the bot has no Supabase login, the key is checked here.
//
// POST  body field "key": the secret's value exactly as stored (not trimmed; it may hold
//       line breaks, which is why it goes in the body, not a header).
//   { "key": "…", "action": "who",       "phone": "9848022338" }   -> { "roles": ["chemist"] }
//   { "key": "…", "action": "open-link", "phone": "9848022338", "open": "stock" }
//        -> { "url": "https://…/app/?open=stock#bh=<code>", "signed_in": true,  "expires_in": 600 }
//        -> { "url": "https://…/app/?open=stock",           "signed_in": false }  (unknown number,
//           several accounts on one number, or too many codes asked for)
//   { "key": "…", "action": "pin",       "phone": "9848022338" }
//        -> { "pin": "482913", "expires_in": 300 }   the bot sends this PIN in the chat; the
//           person types it in the app with their mobile number (redeem-signin)
//        -> { "pin": null }   unknown number, several accounts on one number, or too many asked for
// The code is in the #fragment, so it never reaches a web server log.
// =====================================================================

import { createClient } from "jsr:@supabase/supabase-js@2";

const APP_URL = Deno.env.get("APP_URL") ?? "https://sridhar-2222.github.io/Medical-Store-Final-Complete/app/";
const PAGES = new Set(["billing", "sales", "purchase", "stock", "stockin", "alerts", "shortage", "accounts", "patients", "photos", "summary", "circle", "orders"]);
const MAX_CODES_PER_10_MIN = 5;
// SHA-256 of the bot project's PHARMA_BOT_GATEWAY_KEY (set 14 Dec 2026).
const KEY_DIGESTS = (Deno.env.get("BOT_GATEWAY_DIGESTS") ?? "bc21b4bdc32daf7580430416a0631d281ce3767d47b0a666a891fd8cfe8f005d")
  .split(",").map((d) => d.trim().toLowerCase()).filter((d) => /^[0-9a-f]{64}$/.test(d));

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

// Indian mobile: 10 digits starting 6-9; a leading +91 / 91 / 0 is dropped.
function mobile(raw: unknown): string | null {
  const d = String(raw ?? "").replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

function sameKey(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

function newCode(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
// 6 digits, every value equally likely.
function newPin(): string {
  const a = new Uint32Array(1);
  do crypto.getRandomValues(a); while (a[0] >= 4294000000);
  return String(a[0] % 1000000).padStart(6, "0");
}
async function sha256(s: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return Array.from(h, (x) => x.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "POST only" });
  if (!KEY_DIGESTS.length) return json(503, { error: "not set up" });

  let body: { key?: string; action?: string; phone?: string; open?: string };
  try { body = await req.json(); } catch { return json(401, { error: "bad key" }); }
  const given = typeof body.key === "string" ? body.key : (req.headers.get("x-bot-key") ?? "");
  const digest = given ? await sha256(given) : "";
  let ok = false;
  for (const d of KEY_DIGESTS) if (sameKey(digest, d)) ok = true; // check every one: no early exit
  if (!ok) return json(401, { error: "bad key" });
  const phone = mobile(body.phone);
  if (!phone) return json(400, { error: "bad phone" });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  // Accounts behind this number: owners of shops registered with it, and any
  // login made with this mobile number.
  async function usersFor(p: string): Promise<{ ids: string[]; chemist: boolean }> {
    const ids = new Set<string>();
    let chemist = false;
    const shops = await db.from("businesses").select("id").eq("phone", p);
    if (shops.error) throw shops.error;
    const shopIds = (shops.data ?? []).map((s) => s.id);
    if (shopIds.length) {
      const m = await db.from("business_members").select("user_id").in("business_id", shopIds).eq("role", "owner").eq("active", true);
      if (m.error) throw m.error;
      for (const r of m.data ?? []) { ids.add(r.user_id); chemist = true; }
    }
    const u = await db.rpc("user_id_by_phone", { p_phone: "91" + p });
    if (!u.error && u.data) ids.add(u.data as string);
    return { ids: [...ids], chemist };
  }

  try {
    if (body.action === "who") {
      const { ids, chemist } = await usersFor(phone);
      return json(200, { roles: chemist ? ["chemist"] : ids.length ? ["user"] : [] });
    }

    if (body.action === "open-link") {
      const open = body.open && PAGES.has(body.open) ? body.open : null;
      const plain = APP_URL + (open ? `?open=${open}` : "");
      const { ids } = await usersFor(phone);
      if (ids.length !== 1) return json(200, { url: plain, signed_in: false });

      const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      const recent = await db.from("signin_codes").select("id", { count: "exact", head: true }).eq("phone", phone).gte("created_at", since);
      if ((recent.count ?? 0) >= MAX_CODES_PER_10_MIN) return json(200, { url: plain, signed_in: false });

      const code = newCode();
      const ins = await db.from("signin_codes").insert({ code_hash: await sha256(code), user_id: ids[0], phone, open_page: open });
      if (ins.error) throw ins.error;
      // Old rows are of no use to anyone.
      await db.from("signin_codes").delete().lt("expires_at", new Date(Date.now() - 24 * 3600 * 1000).toISOString());
      return json(200, { url: `${plain}#bh=${code}`, signed_in: true, expires_in: 600 });
    }

    if (body.action === "pin") {
      const { ids } = await usersFor(phone);
      if (ids.length !== 1) return json(200, { pin: null });
      const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      const recent = await db.from("signin_codes").select("id", { count: "exact", head: true }).eq("phone", phone).gte("created_at", since);
      if ((recent.count ?? 0) >= MAX_CODES_PER_10_MIN) return json(200, { pin: null });
      const pin = newPin();
      const ins = await db.from("signin_codes").insert({
        code_hash: await sha256(`${phone}:${pin}`), user_id: ids[0], phone, kind: "pin",
        expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      });
      if (ins.error) throw ins.error;
      return json(200, { pin, expires_in: 300 });
    }

    return json(400, { error: "unknown action" });
  } catch (e) {
    console.error("bot-gateway", e);
    return json(500, { error: "server error" });
  }
});
