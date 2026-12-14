// =====================================================================
// supabase/functions/redeem-signin/index.ts
//
// The app hands in a one-time code from a WhatsApp bot button
// (docs/bot-screens-standard.md §4) and gets a single-use login token back.
// The code is used up here, whatever happens next: it never works twice.
//
// Secrets: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (automatic).
// Deploy with verify_jwt = false: the person is not signed in yet.
//
// POST { "code": "<from #bh=>", "open": "<the ?open= page the button carried, or null>" }
//   200 { "token_hash": "…", "open": "stock" | null }  -> app calls auth.verifyOtp({ token_hash, type: "magiclink" })
// POST { "phone": "9848022338", "pin": "482913" }   the PIN the person set in the app (any
//      account on that number; 5 tries per 10 minutes), or an older one-time bot PIN
//      -> the same 200 answer, open null;  400 { "error": "rate" } after 5 wrong tries
//   400 { "error": "expired" }  unknown, used, older than 10 minutes, or made for another page
//                               (one answer for all; the code is used up either way)
// =====================================================================

import { createClient } from "jsr:@supabase/supabase-js@2";

const cors: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

async function sha256(s: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return Array.from(h, (x) => x.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json(405, { error: "POST only" });
  let code = "", open: string | null = null, phone = "", pin = "";
  try {
    const b = await req.json();
    code = String(b.code ?? ""); open = b.open ? String(b.open) : null;
    phone = String(b.phone ?? "").replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, ""); pin = String(b.pin ?? "").replace(/\D/g, "");
  } catch { /* empty */ }
  const byPin = !code && /^[6-9]\d{9}$/.test(phone) && /^\d{6}$/.test(pin);
  if (!byPin && !/^[A-Za-z0-9_-]{40,60}$/.test(code)) return json(400, { error: "expired" });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  try {
    let row: { user_id: string; open_page?: string | null } | undefined;
    if (byPin) {
      // The PIN the person set in the app first (it picks the account when one number has
      // several), then an older one-time PIN from the bot.
      const own = await db.rpc("use_own_pin", { p_phone: phone, p_pin: pin });
      if (own.error) throw new Error("use_own_pin failed"); // no request data in the log
      const o = (own.data ?? [])[0];
      if (o && o.status === "ok") row = { user_id: o.user_id };
      else if (o && o.status === "rate") return json(400, { error: "rate" });
      else {
        const used = await db.rpc("use_signin_pin", { p_phone: phone, p_hash: await sha256(`${phone}:${pin}`) });
        if (used.error) throw new Error("use_signin_pin failed");
        row = (used.data ?? [])[0];
      }
      if (!row) return json(400, { error: "expired" });
      open = null;
    } else {
      const used = await db.rpc("use_signin_code", { p_hash: await sha256(code) });
      if (used.error) throw used.error;
      row = (used.data ?? [])[0];
      if (!row) return json(400, { error: "expired" });
      // A code works only on the page it was made for.
      if ((row.open_page ?? null) !== open) return json(400, { error: "expired" });
    }

    const u = await db.auth.admin.getUserById(row.user_id);
    if (u.error || !u.data.user?.email) return json(400, { error: "expired" });
    // A login token for this person only; nothing is emailed.
    const link = await db.auth.admin.generateLink({ type: "magiclink", email: u.data.user.email });
    if (link.error) throw link.error;
    return json(200, { token_hash: link.data.properties.hashed_token, open: row.open_page ?? null });
  } catch (e) {
    console.error("redeem-signin", e);
    return json(500, { error: "server error" });
  }
});
