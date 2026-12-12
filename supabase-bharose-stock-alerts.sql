-- =====================================================================
-- Bharose: stock-only mode + alerts
-- Applied after supabase-bharose-trial.sql. Safe to run more than once.
--
-- Some chemists do not want billing in the app. They choose "stock only":
--   purchase entry, stock list, stock count corrections and alerts.
--  * businesses.app_mode: 'full' (billing + stock) or 'stock' (stock + alerts only).
--  * business_watch: the shop's own special products (cold chain, costly,
--    fast-moving, Schedule H1 ...) with an optional minimum stock.
--  * adjust_stock(): set a batch's counted stock (sold outside the app, damaged,
--    returned, counted). Recorded in stock_ledger, so non-moving alerts work
--    without billing.
--  * business_alerts(): expired, near expiry, special product low / expiring,
--    non-moving (no stock going out for N days). Runs with the caller's
--    rights, so Row Level Security limits it to the caller's own shops.
-- =====================================================================

alter table public.businesses add column if not exists app_mode text not null default 'full';
alter table public.businesses drop constraint if exists businesses_app_mode_check;
alter table public.businesses add constraint businesses_app_mode_check check (app_mode in ('full', 'stock'));
grant update (app_mode) on public.businesses to authenticated;

-- Special products the shop wants to watch.
create table if not exists public.business_watch (
  business_id uuid not null references public.businesses (id) on delete cascade,
  sku_id uuid not null references public.medicine_master (id),
  min_units integer check (min_units is null or min_units >= 0),
  note text check (note is null or char_length(note) <= 120),
  created_by uuid default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  primary key (business_id, sku_id)
);
create index if not exists business_watch_sku_idx on public.business_watch (sku_id);
create index if not exists business_watch_created_by_idx on public.business_watch (created_by);
alter table public.business_watch enable row level security;

drop policy if exists watch_read on public.business_watch;
create policy watch_read on public.business_watch for select to authenticated using (public.is_member(business_id));
drop policy if exists watch_insert on public.business_watch;
create policy watch_insert on public.business_watch for insert to authenticated with check (public.can_operate(business_id));
drop policy if exists watch_update on public.business_watch;
create policy watch_update on public.business_watch for update to authenticated
  using (public.can_operate(business_id)) with check (public.can_operate(business_id));
drop policy if exists watch_delete on public.business_watch;
create policy watch_delete on public.business_watch for delete to authenticated using (public.can_operate(business_id));

revoke all on public.business_watch from anon, authenticated;
grant select, delete on public.business_watch to authenticated;
grant insert (business_id, sku_id, min_units, note) on public.business_watch to authenticated;
grant update (min_units, note) on public.business_watch to authenticated;
grant all on public.business_watch to service_role;

-- Set a batch's stock to what was counted on the shelf.
create or replace function public.adjust_stock(p_business uuid, p_batch uuid, p_counted_units int, p_reason text default 'adjustment')
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  cur int;
  diff int;
  why text := coalesce(nullif(p_reason, ''), 'adjustment');
begin
  if not public.can_operate(p_business) then
    raise exception 'Not allowed: business not approved or you are not a member' using errcode = '42501';
  end if;
  if p_counted_units is null or p_counted_units < 0 then
    raise exception 'Counted stock must be 0 or more' using errcode = '22023';
  end if;
  if why not in ('adjustment', 'expiry', 'purchase_return', 'sale') then
    raise exception 'Unknown reason' using errcode = '22023';
  end if;
  select stock_units into cur from public.stock_batches where id = p_batch and business_id = p_business for update;
  if not found then
    raise exception 'Batch not found' using errcode = 'P0002';
  end if;
  diff := p_counted_units - cur;
  if diff = 0 then
    return cur;
  end if;
  update public.stock_batches set stock_units = p_counted_units, updated_at = now() where id = p_batch;
  insert into public.stock_ledger (business_id, batch_id, change_units, reason, created_by)
  values (p_business, p_batch, diff, why, auth.uid());
  return p_counted_units;
end;
$$;

