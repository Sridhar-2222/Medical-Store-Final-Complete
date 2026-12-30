-- =====================================================================
-- Bharose: distributor daily stock list (handover plan step 4).
-- NOT APPLIED. Needs the owner's approval before it runs on the live database.
--
-- A distributor shares a daily list of stock (a snapshot). Only authorised chemists
-- see it, through one function that never returns prices or other commercial data.
-- Snapshots are dated lists, never live inventory. Only the latest list per
-- distributor is shown to chemists; older lists are kept for the distributor's history.
-- Writes go only through the functions below (no direct inserts or updates).
--
-- Foundation for later sync from distributor desktop software: `source` already
-- allows 'api' and 'desktop'; the same publish function accepts their rows.
-- =====================================================================

-- Which chemists a distributor shares its stock with.
create table if not exists public.distributor_grants (
  id              uuid primary key default gen_random_uuid(),
  distributor_id  uuid not null references public.businesses(id) on delete cascade,
  chemist_id      uuid not null references public.businesses(id) on delete cascade,
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now(),
  revoked_at      timestamptz,
  unique (distributor_id, chemist_id),
  check (distributor_id <> chemist_id)
);

-- One row per uploaded list (a snapshot).
create table if not exists public.distributor_stock_snapshots (
  id              uuid primary key default gen_random_uuid(),
  distributor_id  uuid not null references public.businesses(id) on delete cascade,
  as_of           date not null,
  source          text not null default 'csv' check (source in ('excel', 'csv', 'api', 'desktop')),
  file_name       text,
  row_count       integer not null default 0,
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now()
);
create index if not exists distributor_stock_snapshots_latest_idx
  on public.distributor_stock_snapshots (distributor_id, created_at desc);

-- The lines of a list. rate_paise is the distributor's own price: private to the distributor.
create table if not exists public.distributor_stock_items (
  id              uuid primary key default gen_random_uuid(),
  snapshot_id     uuid not null references public.distributor_stock_snapshots(id) on delete cascade,
  distributor_id  uuid not null references public.businesses(id) on delete cascade,
  name            text not null check (length(name) between 1 and 200),
  strength        text,
  pack            text,
  batch           text check (batch is null or length(batch) <= 60),
  qty             integer check (qty is null or qty >= 0),
  availability    text not null check (availability in ('in', 'low', 'out', 'unknown')),
  rate_paise      integer check (rate_paise is null or rate_paise >= 0),
  sku_key         text not null,
  unique (snapshot_id, sku_key)
);

alter table public.distributor_grants enable row level security;
alter table public.distributor_stock_snapshots enable row level security;
alter table public.distributor_stock_items enable row level security;

-- Direct reads: the distributor's own team, and for grants also the chemist.
drop policy if exists dg_read on public.distributor_grants;
create policy dg_read on public.distributor_grants for select
  using (public.is_member(distributor_id) or public.is_member(chemist_id));

drop policy if exists dss_read on public.distributor_stock_snapshots;
create policy dss_read on public.distributor_stock_snapshots for select
  using (public.is_member(distributor_id));

drop policy if exists dsi_read on public.distributor_stock_items;
create policy dsi_read on public.distributor_stock_items for select
  using (public.is_member(distributor_id));

-- No direct writes at all: everything goes through the functions.
revoke all on public.distributor_grants, public.distributor_stock_snapshots, public.distributor_stock_items from anon, authenticated;
grant select on public.distributor_grants, public.distributor_stock_snapshots, public.distributor_stock_items to authenticated;

