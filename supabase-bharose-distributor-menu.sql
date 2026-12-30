-- =====================================================================
-- Bharose: distributor QR menu (Scan, Tick, Send).
-- NOT APPLIED. Needs the owner's approval before it runs on the live database.
-- Run after supabase-bharose-distributor-stock.sql. Safe to run more than once.
--
-- One QR per distributor, which never changes. It opens the distributor's latest list.
--  * Anyone holding the QR sees product names and In / Out. Never a price, a quantity,
--    a batch, a phone number or an id. The code is random (122 bits), so other
--    distributors' lists can't be guessed by changing it.
--  * A signed-in chemist shop can send an order. It sees prices only when the
--    distributor's owner turned prices on (off by default).
--  * An order is read only by that chemist shop and that distributor.
-- The two tables can't be read or written directly by anyone: only the functions below.
-- =====================================================================

create table if not exists public.distributor_menus (
  distributor_id  uuid primary key references public.businesses(id) on delete cascade,
  code            text not null unique default replace(gen_random_uuid()::text, '-', '') check (code ~ '^[0-9a-f]{32}$'),
  show_prices     boolean not null default false,
  created_at      timestamptz not null default now()
);

create table if not exists public.distributor_orders (
  id              uuid primary key default gen_random_uuid(),
  distributor_id  uuid not null references public.businesses(id) on delete cascade,
  chemist_id      uuid not null references public.businesses(id) on delete cascade,
  client_id       uuid not null,                 -- made on the chemist's phone: a second tap can't send twice
  list_date       date not null,
  items           jsonb not null,                -- [{name, strength, pack, qty, rate_paise}] as they were when sent
  item_count      integer not null check (item_count between 1 and 1000),
  total_paise     bigint,                        -- null when any price is not shown
  status          text not null default 'new' check (status in ('new', 'done')),
  created_by      uuid not null default auth.uid(),
  created_at      timestamptz not null default now(),
  done_at         timestamptz,
  unique (chemist_id, client_id),
  check (distributor_id <> chemist_id)
);
create index if not exists distributor_orders_dist_idx on public.distributor_orders (distributor_id, created_at desc);
create index if not exists distributor_orders_chem_idx on public.distributor_orders (chemist_id, created_at desc);

alter table public.distributor_menus enable row level security;
alter table public.distributor_orders enable row level security;
revoke all on public.distributor_menus, public.distributor_orders from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Inside helpers: not callable from the app.
-- ---------------------------------------------------------------------

-- The distributor behind a QR code, while its account is active.
create or replace function public.menu_distributor(p_code text)
returns uuid language sql stable security definer set search_path = ''
as $$
  select m.distributor_id
  from public.distributor_menus m
  join public.businesses b on b.id = m.distributor_id
  where m.code = p_code and b.business_type = 'distributor'
    and (b.status = 'approved' or (b.status = 'trial' and b.trial_ends_at > now()))
$$;

-- The latest list, one line per product: batches are combined, the best one wins, "low" counts as In.
-- k names a line without giving away anything. With several rates the highest is used, so the
-- total a chemist sees is never below the real one.
create or replace function public.menu_lines(p_distributor uuid)
returns table (k text, name text, strength text, pack text, availability text, rate_paise integer)
language sql stable security definer set search_path = ''
as $$
  select left(md5(p_distributor::text || '|' || lower(i.name) || '|' || lower(coalesce(i.strength, '')) || '|' || lower(coalesce(i.pack, ''))), 16),
         min(i.name), min(i.strength), min(i.pack),
         case when bool_or(i.availability in ('in', 'low')) then 'in'
              when bool_or(i.availability = 'out') then 'out'
              else 'unknown' end,
         coalesce(max(i.rate_paise) filter (where i.availability in ('in', 'low')), max(i.rate_paise))
  from public.distributor_stock_items i
  where i.snapshot_id = (
    select s.id from public.distributor_stock_snapshots s
    where s.distributor_id = p_distributor order by s.created_at desc, s.id limit 1)
  group by lower(i.name), lower(coalesce(i.strength, '')), lower(coalesce(i.pack, ''))
$$;

-- May this chemist shop use this distributor's menu? Raises when not.
create or replace function public.menu_check_chemist(p_distributor uuid, p_chemist uuid)
returns void language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_distributor is null then
    raise exception 'menu_not_found' using errcode = 'P0002';
  end if;
  if not public.can_operate(p_chemist)
     or not exists (select 1 from public.businesses where id = p_chemist and business_type = 'pharmacy') then
    raise exception 'menu_not_chemist' using errcode = '42501';
  end if;
  if exists (select 1 from public.distributor_grants
             where distributor_id = p_distributor and chemist_id = p_chemist and revoked_at is not null) then
    raise exception 'menu_stopped' using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Anyone with the QR: name, list date, and [k, name, strength, pack, availability] lines.
