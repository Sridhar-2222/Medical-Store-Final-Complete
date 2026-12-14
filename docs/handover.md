# Bharose Pharma: handover and plan (14 Dec 2026)

Read this first when continuing in a new session. Also read `docs/feature-register.md`
(what exists) and `docs/bot-screens-standard.md` (how the WhatsApp bot and apps connect).

## Where things are

| Thing | Where |
|---|---|
| Web app (also loaded by the Android app) | https://sridhar-2222.github.io/Medical-Store-Final-Complete/app/ (`app/`, deployed by GitHub Pages on merge to `main`) |
| Android app | `native/` (Capacitor, `in.bharose.pharma`); signed build still skipped: upload key not in GitHub Secrets |
| Pharma database + server functions | Supabase `xeedfxkxecegmkxuqpti` (rx-fingertip-care), org "sridharrenukunta91@gmail.com's Org" |
| WhatsApp bot | Meta number +91 78424 49808; Supabase `fsftbvchnifshndssowe`; repo `Sridhar-2222/rx-at-your-fingertips`; owned by the **bot session** only |
| Working branch | `claude/prescription-sku-extraction-m9h5d8` → PR → merge to `main` |
| Tests | `npm test` (unit), `npm run test:ui` (browser, mocked Supabase) |
| Screens of the bot → app flow | https://claude.ai/artifact/Y5d3CP4L1pAHpEzznUb1wX (owner's private canvas) |

## Done and live (this round)

- Purchase history (`purchase_lines`): row per medicine per stock-in; "Last bought" in stock-in and shortage book.
- Functions library (`lib/bharoseFunctions.js`, `shopFn()`): shortage book, reminders, purchase history,
  medicine search, low stock. A shop that never entered stock is not told "no stock".
- Bot screens standard written and sent to the bot session (they agree; planning only).
- One-time sign-in from a WhatsApp button:
  - table `signin_codes`, functions `bot-gateway` (bot key) and `redeem-signin` (v2);
  - the app reads `#bh=`, removes it, signs in, and lands on the page;
  - a code works once, for 10 minutes, only for its page.
  - Live checks: fake code → expired; wrong key → 401.
- Shared key: `BOT_GATEWAY_KEY` is set on Pharma (confirmed: wrong key → "bad key"), but the same value
  could not be pasted into the bot project. See plan step 1 for the digest method.

## Not verified yet

- Real phone: 📷 medicine photo search, sharing PDFs from WhatsApp, patient reminders, App Links, one-time sign-in.
- One-time sign-in end to end: needs the bot's next change (below).

## Plan, in order

1. **Finish the key (changed: one paste only).** Copying one key into two projects failed on the phone. New method:
   - the owner makes a key in the **bot** project only, saved as `PHARMA_BOT_GATEWAY_KEY`;
   - the owner sends a screenshot of its **DIGEST** (SHA-256 shown by Supabase; safe to share);
   - the session stores that digest on the Pharma side and changes `bot-gateway` to accept a key whose SHA-256 equals the stored digest (constant-time compare), instead of reading `BOT_GATEWAY_KEY`;
   - test with a wrong key (→ 401). First confirm Supabase's DIGEST is the plain SHA-256 hex of the value: compare the digest of Pharma's existing `BOT_GATEWAY_KEY`.
2. **Bot PR #839** (CHEMIST/STOCK/BILLING buttons with plain links): supervisor review → live (bot session).
3. **Bot slice "one-time button"** (bot session, after #839, needs owner + supervisor OK):
   - on a tap, call `bot-gateway` `open-link` with the sender's own number;
   - fall back to the plain link on any failure or after 3 s;
   - put the url only in a `cta_url` button, never logged.
   - Then test on a real phone.
4. **Workspaces, step 3** (this app):
   - a per-shop setting: Full app / Shortage book only / Patients only;
   - "Shortage book only" shows the shortage book plus stock-in;
   - other pages are hidden, not deleted.
5. **Sign-up page for new chemists:**
   - opened from the bot's Start button;
   - fields: role, shop name, owner name, page choice;
   - mobile number from WhatsApp; licence upload as today.
   - The bot's Start button only works after the person writes first (24-hour rule).
6. **"who" roles in the bot:** the bot shows each number its own screen (Pharma / Temple / Jobs chooser). Bot session's work.
7. **Ask box (workspaces step 4):** a question box in the app.
   - Ordinary words go straight to library functions; the AI is used only to pick a function.
   - It never invents stock.
   - Orders and deletes ask the chemist first.
8. **Optional PIN lock** on a phone that has signed in before (5 tries).
9. **Landing website** for chemists: demo, "Chat on WhatsApp", sign-in. Ready-made answers, no AI.
10. Later:
    - ValueMedi "open" button (hand-off only, no copying of their data);
    - distributor "ask to show stock";
    - batch photos and upload retry;
    - printing;
    - Play Store release (needs the signing key in GitHub Secrets).

## Owner to-dos

- Make the key in the bot project and send a screenshot of its DIGEST (step 1).
- Supervisor review of bot PR #839.
- Real-phone tests listed above.
- Do not print the WhatsApp QR codes (`docs/qr/`) until the bot change is live.
- Screenshot of GitHub Secrets for the Android signed build.

## Rules (keep)

- **Bot:** no medicine, stock, bill or patient data in WhatsApp; buttons only; QR codes never carry a login.
- **Only the bot session changes the bot** or `rx-at-your-fingertips`. Coordinate by message.
- **Live database or server changes** and anything that costs money need the owner's OK first.
- **Secrets:** never in chat or code; the owner types them in Supabase.
- **No patient, prescription or bill data in the repo** (it is public).
- **Don't call a feature "done"** unless it is tested and deployed. Say "verified" only after a real-phone check.
- **Screens:** short labels, Telugu and English, no long sentences.
