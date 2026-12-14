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

-- WhatsApp PIN sign-in (14 Dec 2026): the bot sends a 6-digit PIN in the chat and the
-- person types it in the app with their mobile number. Stored like a code (SHA-256 of
-- "<10-digit mobile>:<pin>"), lives 5 minutes, works once, and dies after 5 wrong tries.
alter table public.signin_codes add column if not exists kind  text not null default 'link';
alter table public.signin_codes add column if not exists tries int  not null default 0;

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
   where code_hash = p_hash and kind = 'link' and used_at is null and expires_at > now()
  returning signin_codes.user_id, signin_codes.open_page;
$$;
revoke all on function public.use_signin_code(text) from public, anon, authenticated;
grant execute on function public.use_signin_code(text) to service_role;

-- Uses a WhatsApp PIN up, once. Only the newest live PIN for the number counts; a wrong
-- PIN adds a try, and the fifth wrong try ends that PIN. Returns the user, or nothing.
create or replace function public.use_signin_pin(p_phone text, p_hash text)
returns table (user_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  select c.id, c.code_hash, c.user_id, c.tries into r
    from public.signin_codes c
   where c.phone = p_phone and c.kind = 'pin' and c.used_at is null and c.expires_at > now()
   order by c.created_at desc
   limit 1
   for update;
  if r.id is null then return; end if;
  if r.code_hash = p_hash then
    update public.signin_codes set used_at = now() where id = r.id;
    user_id := r.user_id;
    return next;
    return;
  end if;
  update public.signin_codes
     set tries = tries + 1,
         expires_at = case when tries + 1 >= 5 then now() else expires_at end
   where id = r.id;
end;
$$;
revoke all on function public.use_signin_pin(text, text) from public, anon, authenticated;
grant execute on function public.use_signin_pin(text, text) to service_role;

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

-- One database round trip for the bot (15 Dec 2026). The gateway used to make five calls
-- in a row; from a far edge region that took over 4 seconds and the bot gave up.
-- The accounts behind a 10-digit mobile: owners of shops registered with it, and the login
-- made with it. chemist = true when a shop with this number has an owner.
create or replace function public.bot_accounts(p_phone text)
returns table (user_ids uuid[], chemist boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with owners as (
    select m.user_id
      from public.businesses b
      join public.business_members m on m.business_id = b.id and m.role = 'owner' and m.active
     where b.phone = p_phone
  ), login as (
    select public.user_id_by_phone('91' || p_phone) as user_id
  ), ids as (
    select user_id from owners union select user_id from login where user_id is not null
  )
  select coalesce(array_agg(user_id), '{}'), exists (select 1 from owners) from ids;
$$;
revoke all on function public.bot_accounts(text) from public, anon, authenticated;
grant execute on function public.bot_accounts(text) to service_role;

-- Makes a sign-in link code or a WhatsApp PIN for the one account behind a mobile.
-- Returns 'ok', or why not: 'none' (no account), 'many' (more than one account),
-- 'rate' (5 already in the last 10 minutes). Stores the hash only.
create or replace function public.bot_issue_signin(p_phone text, p_kind text, p_hash text, p_open text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  ids uuid[];
begin
  if p_phone !~ '^[6-9][0-9]{9}$' or p_kind not in ('link', 'pin') then return 'none'; end if;
  select a.user_ids into ids from public.bot_accounts(p_phone) a;
  if coalesce(array_length(ids, 1), 0) = 0 then return 'none'; end if;
  if array_length(ids, 1) > 1 then return 'many'; end if;
  if (select count(*) from public.signin_codes c
       where c.phone = p_phone and c.created_at >= now() - interval '10 minutes') >= 5 then
    return 'rate';
  end if;
  insert into public.signin_codes (code_hash, user_id, phone, kind, open_page, expires_at)
  values (p_hash, ids[1], p_phone, p_kind, case when p_kind = 'link' then p_open end,
          now() + case when p_kind = 'pin' then interval '5 minutes' else interval '10 minutes' end);
  delete from public.signin_codes where expires_at < now() - interval '24 hours';
  return 'ok';
end;
$$;
revoke all on function public.bot_issue_signin(text, text, text, text) from public, anon, authenticated;
grant execute on function public.bot_issue_signin(text, text, text, text) to service_role;

-- Sign in from the bot with the PIN set in the app (14 Dec 2026). The PIN is the
-- password of the mobile login (More > Set my sign-in PIN). The bot sends the WhatsApp
-- number, the PIN and the page; when one number has several accounts, the PIN picks the
-- one whose password matches. Answers 'ok' (and stores a one-time link code, hash only),
-- or 'wrong_pin', 'none' (no account on this number), 'rate' (5 tries or codes already
-- in 10 minutes). A wrong PIN counts as a try. The PIN is never stored.
create or replace function public.bot_pin_open(p_phone text, p_pin text, p_hash text, p_open text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  ids uuid[];
  hit uuid[];
begin
  if p_phone !~ '^[6-9][0-9]{9}$' then return 'none'; end if;
  if (select count(*) from public.signin_codes c
       where c.phone = p_phone and c.created_at >= now() - interval '10 minutes') >= 5 then
    return 'rate';
  end if;
  select a.user_ids into ids from public.bot_accounts(p_phone) a;
  if coalesce(array_length(ids, 1), 0) = 0 then return 'none'; end if;
  if p_pin ~ '^[0-9]{6}$' then
    select array_agg(u.id) into hit
      from auth.users u
     where u.id = any(ids)
       and u.deleted_at is null
       and (u.banned_until is null or u.banned_until < now())
       and coalesce(u.encrypted_password, '') <> ''
       and u.encrypted_password = extensions.crypt(p_pin, u.encrypted_password);
  end if;
  if coalesce(array_length(hit, 1), 0) <> 1 then
    -- A try that didn't sign in: kept only so it counts toward the limit.
    insert into public.signin_codes (code_hash, user_id, phone, kind, used_at, expires_at)
    values (encode(extensions.gen_random_bytes(32), 'hex'), ids[1], p_phone, 'fail', now(), now());
    return 'wrong_pin';
  end if;
  insert into public.signin_codes (code_hash, user_id, phone, kind, open_page)
  values (p_hash, hit[1], p_phone, 'link', p_open);
  return 'ok';
end;
$$;
revoke all on function public.bot_pin_open(text, text, text, text) from public, anon, authenticated;
grant execute on function public.bot_pin_open(text, text, text, text) to service_role;
