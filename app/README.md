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
