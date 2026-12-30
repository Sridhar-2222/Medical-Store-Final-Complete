# Bharose Pharma: feature register

Per the owner's master instruction (§6). Check here before building anything: if the function
exists, extend it. Status words: **implemented** (code written), **tested** (automated tests
pass), **deployed** (live on the WebApp), **verified on device** (checked on a real phone).

WebApp: `app/` → https://sridhar-2222.github.io/Medical-Store-Final-Complete/app/
Android: `native/` (Capacitor, `in.bharose.pharma`) loads the same WebApp, so both use one
backend (Supabase `xeedfxkxecegmkxuqpti`), one login and one set of data.

This first section covers camera, photos and text reading. Other areas get added as they are audited.

## Camera, photos, text reading: audit (14 Dec 2026)

| ID | Feature | Purpose | Where | WebApp | Android | Backend | Entry → exit | Status | Decision |
|---|---|---|---|---|---|---|---|---|---|
| PH-01 | Shop photos | Prescription / purchase-bill / other photos for the shop, linked to a patient | `app/photos.js` | Camera, gallery and file pickers (browser) | Same pickers; system camera opens through the WebView | `shop_photos` table + storage | More → Photos; Patient → photos → back | deployed | KEEP (the one shop photo store) |
| PH-02 | Read prescription (server AI) | Prescription photo → medicine lines → chips on the bill | `photos.js` `rxHtml`, `rxChipsHtml` | yes | yes (same code) | `extract-prescription` (Gemini) | Photo → Read → New bill with chips | deployed | KEEP: handwriting needs server AI; device OCR can't read it reliably |
| PH-03 | Read purchase bill (server AI) | Distributor bill → lines → stock in | `app/pbill.js` | yes | yes | `extract-purchase-bill` (Gemini) | Photo → Read bill → Check → Stock in | deployed | KEEP: table layout needs server AI |
| PH-04 | Customer files | Patient's own prescriptions/hospital files | `app/circle.js` picker | yes | yes | `customer_files` | Circle → My files / Send prescription | deployed | KEEP (customer data, separate owner); shares the picker markup only |
| PH-05 | Licence certificate upload | Drug licence proof | `photos.js` cert inputs | yes | yes | `verify-certificate` | Registration → certificate | deployed | KEEP (different purpose) |
| PH-06 | Share into the app | WhatsApp → Share → Bharose | `sw.js` (web share target), `native.js` `takeShared` | PWA share target | Android share intent | → PH-01 inbox | Share sheet → Photos | deployed (Android: test build) | MERGE done: both lead to the same inbox |
| PH-07 | **Photo search for a medicine** (new) | Photo of strip/box → name read on the phone → catalog search | `mountSearch` in `app/billing.js`, `lib/ocrGuess.js`, `native.js` `readText` | Not shown; typing the name is the web alternative | 📷 next to medicine search; ML Kit text recognition on the phone (offline, no AI cost) | `search_medicine_sku` (existing) | Every medicine search box (new bill, stock in, purchase-bill line, and the two in hub/manage screens) → results | implemented, tested (simulated reader), deployed; **not yet verified on a device** | NEW: no earlier way to search by photo; it reuses the one search, so no new menu |
| PH-09 | **1-tap purchase bill import** (new) | Distributor PDFs shared from WhatsApp → saved and read by AI without questions → list to check | `importSharedBills`, `renderPbBatch` in `app/pbill.js`; `renderInbox` in `app/photos.js` | Installed WebApp (share target) and desktop drag/paste | Android share intent | PH-01 store + `extract-purchase-bill` | Share → "Bills received" list → ✅ Check → stock in → back to list | implemented, tested (browser, mocked AI), deployed; not yet verified on a device | EXTENDS PH-03/PH-06: same store, same reader, same check screen; only the questions are removed |
| SB-01 | **Patient reminder when stock arrives** (extends shortage book) | Patient asked for a medicine not in stock → told on WhatsApp when it comes | `renderShortage`, `stockArrived` in `app/hub.js`; no-stock picker in `app/billing.js`; stock-in in `billing.js` + `pbill.js` | yes | yes (same code) | `shortage_items` (+ `notified_at`) | Bill → no stock → 🔔 Patient asked → (stock in) → 🔔 on Shortage tile → Received tab → 💬 Tell patient | implemented, tested (browser, mocked), deployed | EXTENDS the existing shortage book ("customer asked" rows already existed); no new list |
| PU-01 | **Purchase history** (purchase_lines) | Who supplied which medicine, when, at what rate | `recordPurchases`, `lastPurchases` in `app/hub.js`; called from `savePb` (`app/pbill.js`) and stock-in (`app/billing.js`) | yes | yes (same code) | `purchase_lines` table (insert + read only; no edits) | Stock-in (bill or typed) → row per medicine; shown as "🕘 Last bought" in stock-in and shortage book | implemented, tested (browser, mocked DB), deployed; table live | NEW data layer for workspaces/AI (§ standard); history starts from the day it went live, older stock has none |
| FN-01 | **Functions library** (workspaces step 2) | Each shop action written once, used by every screen (and later by workspaces and the Ask box) | `lib/bharoseFunctions.js` (`BharoseFn.call/list`), `shopFn()` in `app/billing.js` | yes | yes (same code) | same tables; every query limited to the shop | No screen of its own | implemented, tested (unit + browser, mocked DB), deployed after merge | MERGE: shortage book, patient reminders, purchase history, stock search and low stock now run through it; other screens move in later |
| AU-01 | **One-time sign-in from a WhatsApp button** | Bot button opens the app already signed in, no OTP or password | `bot-gateway`, `redeem-signin` server functions; `botSignIn` in `app/index.html`; table `signin_codes` (`supabase-bharose-signin-codes.sql`) | yes | yes (App Link opens the same page; same-page #code handled) | Supabase Auth (single-use login token), codes stored only as SHA-256, 10 min, once | Bot button → app signed in → asked page; old/used button → "Button expired" + normal sign-in, page kept | implemented, tested (browser, mocked server; functions type-checked), deployed (server + app; key set on Pharma); bot side not built; not verified on a device | NEW. Works for logins that have an email (all today). Owners only, matched by shop phone or login phone. Spec: `docs/bot-screens-standard.md` §4–5 |
| DS-01 | **Daily distributor stock list** | Each distributor sends their stock once a day; chemists see what is available and at which distributor; includes asking a distributor to share their stock | built (Excel/CSV, chemist view, grants) | e2e browser test + unit tests (`test/distributorStock.test.js`) | — | — | — | **built and tested; NOT deployed.** SQL `supabase-bharose-distributor-stock.sql` not applied to live DB; needs owner approval (handover plan step 4) | NEW. Dated "stock as of …", never shown as live. Live stock later, only when a distributor agrees to connect their billing software. Only data the distributor sends; no copying from other apps |
| DS-02 | **Distributor QR menu** (Scan, Tick, Send) | One QR per distributor, never changes. A chemist scans it, ticks products, sends the order inside the app | `app/menu.html`, `menu.js`, `menu.css`, `lib/distributorMenu.js`; tiles and `menuReturn` in `app/distributor.js` | yes (phone and computer layout) | same page; scan through the app's reader, not tried on a device | `supabase-bharose-distributor-menu.sql` (`distributor_menus`, `distributor_orders`, `menu_*` functions) | QR or Distributor menu tile → list → order → sent; distributor: My QR → Orders | implemented, tested (SQL on a local copy, logic, taps with made-up data). **NOT deployed, SQL not applied, not verified on device** | Extends DS-01: same daily list |
| PH-08 | Barcode scan | Strip barcode → medicine | `native.js` `scanBarcode` | — | Scanner in the app, not on any screen | none yet | — | implemented (bridge only) | REVIEW: needs barcode→medicine data before it can be useful |

No duplicates were found among the photo uploads that users see: each has its own business purpose
and data destination. The pickers are similar markup in two files (PH-01, PH-04). A shared
upload module with retry, interrupted-upload recovery and batch photos is the next step (§5).
It has not been built yet.

### PH-09 details
- Taps before: Share → choose "Purchase bill" → Save → Read bill → Check (5). Now: Share (1); one bill opens straight at the check screen, several show a list.
- PDFs only: a PDF from a distributor is almost always a bill. Photos still ask "prescription or bill".
- Not a bill (AI says so): the upload is removed and the file goes to the usual chooser (e.g. a licence certificate).
- Same PDF shared again on the same phone: found by its fingerprint (SHA-256), no second upload, no second AI charge. On another phone, the invoice-number check on the check screen still stops double stock.
- AI busy (429): waits 5 s and retries once; otherwise a ↻ Retry button on that bill.
- Stock goes in only after the chemist checks and saves; nothing is stocked automatically.

### PH-07 details
- Text reading runs only on the phone (ML Kit), offline, at no cost. The photo is not uploaded.
- The photo is shrunk to 1600 px before reading (camera photos are 3000–4000 px), so less data crosses the app bridge.
- Up to 3 name guesses are shown, biggest print first. Batch, expiry, MRP and manufacturer lines are dropped. A strength printed just below the name is joined to it.
- The first guess is searched at once; the others are one tap away. The person still picks the medicine from the catalog results, so nothing is saved from the photo alone.
- Tests: `test/ocrGuess.test.js` (name guessing). The browser test simulates the phone's reader: 📷 → guesses → search → pick. It also checks that a plain browser shows no 📷.
- Still to do: check accuracy on a real phone with real strips (target: the brand is in the top 3 guesses on 9 of 10 common strips).

## Functions library (FN-01)

`lib/bharoseFunctions.js`. Screens call `shopFn('name', {args})`; the library adds the open shop,
checks the arguments and returns `{ data, error }`. `BharoseFn.list()` gives name, label (te/en),
kind (read / write) and whether the user must confirm, for workspaces and the Ask box.

| Function | Kind | Confirm | Used by |
|---|---|---|---|
| findMedicine | read | | every medicine search box; returns `stockTracked: false` when the shop never entered stock, and then the search says nothing about stock |
| stockBatches | read | | bill: batch picker |
| lowStock | read | | shortage book, alerts |
| distributors | read | | shortage book |
| shortageList | read | | shortage book |
| addShortage | write | | shortage book, bill (patient asked), alerts |
| addLowToShortage | write | | shortage book |
| orderShortage | write | yes | shortage book (WhatsApp to distributor) |
| markReceived | write | | shortage book |
| removeShortage | write | yes | shortage book |
| waitingPatients | read | | home Shortage tile 🔔 |
| markTold | write | | shortage book |
| stockArrived | write | | stock in (typed and bill) |
| recordPurchases | write | | stock in (typed and bill) |
| lastPurchases | read | | stock in, shortage book |

Not yet in the library: billing (save bill, invoice number, customers), stock in (`receive_stock`),
accounts, patients, photos, circle, staff. They move in when a workspace needs them.
