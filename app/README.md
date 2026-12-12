# Bharose · Chemist Circle app (pilot)

Mobile web app for business login and registration. It talks directly to the Supabase project
`rx-fingertip-care` (Mumbai) using the publishable key in `config.js`. All data is protected by Row
Level Security (see `../supabase-bharose-core-schema.sql`).

## Screens (Telugu / English)

1. **Sign in / New account** (email + password, at least 8 characters).
2. **Register business:** type, shop name, GSTIN (check digit verified while typing, state shown),
   drug licence 1 and 2, mobile, address, and an optional "I need GST tax invoices" choice (default is composition).
   GSTIN and drug licence are required for pharmacies and distributors.
3. **Status:** pending, approved (today's bills, sales, stock batches) or rejected/suspended with the reason.
4. **Help desk:** pending list with full details, Approve / Reject / Suspend with a reason.

Billing, purchase entry, stock and bill history come next and show as "Coming soon".

## Supabase settings (dashboard, one time)

1. **Authentication → Sign In / Providers → Email:** turn **Confirm email OFF** for the pilot.
   The built-in mail service only delivers to project team members and is rate-limited, so chemists
   would never receive the confirmation mail. The help desk approval is the real gate.
2. **Authentication → URL Configuration:** add the app URL (from GitHub Settings → Pages,
   followed by `/app/`) to **Redirect URLs**.
3. **Make someone help desk:** after they sign up, run once in the SQL editor:
   `insert into public.helpdesk_admins (user_id) select id from auth.users where email = 'their@email';`

## Hosting

`.github/workflows/deploy-pages.yml` publishes the repository root to GitHub Pages on every push
to `main`. The app is then served at `<pages-url>/app/`. The Supabase library is bundled in
`vendor/supabase.js` (MIT licence, @supabase/supabase-js 2.120.0), so no CDN is needed.

## Test

`npm run test:ui` runs the whole flow in Chromium against a simulated Supabase (sign up, validation,
registration, help desk approval, dashboard, HTML escaping, 390 px width).