-- One json value, so a long list is never cut at the API's row limit.
-- ---------------------------------------------------------------------
create or replace function public.menu_open(p_code text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  did uuid := public.menu_distributor(p_code);
begin
  if did is null then return null; end if;
  return jsonb_build_object(
    'name', (select b.trade_name from public.businesses b where b.id = did),
    'as_of', (select s.as_of from public.distributor_stock_snapshots s
              where s.distributor_id = did order by s.created_at desc, s.id limit 1),
    'items', coalesce((select jsonb_agg(jsonb_build_array(l.k, l.name, l.strength, l.pack, l.availability) order by lower(l.name), l.strength, l.pack)
                       from public.menu_lines(did) l), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------
-- A signed-in chemist shop opens the menu: the distributor is kept in the shop's
-- "Distributor stock" (the distributor sees the shop there and can stop it), and prices
-- come back only when the distributor turned them on.
-- ---------------------------------------------------------------------
create or replace function public.menu_join(p_code text, p_chemist uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  did uuid := public.menu_distributor(p_code);
  shown boolean;
begin
  perform public.menu_check_chemist(did, p_chemist);
  insert into public.distributor_grants (distributor_id, chemist_id, created_by)
  values (did, p_chemist, auth.uid())
  on conflict (distributor_id, chemist_id) do nothing;   -- a stopped shop stays stopped
  select m.show_prices into shown from public.distributor_menus m where m.distributor_id = did;
  return jsonb_build_object('prices', case when shown then
    (select jsonb_object_agg(l.k, l.rate_paise) from public.menu_lines(did) l where l.rate_paise is not null) end);
end;
$$;

-- ---------------------------------------------------------------------
-- Send an order. p_items: [{k, qty}]. Names and prices are taken from the list here,
-- never from the phone. p_total is the total the chemist saw (null = no prices):
-- when the list or a price changed meanwhile, nothing is sent and the app shows the new list.
-- ---------------------------------------------------------------------
create or replace function public.menu_send(p_code text, p_chemist uuid, p_items jsonb, p_total bigint, p_client uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  did uuid := public.menu_distributor(p_code);
  shown boolean;
  oid uuid;
  n integer;
  lines jsonb;
  total bigint;
  found integer;
  priced integer;
begin
  perform public.menu_check_chemist(did, p_chemist);
  if p_client is null then
    raise exception 'menu_bad_order' using errcode = '22023';
  end if;
  -- One order at a time per shop: keeps the daily limit and the double-tap check exact.
  perform pg_advisory_xact_lock(hashtextextended(p_chemist::text, 0));
  select o.id, o.item_count into oid, n from public.distributor_orders o
   where o.chemist_id = p_chemist and o.client_id = p_client;
  if oid is not null then
    return jsonb_build_object('id', oid, 'items', n);
  end if;
  if (select count(*) from public.distributor_orders o
      where o.chemist_id = p_chemist and o.created_at > now() - interval '1 day') >= 100 then
    raise exception 'menu_too_many' using errcode = 'P0001';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 1000 then
    raise exception 'menu_bad_order' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) x
             where jsonb_typeof(x) <> 'object' or coalesce(x->>'k', '') = '' or coalesce(x->>'qty', '') !~ '^[1-9][0-9]{0,3}$')
     or (select count(*) <> count(distinct x->>'k') from jsonb_array_elements(p_items) x) then
    raise exception 'menu_bad_order' using errcode = '22023';
  end if;
  n := jsonb_array_length(p_items);
  select m.show_prices into shown from public.distributor_menus m where m.distributor_id = did;

  select count(*), count(l.rate_paise), sum(l.rate_paise::bigint * w.qty),
         jsonb_agg(jsonb_build_object('name', l.name, 'strength', l.strength, 'pack', l.pack, 'qty', w.qty,
                                      'rate_paise', case when shown then l.rate_paise end) order by w.at)
    into found, priced, total, lines
  from (select x.v->>'k' as k, (x.v->>'qty')::integer as qty, x.at
        from jsonb_array_elements(p_items) with ordinality as x(v, at)) w
  join public.menu_lines(did) l on l.k = w.k and l.availability <> 'out';
  if not shown or priced < n then total := null; end if;
  if found <> n or total is distinct from p_total then
    raise exception 'menu_changed' using errcode = 'P0001';
  end if;

  insert into public.distributor_orders (distributor_id, chemist_id, client_id, list_date, items, item_count, total_paise, created_by)
  select did, p_chemist, p_client, s.as_of, lines, n, total, auth.uid()
  from public.distributor_stock_snapshots s where s.distributor_id = did order by s.created_at desc, s.id limit 1
  returning id into oid;
  insert into public.distributor_grants (distributor_id, chemist_id, created_by)
  values (did, p_chemist, auth.uid()) on conflict (distributor_id, chemist_id) do nothing;
  return jsonb_build_object('id', oid, 'items', n);
end;
$$;

-- The distributors a chemist shop has scanned (or that share with it), to open again without a scan.
create or replace function public.menu_mine(p_chemist uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_member(p_chemist) then
    raise exception 'menu_not_chemist' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('name', b.trade_name, 'code', m.code) order by b.trade_name)
    from public.distributor_grants g
    join public.distributor_menus m on m.distributor_id = g.distributor_id
    join public.businesses b on b.id = g.distributor_id
    where g.chemist_id = p_chemist and g.revoked_at is null
      and public.menu_distributor(m.code) is not null), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------
-- The distributor's own QR page. The code is made the first time and never changes.
-- "rates" are a few lines to check before turning prices on.
-- ---------------------------------------------------------------------
create or replace function public.menu_my_qr(p_distributor uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  m public.distributor_menus;
begin
  if not public.can_operate(p_distributor)
     or not exists (select 1 from public.businesses where id = p_distributor and business_type = 'distributor') then
    raise exception 'menu_not_distributor' using errcode = '42501';
  end if;
  insert into public.distributor_menus (distributor_id) values (p_distributor) on conflict (distributor_id) do nothing;
  select * into m from public.distributor_menus where distributor_id = p_distributor;
  return jsonb_build_object(
    'code', m.code, 'show_prices', m.show_prices, 'owner', public.is_owner(p_distributor),
    'name', (select b.trade_name from public.businesses b where b.id = p_distributor),
    'as_of', (select s.as_of from public.distributor_stock_snapshots s
              where s.distributor_id = p_distributor order by s.created_at desc, s.id limit 1),
    'new_orders', (select count(*) from public.distributor_orders o where o.distributor_id = p_distributor and o.status = 'new'),
    'rates', coalesce((select jsonb_agg(jsonb_build_array(x.name, x.rate_paise)) from (
        select l.name, l.rate_paise from public.menu_lines(p_distributor) l
        where l.rate_paise is not null order by lower(l.name) limit 3) x), '[]'::jsonb));
end;
$$;

-- Prices on or off: the owner only.
create or replace function public.menu_set_prices(p_distributor uuid, p_on boolean)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_owner(p_distributor) or not public.can_operate(p_distributor) then
    raise exception 'menu_not_distributor' using errcode = '42501';
  end if;
  update public.distributor_menus set show_prices = coalesce(p_on, false) where distributor_id = p_distributor;
  return coalesce(p_on, false);
end;
$$;

-- ---------------------------------------------------------------------
-- Orders of one business: received (distributor) or sent (chemist). The distributor also gets the
-- shop's mobile number, to confirm the order.
-- ---------------------------------------------------------------------
create or replace function public.menu_orders(p_business uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_member(p_business) then
    raise exception 'menu_not_allowed' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', o.id, 'at', o.created_at, 'status', o.status, 'items', o.items, 'total_paise', o.total_paise,
      'received', o.distributor_id = p_business,
      'name', b.trade_name,
      'phone', case when o.distributor_id = p_business then b.phone end) order by o.created_at desc)
    from (select * from public.distributor_orders x
          where x.distributor_id = p_business or x.chemist_id = p_business
          order by x.created_at desc limit 100) o
    join public.businesses b on b.id = case when o.distributor_id = p_business then o.chemist_id else o.distributor_id end), '[]'::jsonb);