-- ---------------------------------------------------------------------
-- Publish a list (the distributor's owner or staff who can operate).
-- p_items: [{name, strength, pack, batch, qty, availability, rate_paise, sku_key}]
-- One line per medicine+strength+pack+batch. Exact duplicates are ignored (first kept);
-- different batches of one medicine are kept as separate rows.
-- ---------------------------------------------------------------------
create or replace function public.distributor_publish(
  p_distributor uuid, p_as_of date, p_source text, p_file_name text, p_items jsonb)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  sid uuid;
  n integer;
begin
  if not public.can_operate(p_distributor) then
    raise exception 'Not allowed to share stock for this distributor' using errcode = '42501';
  end if;
  if not exists (select 1 from public.businesses where id = p_distributor and business_type = 'distributor') then
    raise exception 'Only a distributor can share a stock list' using errcode = '22023';
  end if;
  if p_as_of is null or p_as_of < current_date - 30 or p_as_of > current_date + 1 then
    raise exception 'The list date must be within the last 30 days' using errcode = '22023';
  end if;
  if p_source not in ('excel', 'csv', 'api', 'desktop') then
    raise exception 'Unknown source' using errcode = '22023';
  end if;
  if jsonb_typeof(p_items) <> 'array' then
    raise exception 'Items must be a list' using errcode = '22023';
  end if;
  n := jsonb_array_length(p_items);
  if n = 0 or n > 10000 then
    raise exception 'A list needs between 1 and 10000 lines' using errcode = '22023';
  end if;

  insert into public.distributor_stock_snapshots (distributor_id, as_of, source, file_name, row_count)
  values (p_distributor, p_as_of, p_source, left(coalesce(p_file_name, ''), 200), 0)
  returning id into sid;

  insert into public.distributor_stock_items
    (snapshot_id, distributor_id, name, strength, pack, batch, qty, availability, rate_paise, sku_key)
  select sid, p_distributor,
         left(trim(x->>'name'), 200),
         nullif(left(trim(x->>'strength'), 60), ''),
         nullif(left(trim(x->>'pack'), 60), ''),
         nullif(left(trim(x->>'batch'), 60), ''),
         nullif(x->>'qty', '')::integer,
         coalesce(nullif(x->>'availability', ''), 'unknown'),
         nullif(x->>'rate_paise', '')::integer,
         left(x->>'sku_key', 300)
  from jsonb_array_elements(p_items) as x
  where length(trim(coalesce(x->>'name', ''))) > 0 and length(coalesce(x->>'sku_key', '')) > 0
  on conflict (snapshot_id, sku_key) do nothing;

  update public.distributor_stock_snapshots
     set row_count = (select count(*) from public.distributor_stock_items where snapshot_id = sid)
   where id = sid;
  return sid;
end;
$$;

-- ---------------------------------------------------------------------
-- Grant or re-grant a chemist, by its shop code or its mobile number.
-- Only the distributor's owner can do this. Returns the chemist's shop name.
-- ---------------------------------------------------------------------
create or replace function public.distributor_grant(p_distributor uuid, p_chemist_code text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  cid uuid;
  cname text;
  key text := lower(regexp_replace(coalesce(p_chemist_code, ''), '[^A-Za-z0-9]', '', 'g'));
  digits text := right(regexp_replace(coalesce(p_chemist_code, ''), '\D', '', 'g'), 10);
begin
  if not public.is_owner(p_distributor) then
    raise exception 'Only the distributor owner can share stock' using errcode = '42501';
  end if;
  select b.id, b.trade_name into cid, cname
  from public.businesses b
  where b.business_type = 'pharmacy'
    and b.status in ('approved', 'trial')
    -- circle_code comes from supabase-bharose-shop-code.sql, which may not be applied yet;
    -- reading it through jsonb keeps this working (by mobile number) without that column.
    and (((to_jsonb(b)->>'circle_code') is not null and (to_jsonb(b)->>'circle_code') = key)
         or (length(digits) = 10 and b.phone = digits))
  limit 1;
  if cid is null then
    raise exception 'No active chemist with this shop code or mobile number' using errcode = 'P0002';
  end if;
  if cid = p_distributor then
    raise exception 'That is your own shop' using errcode = '22023';
  end if;
  insert into public.distributor_grants (distributor_id, chemist_id, created_by)
  values (p_distributor, cid, auth.uid())
  on conflict (distributor_id, chemist_id) do update set revoked_at = null;
  return cname;
end;
$$;

-- Share with a chemist shop the same person owns (pilot: one login, many test shops,
-- often with the same mobile number). Picks the shop by id, so numbers can't clash.
create or replace function public.distributor_grant_own(p_distributor uuid, p_chemist uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  cname text;
begin
  if not public.is_owner(p_distributor) or not public.is_owner(p_chemist) then
    raise exception 'Only the owner of both shops can do this' using errcode = '42501';
  end if;
  select b.trade_name into cname from public.businesses b
   where b.id = p_chemist and b.business_type = 'pharmacy' and b.status in ('approved', 'trial');
  if cname is null then
    raise exception 'No active chemist with this shop code or mobile number' using errcode = 'P0002';
  end if;
  insert into public.distributor_grants (distributor_id, chemist_id, created_by)
  values (p_distributor, p_chemist, auth.uid())
  on conflict (distributor_id, chemist_id) do update set revoked_at = null;
  return cname;
end;
$$;

-- Stop sharing with a chemist. The chemist keeps nothing: their view is checked each time.
create or replace function public.distributor_revoke(p_distributor uuid, p_chemist uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_owner(p_distributor) then
    raise exception 'Only the distributor owner can change sharing' using errcode = '42501';
  end if;
  update public.distributor_grants set revoked_at = now()
   where distributor_id = p_distributor and chemist_id = p_chemist and revoked_at is null;
end;
$$;

-- The chemists a distributor shares with: shop name and status only.
create or replace function public.distributor_grants_list(p_distributor uuid)
returns table (chemist_id uuid, chemist_name text, granted_at timestamptz, revoked_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_member(p_distributor) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
    select g.chemist_id, b.trade_name, g.created_at, g.revoked_at
    from public.distributor_grants g
    join public.businesses b on b.id = g.chemist_id
    where g.distributor_id = p_distributor
    order by b.trade_name;
end;
$$;

-- ---------------------------------------------------------------------
-- What a chemist sees: the latest list of each distributor that shares with them.
-- Prices (rate_paise), exact quantities, batch numbers and any other commercial field
-- are NOT returned: only In stock / Low / Out / Not stated per medicine.
-- ---------------------------------------------------------------------
drop function if exists public.chemist_distributor_stock(uuid);
create or replace function public.chemist_distributor_stock(p_chemist uuid)
returns table (
  distributor_id uuid, distributor_name text, snapshot_id uuid, as_of date,
  shared_at timestamptz, source text,
  name text, strength text, pack text, availability text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_member(p_chemist) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
    with latest as (
      select distinct on (s.distributor_id) s.id, s.distributor_id, s.as_of, s.created_at, s.source
      from public.distributor_stock_snapshots s
      join public.distributor_grants g
        on g.distributor_id = s.distributor_id and g.chemist_id = p_chemist and g.revoked_at is null
      order by s.distributor_id, s.created_at desc
    )
    -- One line per medicine: batches are combined here, so batch numbers and quantities
    -- never reach a chemist. Best batch wins: In stock, then Low, then Out, then Not stated.
    select l.distributor_id, b.trade_name, l.id, l.as_of, l.created_at, l.source,
           i.name, i.strength, i.pack,
           case when bool_or(i.availability = 'in') then 'in'
                when bool_or(i.availability = 'low') then 'low'
                when bool_or(i.availability = 'out') then 'out'
                else 'unknown' end
    from latest l
    join public.businesses b on b.id = l.distributor_id
    join public.distributor_stock_items i on i.snapshot_id = l.id
    group by l.distributor_id, b.trade_name, l.id, l.as_of, l.created_at, l.source, i.name, i.strength, i.pack
    order by b.trade_name, i.name, i.strength;
end;
$$;

-- Only the functions above are for the app; nobody else may call them.
revoke all on function public.distributor_publish(uuid, date, text, text, jsonb) from public, anon;
revoke all on function public.distributor_grant(uuid, text) from public, anon;
revoke all on function public.distributor_grant_own(uuid, uuid) from public, anon;
revoke all on function public.distributor_revoke(uuid, uuid) from public, anon;
revoke all on function public.distributor_grants_list(uuid) from public, anon;
revoke all on function public.chemist_distributor_stock(uuid) from public, anon;
grant execute on function public.distributor_publish(uuid, date, text, text, jsonb) to authenticated;
grant execute on function public.distributor_grant(uuid, text) to authenticated;
grant execute on function public.distributor_grant_own(uuid, uuid) to authenticated;
grant execute on function public.distributor_revoke(uuid, uuid) to authenticated;
grant execute on function public.distributor_grants_list(uuid) to authenticated;
grant execute on function public.chemist_distributor_stock(uuid) to authenticated;