-- Alerts for one shop. kind: expired | near_expiry | special_low | special_expiry | non_moving
create or replace function public.business_alerts(p_business uuid, p_expiry_days int default 90, p_nonmoving_days int default 90)
returns table (kind text, sku_id uuid, brand_name text, pack_size int, batch_id uuid, batch_no text, expiry date,
               stock_units int, min_units int, note text, last_out timestamptz, received_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  with b as (
    select sb.id, sb.sku_id, sb.batch_no, sb.expiry, sb.stock_units, sb.updated_at as created_at, m.brand_name, m.pack_size
      from public.stock_batches sb
      join public.medicine_master m on m.id = sb.sku_id
     where sb.business_id = p_business and sb.stock_units > 0
  ), moves as (
    select l.batch_id, max(l.created_at) filter (where l.change_units < 0) as last_out,
           min(l.created_at) filter (where l.change_units > 0) as first_in
      from public.stock_ledger l
     where l.business_id = p_business
     group by l.batch_id
  ), w as (
    select bw.sku_id, bw.min_units, bw.note from public.business_watch bw where bw.business_id = p_business
  ), sku_stock as (
    select b.sku_id, sum(b.stock_units)::int as units from b group by b.sku_id
  )
  -- expired / near expiry, every batch
  select case when b.expiry < (now() at time zone 'Asia/Kolkata')::date then 'expired' else 'near_expiry' end,
         b.sku_id, b.brand_name, b.pack_size, b.id, b.batch_no, b.expiry, b.stock_units, null::int, null::text, mv.last_out,
         coalesce(mv.first_in, b.created_at)
    from b left join moves mv on mv.batch_id = b.id
   where b.expiry is not null and b.expiry <= (now() at time zone 'Asia/Kolkata')::date + p_expiry_days
  union all
  -- special products below their minimum (including those with no stock at all)
  select 'special_low', w.sku_id, m.brand_name, m.pack_size, null, null, null, coalesce(s.units, 0), w.min_units, w.note, null, null
    from w join public.medicine_master m on m.id = w.sku_id
    left join sku_stock s on s.sku_id = w.sku_id
   where w.min_units is not null and coalesce(s.units, 0) < w.min_units
  union all
  -- special products expiring within the window (shown with their note)
  select 'special_expiry', b.sku_id, b.brand_name, b.pack_size, b.id, b.batch_no, b.expiry, b.stock_units, w.min_units, w.note, null, null
    from b join w on w.sku_id = b.sku_id
   where b.expiry is not null and b.expiry <= (now() at time zone 'Asia/Kolkata')::date + p_expiry_days
  union all
  -- non-moving: nothing went out for N days since the last sale / count / receipt
  select 'non_moving', b.sku_id, b.brand_name, b.pack_size, b.id, b.batch_no, b.expiry, b.stock_units, null, null, mv.last_out,
         coalesce(mv.first_in, b.created_at)
    from b left join moves mv on mv.batch_id = b.id
   where coalesce(mv.last_out, mv.first_in, b.created_at) < now() - make_interval(days => p_nonmoving_days)
$$;

drop function if exists public.register_business(text, text, text, text, text, text, text, boolean, text);
create or replace function public.register_business(
  p_business_type text, p_trade_name text, p_gstin text, p_drug_licence_1 text, p_drug_licence_2 text,
  p_phone text, p_address text, p_gst_billing boolean default false, p_ids_note text default null,
  p_app_mode text default 'full')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  t text := lower(coalesce(p_business_type, 'pharmacy'));
  ph text := regexp_replace(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), '^(91|0)(?=[0-9]{10}$)', '');
  mode text := coalesce(nullif(p_app_mode, ''), 'full');
  ids record;
  new_id uuid;
begin
  if uid is null then
    raise exception 'Sign in first' using errcode = '28000';
  end if;
  if t not in ('pharmacy', 'distributor', 'bakery', 'restaurant', 'hotel', 'retail') then
    raise exception 'Unknown business type' using errcode = '22023';
  end if;
  if mode not in ('full', 'stock') then
    raise exception 'Unknown app mode' using errcode = '22023';
  end if;
  if (select count(*) from public.business_members where user_id = uid and role = 'owner') >= 3 then
    raise exception 'One login can own at most 3 businesses; contact the help desk' using errcode = 'P0001';
  end if;
  select * into ids from public.normalize_business_ids(p_gstin, p_drug_licence_1, p_drug_licence_2);
  if coalesce(p_gst_billing, false) and ids.gstin is null then
    raise exception 'GST billing needs a GSTIN' using errcode = '22023';
  end if;
  insert into public.businesses (business_type, trade_name, gstin, drug_licence_1, drug_licence_2, phone, address,
                                 gst_billing, ids_note, app_mode, status, trial_ends_at, created_by)
  values (t, btrim(p_trade_name), ids.gstin, ids.dl1, ids.dl2, ph, btrim(p_address), coalesce(p_gst_billing, false),
          nullif(btrim(p_ids_note), ''), mode, 'trial', now() + interval '100 days', uid)
  returning id into new_id;
  insert into public.business_members (business_id, user_id, role, device_code)
  values (new_id, uid, 'owner', '1');
  return new_id;
end;
$$;

revoke execute on function public.adjust_stock(uuid, uuid, int, text) from public, anon;
revoke execute on function public.business_alerts(uuid, int, int) from public, anon;
revoke execute on function public.register_business(text, text, text, text, text, text, text, boolean, text, text) from public, anon;
grant execute on function public.adjust_stock(uuid, uuid, int, text) to authenticated;
grant execute on function public.business_alerts(uuid, int, int) to authenticated;
grant execute on function public.register_business(text, text, text, text, text, text, text, boolean, text, text) to authenticated;
