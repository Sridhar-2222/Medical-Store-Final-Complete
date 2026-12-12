# Bharose · Chemist Circle app (pilot)

Mobile web app for business login and registration. It talks directly to the Supabase project
`rx-fingertip-care` (Mumbai) using the publishable key in `config.js`. All data is protected by Row
Level Security (see `../supabase-bharose-core-schema.sql`).

## Screens (Telugu / English)

1. **Login:** mobile number + SMS OTP (default), or email + password as a backup.
2. **Register business:** type, shop name, mobile, address; GSTIN and drug licences are optional
   (checked when typed) with a note such as "licence under renewal". "I need GST tax invoices" needs a GSTIN;
   the default is composition (bill of supply).
3. **100-day free trial:** billing opens as soon as the shop registers. The shop screen shows days left and,
   for pharmacies without GSTIN / licence, a reminder with an **Add GSTIN / licence** form (owner only).
   When the trial ends, billing and stock entry stop (data stays) until the help desk approves or restarts the trial.
4. **Billing:** search, batch (earliest expiry first), strip or loose, automatic 10/15/20% discount by
   customer type, Schedule H1/X register, cash / UPI / card / credit / split, save once (safe offline).
5. **Receipt:** print (58/80 mm), thermal printer through the RawBT Android app, WhatsApp; reprints say DUPLICATE COPY.
6. **Purchase / stock entry, new catalog medicine, stock list, bill history.**
7. **Help desk:** trial / new list with full details; Approve, Suspend (with reason), Restart trial.
8. **Two ways to use the app** (chosen at registration, owner can change in **Settings**):
   *Billing + stock (full)*, or *Stock + alerts only* for chemists who keep their own billing system:
   purchase entry, stock list, stock count, alerts and the sales summary, with no billing buttons.
9. **Stock count:** on the stock list, enter the packs + loose counted on the shelf and why
   (counted / sold outside the app / expired / returned). The difference goes into the stock ledger.
10. **Alerts:** Expiry (30/60/90 days, expired first), Special products (the shop's own watch list with a
    minimum stock, e.g. fridge items, costly or regular customers' medicines), Non-moving (nothing out for 60/90/180 days).
11. **Stock & sales summary:** Opening stock + Purchases − Closing stock = Sales, for this month, last month,
    last 3 months or any dates. Plain sentences (purchases, sales, closing stock, excess stock in ₹), and per medicine:
    sold, days of stock left, next month's estimate (last 90 days ÷ 3), suggested order, excess (more than 90 days of stock
    or no sale in 90 days). Download as Excel (CSV).
12. **Staff attendance & salary (owner only):** add staff with monthly salary; each month enter days present, paid leave,
    bonus and advance from the register book, or paste lines from another system (`name, present, leave, bonus, advance`).
    Per day = salary ÷ working days (default: days in month − Sundays); earned = per day × (present + leave), capped at
    working days; net = earned + bonus − advance. Half days are allowed. Payslip to print or send on WhatsApp; mark paid.

## Supabase settings (dashboard, one time)

1. **Mobile OTP:** Authentication → Sign In / Providers → **Phone**: enable it and choose an SMS provider
   (Twilio, MessageBird, Vonage or Textlocal), or use a *Send SMS* auth hook for an Indian gateway (MSG91, 2Factor).
   Each OTP SMS costs money, and Indian SMS needs DLT registration (sender ID + OTP template).
   Until this is on, the app tells users to log in with email.
2. **Email backup:** Authentication → Sign In / Providers → Email: turn **Confirm email OFF** for the pilot.
   The built-in mail service only delivers to project team members and is rate-limited.
3. **Authentication → URL Configuration:** add the app URL (from GitHub Settings → Pages,
   followed by `/app/`) to **Redirect URLs**.
4. **Make someone help desk:** after they log in once, run in the SQL editor:
   `insert into public.helpdesk_admins (user_id) select id from auth.users where email = 'their@email';`
   or for an OTP login: `... where phone = '919876543210';`

## Hosting

