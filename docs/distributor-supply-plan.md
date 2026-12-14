# Distributor supply view: plan (step 1)

Status key: **Live** = in the app now · **Planned** = agreed, not built · **Open** = waiting for a decision.
Process: plan, agree, then build. Register ID: **DS-01** (see `feature-register.md`).

## Goal
Show a chemist, for any medicine, **which distributors supply it**, using only the purchase bills the
app already reads. The distributor does nothing. This is **not stock**: it says "this distributor
supplies it", not "it is in stock now". Stock (a daily report sent at 12:00) is step 2, later.

## What already exists (reuse, don't rebuild)
| Piece | Where | Used for |
|---|---|---|
| Bill reading → lines matched to `medicine_master` | `extract-purchase-bill`, `app/pbill.js` | source data |
| Distributor GSTIN captured from the bill | `pbill.js` (`distributors.gstin`) | the link key |
| One row per medicine per stock-in | `purchase_lines` (PU-01) | history |
| "🕘 Last bought" | `lastPurchases` in `lib/bharoseFunctions.js` | shows newest purchase only |
| Medicine search box | `findMedicine` / `mountSearch` | entry point |

## Two parts

### 1a. My distributors for this medicine (own bills only): **Planned**
- Data: this shop's own `purchase_lines`. No other shop's data, so no privacy question.
- New function `suppliersFor(skuId)` (read) in the functions library:
  one row per distributor, newest first: distributor name, last date, last batch + expiry, last MRP,
  last rate (own rate, owner only, as today), times bought in the last 180 days.
- Screens (no new menu):
  - **Shortage book**: under each item, "Supplied by: ABC Pharma (12 Dec), XYZ (3 Nov)".
    Tapping a name picks that distributor for "Order from distributor".
  - **Stock in / medicine search result**: "🕘 Last bought" becomes a tap that opens the full list.
  - **Distributors screen**: tap a distributor → the items you bought from them (search + last date).
- Cost: one query; uses the existing `purchase_lines_sku_idx`. No SQL change.

### 1b. Other distributors near you that supply it (pooled across shops): **Open**, needs a decision
Gives a chemist distributors they don't buy from yet. Uses other shops' bills, so strict rules:
- Key: distributor **GSTIN** only (rows without GSTIN are never pooled).
- Shown: distributor name, area/district (from GSTIN state + the shops' addresses), "supplies this
  medicine (seen in the last 90 days)". **Never** shown: rates, discounts, quantities, batches,
  which shop bought, or how many times.
- Shown only when **at least 3 different shops** have bills for that distributor + medicine, so
  no single chemist's purchases can be worked out.
- A shop can switch off "use my bills for the area list" (default: on? → **Open**).
- Built as a `security definer` SQL function returning only the allowed columns; the
  `purchase_lines` read policy stays "own shop only".
- Needs: a new SQL file (`supabase-bharose-supply-map.sql`), a GSTIN index on `distributors`,
  and a distributor card (name, phone from the most common entry, district).

## Out of scope for step 1
Live or daily stock, ordering inside the app, distributor accounts/login, rates from other shops.

## Tests
- Unit: `suppliersFor` groups and sorts correctly; owner-only rate hidden for staff.
- Browser (mocked DB): shortage book shows suppliers; tap picks distributor; empty history says nothing.
- 1b SQL: fewer than 3 shops → nothing returned; no rate/qty columns in the result; staff of shop A
  can never read shop B's `purchase_lines` directly.

## Decisions needed before building
1. Build **1a only** first (recommended: no privacy risk, a few days), or 1a + 1b together?
2. For 1b: pooling **on by default** with a switch to turn it off, or **off until the shop turns it on**?
3. For 1b: minimum shops before showing a distributor: 3 (recommended) or another number?
