# Bharose Pharma billing engine: plan and status

Goal: mobile billing that is fast at the counter, simple for staff and fully visible to the owner,
with no Tally, no computer and no accounting screens. AI helps but is never required.

## Architecture

```
lib/billing-engine/core.js      generic retail: prices, discounts, GST, payments, invoice no., returns
lib/billing-engine/pharmacy.js  pharmacy rules: strip/loose, MRP cap, expiry, FEFO batches, Schedule H/H1
```

The engine is pure code (no database, network or AI). The same file runs **on the phone**
(offline billing) and **on the server** (re-checks every synced bill), so the totals always agree.
Other retail businesses reuse `core.js` and add their own rule file next to `pharmacy.js`.

Money is whole paise and prices are MRP-inclusive. A loose sale is priced from the pack price and
rounded once per line (Rs 35.00 strip of 15, 7 tablets = Rs 16.33).

## Requirement status

| Requirement | Status | Where |
|---|---|---|
| Distributor-supported product data | Partly: purchase invoice photo reading and catalog matching exist | `lib/billService.js`, `supabase-bill-bot-schema.sql` |
| Medicine name search | Exists (trigram search) | `search_medicine_sku` |
| Automatic batch/expiry selection, staff confirms | **Done in engine** (earliest expiry first, expired skipped) | `pharmacy.suggestBatches` |
| Strip and loose-tablet billing | **Done** | `pharmacy.pharmacyLine` |
| Automatic MRP and selling rate, never above MRP | **Done** | `pharmacy.pharmacyLine` |
| Item and overall discount | **Done** (overall discount spread exactly across lines) | `core.computeBill` |
| Cash, UPI, card, credit, split payments | **Done** (change for cash; credit needs a customer) | `core.settlePayments` |
| Wi-Fi and Bluetooth printing | To build in the phone app (ESC/POS 58/80 mm) | Phase 2 |
| Offline billing | Engine is offline-ready; phone storage and sync to build | Phase 2 |
| Sales and purchase returns | **Sales return done** (credit note, never more than sold) | `core.computeReturn` |
| Automatic stock deduction | Exists on server (exactly once per line) | `apply_bill_line` |
| Duplicate bill prevention | **Done**: bill id made on the phone plus a content fingerprint | `createBillId`, `billFingerprint` |
| GST invoice in background | **Done**: tax invoice (CGST/SGST or IGST) or bill of supply for composition dealers | `core.computeBill` |
| Handwritten bill reading | Exists (AI-assisted, pharmacist confirms) | `lib/geminiBill.js` |
| Voice billing | To build (AI turns speech into the same draft lines) | Phase 3 |
| Automatic profit | **Done** (taxable value minus batch cost; flagged when cost unknown) | `core.computeBill` |
| Bharose Store customer connectivity | To design | Phase 4 |

## Fundamental rules and how they are enforced

| Rule | Enforcement |
|---|---|
| Works when AI fails | The engine has no AI. AI only proposes draft lines. |
| Works offline, syncs later | Each phone has its own invoice series (`BP1/2627/000123`), so offline phones never clash. The server re-runs the engine on sync. |
| Printer failure never duplicates a sale | `finalizeBill` returns a frozen bill. Printing only reads it. The server ignores a repeated `clientBillId`. |
| Handwritten estimates stay separate | `source: 'handwritten_estimate'` makes `verified: false`, and `summarizeSales` reports them apart. |
| Every bill retrievable and reprintable | The frozen bill is stored as is; a reprint renders the same object. |
| Minimal typing | Search plus suggested batch plus default rate (MRP) plus default quantity; staff only taps. |

## Decisions the owner should confirm

1. **Rounding.** Bills round to the nearest rupee, so the demo's Rs 121.95 becomes Rs 122.00 with a round-off of +0.05. This can be turned off.
2. **Composition dealers.** Many small chemists are on the GST composition scheme and must issue a
   *bill of supply* without GST. Each pharmacy's tax mode is set once at registration.
3. **Discount limit.** Set a maximum staff discount (for example 15%). Higher discounts warn, and later they can need owner approval.
4. **Schedule H1 / X.** These bills need a patient name and the prescriber's name and address in the register (`missingRegisterFields`).
5. **GST rates per product** come from the catalog (most medicines are 5% since the 2025 GST revision; confirm per HSN with the CA).
6. **E-invoicing** (IRN) applies only above Rs 5 crore turnover for B2B sales. It isn't needed for counter sales.

## Phases

1. **Now:** billing engine (done), multi-pharmacy login with GSTIN and drug licence, and saving bills and returns on the server.
2. **Phone app:** counter billing screen (Telugu/English), offline storage and sync, Wi-Fi/Bluetooth printing, bill history and reprint, pending payments.
3. **AI helpers:** voice billing and handwritten bills, both feeding the same draft screen.
4. **Accounting and store:** purchase returns, supplier dues, GST reports for the CA, Bharose Store customer link.