`.github/workflows/deploy-pages.yml` publishes the repository root to GitHub Pages on every push
to `main`. The app is then served at `<pages-url>/app/`. The Supabase library is bundled in
`vendor/supabase.js` (MIT licence, @supabase/supabase-js 2.120.0), so no CDN is needed.

## Test

`npm run test:ui` runs the whole flow in Chromium against a simulated Supabase (sign up, validation,
registration, trial, help desk, stock entry, billing with H1 register, offline queue, reprint,
OTP login, adding a licence later, trial expiry, HTML escaping, 390 px width).

## 13. Books: hubs, shortage book, accounts, patients, schedule register

Database: `supabase-bharose-books.sql` (applied to Mumbai as migration `bharose_books`).

- Home: 3×3 job tiles, 🔔 alerts, bottom bar (Home · Sales · Stock · Accounts · Patients · More). Sales is hidden in stock-only mode.
- Hubs: Sales (new bill, old bills), Purchases (manual entry, distributors), Stock (stock value, stock in shop, new medicine, shortage book, alerts).
- Alerts gain **Low** (order = 30-day need − stock; one tap adds to the shortage book) and **Excess** (> 90 days of stock), from the last 90 days of sales.
- Shortage book: open → ordered (WhatsApp list to a chosen distributor) → received.
- Account book: today in/out, customers owe, owed to distributors; cash book (opening cash, bills by mode, payments, expenses, expected drawer, counted cash and difference); customer dues (collect, WhatsApp reminder); distributor bills/payments; expenses. Money entries are never edited; a wrong entry is deleted and entered again.
- Patients: age, conditions, regular medicines, refill date, their bills and dues, WhatsApp refill reminder.
- Schedule drugs (owner only): H1/X register by month, Excel/CSV, repeat within 7 days.

## 14. Prescription and purchase-bill photos

Database: `supabase-bharose-photos.sql` (Mumbai migration `bharose_photos`). Function: `supabase/functions/extract-prescription` (deployed, JWT required).

- Photos are shrunk on the phone (≤ 1600 px JPEG) and stored in the **private** bucket `shop-photos` under `<business_id>/…`. Members of the shop can view them; members of an operating shop can add; only the owner can delete. Purchase bills can also be PDFs.
- A prescription can be linked to a patient; it then shows on the patient page.
- **Read medicines** sends the stored photo to Google Gemini 2.5 Flash through the `extract-prescription` function, which checks the shop with `can_operate`, matches each line against the catalog (`match_medicine_sku`) and saves only medicine lines on the photo (`ai_items`), never patient details.
- **Put on bill** opens a new bill with one chip per medicine; a tap opens the normal batch picker, and an unmatched name goes into the search box. The pharmacist always confirms.
- Needs the secret `GEMINI_API_KEY` under Supabase → Edge Functions → Secrets. Use a Google AI project with billing on: on the free tier Google may use the content to improve its products.

## 15. Certificates and AI approval

Database: `supabase-bharose-certificates.sql` (Mumbai migration `bharose_certificates`). Function: `supabase/functions/verify-certificate` (deployed, JWT required).

- The owner uploads the GST certificate and drug licence 20B / 21B (photo or PDF) at registration or later on the GSTIN / licence page. Files go to `shop-photos/<business_id>/certificate/…`; the owner can upload even before approval.
- Each certificate is read by Gemini (document type, numbers, names, valid-upto) and compared with what the owner typed: right document, same number, not expired, shop name matches. The result goes to `shop_photos.ai_check`, which only the service role can write.
- `ai_review_business()` (service role only) approves the shop when: pharmacy / distributor → 20B passed, plus GST passed if a GSTIN was given; other shops → GST passed. The help desk screen shows the certificates and AI results and can still override.
- Limit: the AI reads the document. It does not prove the document is genuine, and it does not check government records.

## 16. Files from WhatsApp / file manager

