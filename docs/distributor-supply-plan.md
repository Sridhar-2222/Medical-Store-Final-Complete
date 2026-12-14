# Distributor channel plan: bills in, stock list in, orders out

Status key: **Live** = in the app now · **Planned** = agreed, not built · **Open** = waiting for a decision.
Process: plan, agree, then build. Register ID: **DS-01** (see `feature-register.md`).

## The idea in one line
The distributor already forwards **invoice PDFs** to the chemist. That channel is the link.
The chemist asks the distributor to send a **stock list PDF along with the invoice**. The app reads
both: the invoice goes into stock, and the stock list shows the chemist what the distributor has,
so the chemist can order from the shortage book.

## Chemist's needs, in priority order
1. **Purchase entry**: the distributor's invoice goes into stock without typing (prime need).
2. **Inventory outlook**: what I have, what is low, what is short (stock, alerts, shortage book).
3. **Ordering**: for each shortage, which distributor has it, then order.

## Steps

### Step 1. Invoice PDF → stock in: **Live** (PH-09, PH-03, PU-01)
- Distributor forwards the invoice PDF on WhatsApp → chemist taps Share → Bharose → check → stock in.
- Each stock-in saves the distributor (with **GSTIN**) and one `purchase_lines` row per medicine.
- To do: verify on a real phone with real distributor PDFs (still marked "not yet verified on a device").

### Step 2. The link: chemist ↔ distributor: **Live** (data); ask button **implemented, tested** (live after merge)
- The GSTIN on the invoice identifies the distributor in the chemist's `distributors` list.
- New on the Distributors screen, per distributor: **"📦 Ask for stock list"** → opens WhatsApp to
  the distributor with a ready message (te/en), e.g. "Please send your stock list PDF along with
  each invoice, or daily at 12:00." Uses the existing `waLink`. No new data.
- Needs the distributor's phone: taken from the distributor row; if empty, the screen asks once,
  checks it is a 10-digit mobile, saves it on the distributor, then opens WhatsApp.
- Where: Accounts → Distributor dues (also Purchases → Distributors), on each distributor card.
  Code: `renderDistributorDues` + `askStockText` in `app/hub.js`. Test: `tools/app-e2e.cjs` ("📦 stock list ask").
- The button shows "✓ Asked" after sending (this visit only; nothing is stored).

### Step 3. Stock list PDF → stock position: **Planned**
- Same share path as invoices. Today a PDF that is not an invoice goes to the chooser
  (`pbill.js`, `is_invoice` false). New: the reader also answers **"is this a stock list?"**
  - invoice → step 1 as today
  - stock list → read it and save it as that distributor's **stock position**
  - neither → chooser as today
- Invoice and stock list in one PDF (stock list on the last pages): both parts are used.
- Reading: AI the first time for a distributor's layout, saved as a **template**; later lists are read
  from the PDF text with the template (no AI cost). Same file shared again: found by fingerprint, not read again.
- Saved: distributor, time of the list (printed date/time, else time received), and per item:
  medicine (matched to `medicine_master`, else the distributor's own name), quantity or "available",
  MRP, nearest expiry. **Rates are not saved** even if the list has them.
- Who sees it: **only the chemist who received it** (it is that chemist's data, like their bills).
- Kept: the newest list per distributor; older lists dropped after 7 days.
- Age shown always: "ABC Pharma · stock at 14 Dec 12:00". Older than 24 hours: shown as **old**.

### Step 4. Shortage book uses the stock position: **Planned**
- Under each shortage item: distributors whose latest stock list has it, e.g.
  "✅ ABC Pharma (today 12:00) · ✅ XYZ (yesterday, old)".
- No stock list has it: fall back to purchase history, "Bought before from: XYZ (3 Nov)" (from `purchase_lines`).
- **Order**: choose a distributor → the existing "Order from distributor" sends the list on WhatsApp
  (`orderShortage`); only the items that distributor shows as available are ticked first.
- Stock screen: "📦 Distributor stock lists" to search all received lists by medicine name.

## Data (step 3)
New SQL file `supabase-bharose-stock-lists.sql`:
- `distributor_stock_lists`: business_id, distributor_id, photo_id, list_at, lines, created_at.
- `distributor_stock_items`: list_id, business_id, sku_id (nullable), name, qty (nullable),
  available, mrp_paise, expiry.
- `stock_list_templates`: layout fingerprint → column map (no business data in it; shared by all shops).
- Row security: members read their own shop's lists; inserted only through the reading step.
- Functions library: `stockListsFor(skuIds)`, `saveStockList`, `latestStockLists`.

## Not in this plan
Desktop sync software, live stock, pooling one chemist's data for other chemists, ordering inside
the app, distributor login. (Earlier "1b: distributors near you" is dropped from this plan.)

## Tests
- Reader: invoice / stock list / neither / both in one PDF; template reused on the second list (no AI call).
- Matching: list items matched to medicines; unmatched kept with the distributor's name.
- Browser (mocked): share stock list → saved → shortage book shows ✅ with the time; old list shown as old;
  no list → "Bought before from".
- SQL: shop A cannot read shop B's stock lists.

## Decisions needed before building
1. Order: Step 2 (ask button) + Step 4 fallback (purchase history in shortage book) first, since they need
   no SQL; then Step 3 (stock list reading) + the rest of Step 4. Agree?
2. Show the **quantity** from the stock list to the chemist, or only ✅ available / ❌ not available?
3. Do you have a **sample stock list PDF** from one distributor? Step 3 needs one to build the reader.
