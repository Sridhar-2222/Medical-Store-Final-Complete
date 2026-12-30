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
- Bot key: done. It is set in the bot project only; Pharma checks its fingerprint (plan step 1).

## Not verified yet

- Real phone: 📷 medicine photo search, sharing PDFs from WhatsApp, patient reminders, App Links, one-time sign-in.
- One-time sign-in end to end: needs the bot's next change (below).

## Plan, in order

1. ~~Finish the key~~ **Done 14 Dec.** The key lives only in the bot project (`PHARMA_BOT_GATEWAY_KEY`).
   `bot-gateway` (v4) keeps just its SHA-256, which was confirmed to equal Supabase's DIGEST, and
   reads the key from the JSON body field `key`. Live: wrong key → 401. Pharma's old
   `BOT_GATEWAY_KEY` secret is no longer used (it can be deleted).
2. **Bot PR #839** (CHEMIST/STOCK/BILLING buttons with plain links): supervisor review → live (bot session).
3. **Bot slice "one-time button"** (bot session, after #839, needs owner + supervisor OK):
   - on a tap, call `bot-gateway` `open-link` with the sender's own number;
   - fall back to the plain link on any failure or after 3 s;
   - put the url only in a `cta_url` button, never logged.
   - Then test on a real phone.
4. **Daily distributor stock list.** Each distributor sends their stock once a day; chemists see what is
   available and at which distributor. Live stock later, once a distributor agrees to connect their
   billing software.
   - Includes the distributor "ask to show stock" request (moved here from "Later").
   - The list must show its date ("stock as of …"). It is never presented as live stock.
   - **Status:** live 14 Dec 2026 (owner's OK): SQL applied to the Pharma database (migration
     `bharose_distributor_stock`), app merged in PR #37 and deployed. Not verified on a real phone yet.
     Chemists see per medicine only: In stock / Low / Out / Not stated, the list date and outdated flag.
     No quantities, batch numbers or prices reach chemists (the database function leaves them out).
     Sharing works by the chemist's mobile number; shop code needs `supabase-bharose-shop-code.sql` (not applied).
     Follow-up (branch `claude/project-thread-qgedbj`, not merged yet): "Share from my app stock" publishes today's
     list straight from the shop's in-app stock (whole packs, loose = Low, expired left out, no rates, source `api`);
     "Download stock as Excel" on the Stock screen and the share screen (Rate column for the owner only).
     No SQL needed. Owner tested 14 Dec: distributor "Shiva agencies" registered and reached the share screen.
     Files: `lib/distributorStock.js`, `app/distributor.js`, `app/vendor/xlsx.mini.min.js` (SheetJS, Apache-2.0),
     `lib/bharoseFunctions.js` (5 actions), `supabase-bharose-distributor-stock.sql`.
   - Only the distributor's own data, sent by them. No copying from other apps (e.g. ValueMedi).
   - **QR menu (Scan, Tick, Send), 30 Dec 2026: built, NOT live.** Waiting for the owner's test and yes.
     - Holding the QR shows names and In / Out only. Prices and Send need a signed-in chemist shop, and prices
       show only when the distributor's owner turns them on in My QR (off by default).
     - Scanning while signed in puts the shop in the distributor's "Shops that can see my stock"; Stop there also
       stops prices and orders, and scanning again does not undo it.
     - Login is Mobile + PIN on the page. One-tap WhatsApp login needs a change in the bot (bot session's work).
     - To go live, in this order: (1) run `supabase-bharose-distributor-stock.sql` again (a list may now have 10,000
       lines, was 5,000), (2) run `supabase-bharose-distributor-menu.sql`, (3) merge the branch, (4) one distributor
       and one shop try it on real phones, camera included.
     - Tests: `npm test`, `sh tools/test-menu-sql.sh` (local PostgreSQL), `node tools/menu-ui.cjs` (needs jsdom).
       Trial page with made-up data: `node tools/build-menu-trial.cjs out.html`.
     - Known: the older "Distributor stock" screen asks the API for rows, which stops at 1,000 by default. The menu
       does not have this limit.
5. **Workspaces, step 3** (this app):
   - a per-shop setting: Full app / Shortage book only / Patients only;
   - "Shortage book only" shows the shortage book plus stock-in;
   - other pages are hidden, not deleted.
6. **Sign-up page for new chemists:**
   - opened from the bot's Start button;
   - fields: role, shop name, owner name, page choice;
   - mobile number from WhatsApp; licence upload as today.
   - The bot's Start button only works after the person writes first (24-hour rule).
7. **"who" roles in the bot:** the bot shows each number its own screen (Pharma / Temple / Jobs chooser). Bot session's work.
8. **Ask box (workspaces step 4):** a question box in the app.
   - Ordinary words go straight to library functions; the AI is used only to pick a function.
   - It never invents stock.
   - Orders and deletes ask the chemist first.
9. **Optional PIN lock** on a phone that has signed in before (5 tries).
10. **Landing website** for chemists: demo, "Chat on WhatsApp", sign-in. Ready-made answers, no AI.
11. Later:
    - ValueMedi "open" button (hand-off only, no copying of their data);
    - batch photos and upload retry;
    - printing;
    - Play Store release (needs the signing key in GitHub Secrets).

## Owner to-dos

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