- Photo screens: 📷 Camera, 🖼️ Gallery (photo picker; WhatsApp Images album), 📁 Files (photo or PDF). An "📲 Install app" button appears when Chrome allows installing; once installed, Bharose appears in WhatsApp → Share.
- Certificate inputs take a photo or a PDF from anywhere on the phone.
- Prescription PDFs can be read by the AI too.
- Share from other apps (Android, Chrome): open the app → menu ⋮ → "Add to Home screen" / "Install app". After that, WhatsApp → long-press a file → Share → **Bharose**. The app asks: prescription, purchase bill, or certificate. The file is handed over by `sw.js` (share target in `manifest.webmanifest`); nothing else is cached.
- iPhone Safari does not support sharing into web apps; use 📁 Files there.

## 17. Desktop

- Upload: click 📁 Files, drag a file anywhere onto the app (WhatsApp Desktop / Web, Explorer, Downloads), or paste a copied image with Ctrl+V. The app asks what it is: prescription, purchase bill or certificate.
- Download: ⬇ Download on any saved photo/PDF; Excel (CSV) on the stock summary and schedule register; receipts print or "Save as PDF" from the print dialog.
- Chrome / Edge on Windows or Mac: 📲 Install app gives a desktop window and icon.

## 18. Customer Circle (stage 1)

Customers (patients) of a shop use the same link. After login, a new user picks 🏪 Shop or 👤 Customer.

Shop side:
- More → 🤝 Customer circle: join link (copy / WhatsApp), 📍 shop location (from the phone's GPS), "new customers can join" switch, members list, videos, hospitals list.
- Home → 🛵 Customer orders: prescription photo/PDF, note, delivery address + 🧭 directions, WhatsApp; Accept → Ready → On the way → Delivered, or Cancel.
- Videos: YouTube link or own video file (up to 50 MB, Supabase storage).
- Hospitals / emergency: shop adds (approved at once); customer suggestions wait for approval.

Customer side (`?join=<shop id>` link, or find by shop phone number):
- Join with name, phone, Personal or Professional (with profession).
- Send prescription (camera / gallery / files / from my files) + optional home delivery with GPS location and address.
- "Is it in stock?": shows only in stock / not in stock; "Please get it" goes to the shop's shortage book.
- My orders with status; a new order can be cancelled.
- Hospitals / emergency: 108, 112, 102, 100, 101 call buttons; shop's list sorted by distance (📍 Nearest), call and directions.
- My files: Prescriptions, Hospital files, Personal, Professional folders (private to the customer; the shop sees only a file sent with an order); download / delete.
- Videos, shop map (OpenStreetMap) + Google Maps directions, call / WhatsApp the shop, nearest of my shops.

Database: `supabase-bharose-circle.sql` (migration `bharose_circle`): circle_members, circle_orders, customer_files, emergency_places, shop_videos, buckets `circle-files` (private, 4 MB) and `shop-videos` (private, 50 MB).

Stage 2 (not built yet): live tracking of the delivery person, video call with the pharmacist (needs a calling service), government hospital list import.

## 19. AI reads distributor bills → stock in

- Purchase → Bill photo / PDF → open a saved bill → **📖 Read bill**. The `extract-purchase-bill` function (Gemini) reads distributor, GSTIN, invoice no/date, total and each line (product, pack, batch, expiry, qty + free, MRP, rate, discount, GST) and matches each line to the medicine list.
- **✅ Check and stock in** shows every line: ✓ matched, ? check, ✎ not found (left unticked). Change the medicine, search another, or add a new medicine; fix any number.
- **Stock in**: nothing is saved until every ticked line is valid (medicine chosen, expiry MM/YY not past, packs ≥ 1, MRP, GST). Each line goes in with `receive_stock` (units = (packs + free) × pack size; expiry = last day of that month; cost per pack = rate after discount spread over free packs, plus GST for non-GST shops).
- The distributor is found by name / GSTIN or added, and the bill total goes into the account book as distributor due (once).
- Saved lines are remembered on the bill, so opening it again does not add stock twice.
- Free Gemini tier: Google may use the bill content (prices, distributor names). Turn on billing before using it with real bills.
