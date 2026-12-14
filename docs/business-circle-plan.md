# Business Circle plan

Status key: **Live** = in the app now · **Planned** = agreed, not built · **Open** = waiting for a decision.
Process: one feature at a time — plan, agree, then build.

## 1. One Circle for every business
- Same app for chemists, hospitals, labs, grocery, salons… (**Planned**: open registration to other types)
- Words follow the type: పేషెంట్ (chemist) / కస్టమర్ (others) (**Planned**)
- Core for all: customer list, invite, join/leave, map, call, WhatsApp, videos (**Live** for chemists), services list (**Planned**)
- Modules by type: chemist = prescription, stock check, medicine request (**Live**); clinic = appointments, salon = booking (**Planned**)

## 2. How customers come in
| Way | Status |
|---|---|
| Bill phone number → circle list automatically | Live |
| Circle screen (మరిన్ని → 🤝 కస్టమర్ సర్కిల్) → 📩 WhatsApp invite | Live |
| Contacts / "+ నంబర్" add | Live |
| OTP login with a listed number → auto-join, ✓ ఉండు / ✗ వద్దు | Live |
| Join link inside the WhatsApp receipt (only for not-yet-joined) | Planned |
| QR code at the counter | Planned |
| "Select many → invite" | Planned |
| WhatsApp bot ("Hi" → choose shop → join) | Planned, needs WhatsApp Business number |

WhatsApp is needed only for the first click; after joining everything stays in the app.

## 3. Who owns the relationship (two layers)
- **Bharose account** (login, file locker): belongs to the customer.
- **Shop membership**: the shop's relationship.
- Joined through the chemist's app → the chemist's customer; Bharose only sends service messages.
- Joined through the Bharose bot → shop member **and** a direct Bharose user, with consent shown at the first message.
- Bharose never sells data, never shows a rival shop's offers to a shop's customers.

## 4. Roles inside one Circle (**Planned**, demo page made)
- Roles: partner, attendant, distributor, other retailer, customer/patient.
- Admin (creator) sets on/off switches per role; can make a partner co-admin.
- Each member controls only their own name/phone visibility and private file locker.
- Fixed locks: customers never see each other; H1/patient registers owner-only; distributors never see customers; purchase price and sales owner-only.

## 5. Circle to circle (**Planned**)
- Each Circle is open (listed) or hidden (default).
- Invitations are one-way; two-way when both invite. Members never shown across circles.

## 6. Health information pages (**Planned**)
- Hospitals, labs, clinics build their own page with Bharose tools (template, photos/videos, services, map, enquiry, AI writing).
- AI claims check + help-desk approval before going live.
- Chemist picks pages to show under **"🩺 మీ ఆరోగ్య అవసరాలకు"** — no partner/sponsor words.
- Partner sees only view/tap counts. No per-patient commission.
- **Open**: title for non-health pages ("📍 మీ దగ్గర్లో" or leave out).

## 7. When the home shop can't serve (**Planned**)
1. **Home shop first**: it can source from a linked retailer. If it marks "లేదు" or doesn't reply in the set time (e.g. 2 hours), the customer gets "దగ్గర్లో చూడు".
2. **Universal zone** (అన్ని షాపులు): customer opens it, or it opens automatically if the customer turned on "ఆటోమేటిక్".
   - Only open circles appear. Sorted by distance only, no paid ranking.
   - Results show product, ఉంది / లేదు, MRP, distance + area (no exact pin), and a **random code per search** (e.g. #K7Q). **Shop names hidden.**
   - Customer taps a result → that shop is revealed (name, map, call, WhatsApp) and told "a customer chose you".
   - Customer stays anonymous until they send an order/request to that shop.
   - Anonymous request: "ఎవరి దగ్గర ఉంది?" → nearby shops answer ఉంది → customer picks.
   - Shops see demand counts (e.g. "Dolo 650: 5 searches near you").
   - Daily limit on reveals per person, so stock lists can't be harvested.
   - Legal: availability only; sale, bill, payment at the shop. Prescription needed at the shop; H1/X drugs never listed.
3. Emergency/night: open and 24-hour pharmacies shown straight away.
4. Customer free to join several circles and leave any; old shop sees only reason counts.

## 8. Customer freedom
- Leave any time; that shop can never re-add the number automatically. (**Live**)
- File locker goes with the customer. (**Live**)
- Main shop, reason when leaving, send files to new shop, open orders on leaving. (**Planned**)

## 9. Messaging later
- WhatsApp Business: automatic receipts, reminders, bulk invites; Meta-approved formats.
- Bharose bot number for entry/joining; each chemist's own number later for receipts and reminders.

## Open questions
1. Free trial for partners?
2. First partner type: hospital, lab or children's classes?
3. Title for non-health pages.
4. Build order — suggested: receipt link + QR → role switches → services → home shop first + universal zone → health pages → other business types → WhatsApp bot.
