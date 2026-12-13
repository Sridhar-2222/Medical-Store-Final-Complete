-- =====================================================================
-- Bharose: shop code for WhatsApp / short links.
-- A customer types the shop's code (e.g. "srisri") to the WhatsApp bot, or opens
-- <app>/?s=srisri, and lands on that shop's public page (name, address, call,
-- directions, join). Run after supabase-bharose-circle.sql.
-- =====================================================================

alter table public.businesses add column if not exists circle_code text;
do $$ begin
  alter table public.businesses add constraint businesses_circle_code_format check (circle_code is null or circle_code ~ '^[a-z][a-z0-9]{2,19}$');
exception when duplicate_object then null; end $$;
create unique index if not exists businesses_circle_code_key on public.businesses (circle_code) where circle_code is not null;
grant select (circle_code) on public.businesses to authenticated;

-- Words the WhatsApp bot uses itself, never a shop code.
create or replace function public.circle_code_reserved(p_code text)
returns boolean language sql immutable set search_path = ''
as $$
  select p_code = any (array['hi','hai','hello','help','menu','start','stop','undo','pending','sale','sales',
    'purchase','bharose','admin','app','shop','chemist','customer','login','join','ok','yes','no','thanks'])
$$;

-- Owner sets or clears the code. Returns the saved code.
create or replace function public.set_circle_code(p_business uuid, p_code text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare c text := nullif(lower(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')), '');
begin
  if not public.is_owner(p_business) then
    raise exception 'Only the owner can change the shop code' using errcode = '42501';
  end if;
  if c is not null and (c !~ '^[a-z][a-z0-9]{2,19}$' or public.circle_code_reserved(c)) then
    raise exception 'Shop code: 3-20 letters/numbers, starting with a letter' using errcode = '22023';
  end if;
  begin
    update public.businesses set circle_code = c where id = p_business;
  exception when unique_violation then
    raise exception 'This shop code is already taken' using errcode = '23505';
  end;
  return c;
end;
$$;

-- Public card of an open shop, by code or id. Anyone (also not logged in) may read it:
-- only what a shop board shows. Shops that closed the circle or are not operating are hidden.
create or replace function public.public_shop(p_code text default null, p_business uuid default null)
returns table (id uuid, trade_name text, address text, phone text, lat double precision, lng double precision, code text)
language sql stable security definer set search_path = ''
as $$
  select b.id, b.trade_name, b.address, b.phone, b.lat, b.lng, b.circle_code
  from public.businesses b
  where ((p_code is not null and b.circle_code = lower(btrim(p_code))) or (p_code is null and b.id = p_business))
    and public.circle_shop_ok(b.id)
  limit 1
$$;

revoke execute on function public.set_circle_code(uuid, text) from public, anon;
revoke execute on function public.public_shop(text, uuid) from public;
revoke execute on function public.circle_code_reserved(text) from public, anon;
grant execute on function public.set_circle_code(uuid, text) to authenticated;
grant execute on function public.public_shop(text, uuid) to anon, authenticated, service_role;
grant execute on function public.circle_code_reserved(text) to authenticated, service_role;
