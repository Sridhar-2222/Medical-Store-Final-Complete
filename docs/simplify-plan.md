# Bharose Pharma: simple chemist app plan (15 Dec 2026)

Status: **plan only, waiting for the owner's yes.** Nothing is built, hidden or removed yet.
Goal: a plain daily tool for a chemist at the counter, not a high-end AI tool.
One version of each screen. Fewer screens. A developer's decision on what goes.

## 1. What the app has today

- Home: 10 tiles + a bell + a 6-button bar at the bottom = **17 ways in** from one screen.
- About **45 screens**: 30 for the shop, 12 for customers (circle app), plus sign-in, register, helpdesk.
- Live data (15 Dec): 3 shops, 0 bills, 1 stock row, 0 shortage rows, 0 photos, 0 customer orders,
  0 videos, 0 staff. **Nothing is in daily use yet, so cutting screens now loses no data.**

### Duplicates found
| Same thing | Where it opens from today |
|---|---|
| Stock alerts | Home tile, bell, Stock screen (3 ways) |
| Shortage book | Home tile, Stock screen |
| Purchase bills | Home tile, Stock screen |
| Distributor dues | Purchase screen, Accounts screen |
| Sales, Stock, Accounts, Patients | Home tiles **and** the bottom bar |
| Low stock | Alerts "Low" tab **and** Shortage book "add low" |
| Photos | Home "Prescription photos", inside each patient, the shared-files inbox |
| Sign-in | 3 tabs: Mobile + PIN, email sign-in, email sign-up |

Middle screens that only hold 2–3 buttons: Sales, Purchase, Stock, Accounts. Each adds one tap.

## 2. The simple home (one screen, 4 big buttons)

| Button | Opens |
|---|---|
| 🧾 New bill / కొత్త బిల్లు | The bill screen directly |
| 📝 Shortage book / షార్టేజ్ బుక్ (🔔 count) | The approved shortage book design, unchanged |
| 🚚 Stock in / స్టాక్ ఇన్ | One screen: 📸 bill photo or ✍️ type |
| 💊 Stock / స్టాక్ (alert count) | Search medicine; tabs: My stock · Alerts · Distributor stock |

Top line: shop name and today's sales (₹ and number of bills). No bell.
Bottom bar, 4 buttons: 🏠 Home · 🧾 Bills · 💊 Stock · ⋯ More.

## 3. Keep, merge, hide, remove

**Keep (daily):** bill, old bills, receipt, shortage book (approved design), stock in (photo or typed),
bills-received list from WhatsApp, stock list, new medicine, distributor stock list (live), patient reminder.

**Merge:**
- Sales, Purchase, Stock and Accounts middle screens → gone; their buttons move onto the screens above.
- Alerts → a tab on Stock. Low stock lives in one place (Alerts tab, with "add to shortage book").
- Cash book, customer dues, distributor dues, expenses, sales summary → one **Account book** screen with tabs, in More.
- Patients + prescription photos → one **Patients** screen (each patient with their photos), in More.

**More menu (not daily):** Account book · Patients · Schedule drugs register (owner) · Staff salary (owner) ·
Shop details and licence (owner) · Set my PIN · Add a shop · Log out.

**Hide from the shop app (code kept, comes back later as its own part):**
customer orders, business circle, shop videos, emergency places, and the 12 customer-app screens.

**Remove:**
- Email sign-up tab, and email sign-in as a tab. Sign-in = Mobile + PIN only.
  Old email logins get a small "Other way to sign in" link, so nobody is locked out.
- The bell and the duplicate home tiles.
- Settings "app mode: Full / Stock only" → replaced by the simple home (one layout for all).

Result: about **45 → 20 screens** a shop sees, **17 → 8 ways in** from home.

## 4. Stop old screens coming back

- A **screen list** (`docs/screen-register.md`, made in step 1) names every allowed screen.
- An automatic test fails if the app can open a screen that is not on the list.
- When a screen is replaced, the old one is deleted in the same change, never kept "just in case".
- Any session that wants a new screen must add it to the list first, with the owner's OK.

## 5. Build approach (owner's instruction)

- Build the simple daily app **as a separate part first**, so the chemist can run it easily.
- Then add each chemist need (requisition) one at a time, each tested by the owner on a phone.
- When every need is built and tested, remake it as the **full product** and retire the old screens.

## 6. Order of work after the owner's yes

Starts only after the other thread's three fixes go live (shortage book partial deliveries,
"Did you send it?" notice, bulk bill photos), so the two pieces of work don't clash.

1. New 4-button home, 4-button bottom bar, screen list + test. No data changes.
2. Merge the middle screens; Stock tabs; Account book tabs; Patients + photos.
3. Hide customer circle screens from the shop app.
4. Sign-in: Mobile + PIN only, with the "other way" link.

Each step: owner's phone test, then owner's "go live". No database changes are needed for steps 1–4.