end;
$$;

create or replace function public.menu_order_done(p_order uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  update public.distributor_orders o set status = 'done', done_at = now()
   where o.id = p_order and o.status = 'new' and public.can_operate(o.distributor_id);
  if not found and not exists (select 1 from public.distributor_orders o where o.id = p_order and public.can_operate(o.distributor_id)) then
    raise exception 'menu_not_allowed' using errcode = '42501';
  end if;
end;
$$;

-- Who may call what. Supabase gives new functions to everyone by default, so take it back first.
revoke all on function public.menu_distributor(text), public.menu_lines(uuid), public.menu_check_chemist(uuid, uuid),
  public.menu_open(text), public.menu_join(text, uuid), public.menu_send(text, uuid, jsonb, bigint, uuid), public.menu_mine(uuid),
  public.menu_my_qr(uuid), public.menu_set_prices(uuid, boolean), public.menu_orders(uuid), public.menu_order_done(uuid)
  from public, anon, authenticated;
grant execute on function public.menu_open(text) to anon, authenticated;
grant execute on function public.menu_join(text, uuid), public.menu_send(text, uuid, jsonb, bigint, uuid), public.menu_mine(uuid),
  public.menu_my_qr(uuid), public.menu_set_prices(uuid, boolean), public.menu_orders(uuid), public.menu_order_done(uuid) to authenticated;
