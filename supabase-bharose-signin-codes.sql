-- One-time sign-in codes for buttons sent by the WhatsApp bot.
-- docs/bot-screens-standard.md §4. Written only by the bot-gateway server function
-- and used up by redeem-signin (service role). Users and the app never read it.
--
-- Only a SHA-256 of each code is stored: someone who reads this table cannot sign in.
-- A code lives 10 minutes and works once.

create table if not exists public.signin_codes (
  id          uuid primary key default gen_random_uuid(),
  code_hash   text not null unique,
  user_id     uuid not null references auth.users(id) on delete cascade,
  phone       text not null,
  open_page   text,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '10 minutes',
  used_at     timestamptz
);

create index if not exists signin_codes_phone_idx on public.signin_codes (phone, created_at desc);

alter table public.signin_codes enable row level security;
-- No policies and no grants: only the service role (server functions) can touch it.
revoke all on public.signin_codes from anon, authenticated;

-- Uses a code up, once. Returns the user and page, or nothing when the code is
-- unknown, used or expired. One statement, so two taps can't both succeed.
create or replace function public.use_signin_code(p_hash text)
returns table (user_id uuid, open_page text)
language sql
security definer
set search_path = public
as $$
  update public.signin_codes
     set used_at = now()
   where code_hash = p_hash and used_at is null and expires_at > now()
  returning signin_codes.user_id, signin_codes.open_page;
$$;
revoke all on function public.use_signin_code(text) from public, anon, authenticated;
grant execute on function public.use_signin_code(text) to service_role;

-- The login made with this mobile number, if any: a phone login (auth stores it as
-- 91XXXXXXXXXX) or a mobile + password login (stored as 91XXXXXXXXXX@phone.rxfingertip.app).
-- Server functions only.
create or replace function public.user_id_by_phone(p_phone text)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from auth.users
   where p_phone ~ '^91[0-9]{10}$'
     and (phone = p_phone or lower(email) = p_phone || '@phone.rxfingertip.app')
   order by (phone = p_phone) desc nulls last
   limit 1;
$$;
revoke all on function public.user_id_by_phone(text) from public, anon, authenticated;
grant execute on function public.user_id_by_phone(text) to service_role;
