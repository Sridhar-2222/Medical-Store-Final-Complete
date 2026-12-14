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
//        -> { "pin": null, "reason": "none" | "many" | "rate" }   no account on this number,
//           more than one account on it, or 5 already asked for in 10 minutes
//   open-link with no sign-in also carries "reason" the same way.
//   { "key": "…", "action": "pin-open",  "phone": "9848022338", "pin": "123456", "open": "stock" }
//        the PIN the person set in the app (More > Set my sign-in PIN); it picks the account
//        when one number has several. Never logged or returned.
//        -> { "url": "https://…/app/?open=stock#bh=<code>", "signed_in": true, "expires_in": 600 }
//        -> { "url": "https://…/app/?open=stock", "signed_in": false, "reason": "wrong_pin" | "none" | "rate" }
// Call with the header  x-region: ap-south-1  so the function runs next to the database.
// The code is in the #fragment, so it never reaches a web server log.
// =====================================================================

import { createClient } from "jsr:@supabase/supabase-js@2";

const APP_URL = Deno.env.get("APP_URL") ?? "https://sridhar-2222.github.io/Medical-Store-Final-Complete/app/";
const PAGES = new Set(["billing", "sales", "purchase", "stock", "stockin", "alerts", "shortage", "accounts", "patients", "photos", "summary", "circle", "orders"]);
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

  let body: { key?: string; action?: string; phone?: string; open?: string; pin?: unknown };
  try { body = await req.json(); } catch { return json(401, { error: "bad key" }); }
  const given = typeof body.key === "string" ? body.key : (req.headers.get("x-bot-key") ?? "");
  const digest = given ? await sha256(given) : "";
  let ok = false;
  for (const d of KEY_DIGESTS) if (sameKey(digest, d)) ok = true; // check every one: no early exit
  if (!ok) return json(401, { error: "bad key" });
  const phone = mobile(body.phone);
  if (!phone) return json(400, { error: "bad phone" });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  // Everything below is one database call per request: the edge runtime may run far from
  // the database (seen: Ohio vs Mumbai, about 1 second per call), and the bot waits 4 seconds.
  try {
    if (body.action === "who") {
      const r = await db.rpc("bot_accounts", { p_phone: phone });
      if (r.error) throw r.error;
      const a = (r.data ?? [])[0] ?? { user_ids: [], chemist: false };
      return json(200, { roles: a.chemist ? ["chemist"] : (a.user_ids ?? []).length ? ["user"] : [] });
    }

    if (body.action === "open-link") {
      const open = body.open && PAGES.has(body.open) ? body.open : null;
      const plain = APP_URL + (open ? `?open=${open}` : "");
      const code = newCode();
      const r = await db.rpc("bot_issue_signin", { p_phone: phone, p_kind: "link", p_hash: await sha256(code), p_open: open });
      if (r.error) throw r.error;
      if (r.data !== "ok") return json(200, { url: plain, signed_in: false, reason: r.data });
      return json(200, { url: `${plain}#bh=${code}`, signed_in: true, expires_in: 600 });
    }

    if (body.action === "pin-open") {
      const open = body.open && PAGES.has(body.open) ? body.open : null;
      const plain = APP_URL + (open ? `?open=${open}` : "");
      const pin = String(body.pin ?? "").replace(/\s/g, "");
      const code = newCode();
      const r = await db.rpc("bot_pin_open", { p_phone: phone, p_pin: pin, p_hash: await sha256(code), p_open: open });
      if (r.error) throw new Error("bot_pin_open failed"); // no request data in the log
      if (r.data !== "ok") return json(200, { url: plain, signed_in: false, reason: r.data });
      return json(200, { url: `${plain}#bh=${code}`, signed_in: true, expires_in: 600 });
    }

    if (body.action === "pin") {
      const pin = newPin();
      const r = await db.rpc("bot_issue_signin", { p_phone: phone, p_kind: "pin", p_hash: await sha256(`${phone}:${pin}`), p_open: null });
      if (r.error) throw r.error;
      if (r.data !== "ok") return json(200, { pin: null, reason: r.data });
      return json(200, { pin, expires_in: 300 });
    }

    return json(400, { error: "unknown action" });
  } catch (e) {
    console.error("bot-gateway", e);
    return json(500, { error: "server error" });
  }
});
