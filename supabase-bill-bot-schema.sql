-- =====================================================================
-- supabase-bill-bot-schema.sql
-- WhatsApp / web bill bot: catalog-verified stock movements.
--
-- Run AFTER prescription-skill/01_supabase_schema.sql
-- (needs medicine_master, normalize_drug_text, match_medicine_sku).
-- Supabase Dashboard -> SQL Editor -> paste -> Run. Safe to re-run.
--
-- Creates:
--   * medicines.sku_id              links stock rows to the catalog
--   * medicine_alias                staff spellings learned from bills
--   * bill_scans / bill_scan_lines  every bill read, with per-line decisions
--   * stock_movements               ledger of every stock change (sale/purchase/undo)
--   * match_bill_item()             catalog gate + confirmed aliases
--   * apply_bill_line()             atomic stock update (FEFO for sales)
--   * undo_bill()                   reverse a bill exactly once
--   * confirm_alias()               learn "staff spelling -> SKU"
--   * create_sku_from_line()        add a new product from a purchase invoice
--   * sku_sales_30d                 units sold per SKU, last 30 days
-- All of it is server-only (service_role); anon/authenticated get nothing.
-- =====================================================================

set search_path = public, extensions;

-- Existing stock table (from supabase-schema.sql); created here only if missing.
create table if not exists public.medicines (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  batch text default '',
  quantity integer default 0,
  mrp numeric default 0,
  expiry date,
  updated_at timestamp default now(),
  unique (name, batch)
);

alter table public.medicines add column if not exists sku_id uuid
  references public.medicine_master(id) on delete set null;
create index if not exists medicines_sku_id_idx on public.medicines (sku_id);

-- ---------------------------------------------------------------------
-- Learned aliases (staff spellings). Used only after 2 confirmations.
-- ---------------------------------------------------------------------
create table if not exists public.medicine_alias (
  id                uuid primary key default gen_random_uuid(),
  alias_norm        text not null check (char_length(alias_norm) between 2 and 120),
  sku_id            uuid not null references public.medicine_master(id) on delete cascade,
  source            text not null default 'bill' check (source in ('bill','prescription','manual')),
  confirmations     integer not null default 1 check (confirmations >= 1),
  created_at        timestamptz not null default now(),
  last_confirmed_at timestamptz not null default now(),
  constraint medicine_alias_alias_sku_key unique (alias_norm, sku_id)
);
create index if not exists medicine_alias_sku_idx on public.medicine_alias (sku_id);

-- ---------------------------------------------------------------------
-- Bills and lines
-- ---------------------------------------------------------------------
create table if not exists public.bill_scans (
  id             uuid primary key default gen_random_uuid(),
  source         text not null check (source in ('whatsapp','web')),
  chat_key       text not null,
  image_hash     text not null,
  bill_type      text check (bill_type in ('sale','purchase')),
  status         text not null default 'pending'
                 check (status in ('awaiting_type','pending','applied','undone')),
  supplier_name  text,
  invoice_number text,
  bill_date      date,
  bill_total     numeric(12,2),
  line_count     integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  undone_at      timestamptz
);
create index if not exists bill_scans_chat_created_idx on public.bill_scans (chat_key, created_at desc);
create index if not exists bill_scans_image_hash_idx on public.bill_scans (image_hash);

create table if not exists public.bill_scan_lines (
  id               uuid primary key default gen_random_uuid(),
  bill_id          uuid not null references public.bill_scans(id) on delete cascade,
  line_no          integer not null check (line_no between 1 and 99),
  raw_name         text not null,
  strength         text,
  dosage_form      text not null default 'Other'
                   check (dosage_form in ('Tab','Cap','Syp','Inj','Oint','Drops','Other')),
  pack_size        integer check (pack_size > 0),
  quantity         numeric(10,2),
  quantity_unit    text not null default 'unknown' check (quantity_unit in ('units','packs','unknown')),
  free_quantity    numeric(10,2),
  units            integer check (units >= 0),
  mrp              numeric(10,2),
  batch            text,
  expiry           date,
  ai_confidence    real not null default 0,
  status           text not null check (status in (
                     'auto_matched','needs_review','manual_required','needs_quantity',
                     'resolved','created','skipped')),
  route_reason     text not null default '',
  candidates       jsonb not null default '[]'::jsonb,
  confirmed_sku_id uuid references public.medicine_master(id) on delete set null,
  applied          boolean not null default false,
  applied_at       timestamptz,
  constraint bill_scan_lines_bill_line_key unique (bill_id, line_no)
);
create index if not exists bill_scan_lines_sku_idx on public.bill_scan_lines (confirmed_sku_id);

create table if not exists public.stock_movements (
  id            uuid primary key default gen_random_uuid(),
  sku_id        uuid references public.medicine_master(id) on delete set null,
  medicine_id   uuid references public.medicines(id) on delete set null,
  batch         text not null default '',
  qty_change    integer not null,
  movement_type text not null check (movement_type in ('sale','purchase','undo')),
  bill_line_id  uuid references public.bill_scan_lines(id) on delete set null,
  created_at    timestamptz not null default now()
);
create index if not exists stock_movements_sku_created_idx on public.stock_movements (sku_id, created_at desc);
create index if not exists stock_movements_line_idx on public.stock_movements (bill_line_id);
create index if not exists stock_movements_medicine_idx on public.stock_movements (medicine_id);

-- ---------------------------------------------------------------------
-- match_bill_item: confirmed aliases (score 1.0, source 'alias') + the
-- same trigram gate as prescriptions. Best score per SKU, best first.
-- ---------------------------------------------------------------------
drop function if exists public.match_bill_item(text, text, integer);
create function public.match_bill_item(
  drug_name   text,
  strength    text    default null,
  match_limit integer default 3
)
returns table (
  sku_id           uuid,
  brand_name       text,
  salt_composition text,
  dosage_form      text,
  pack_size        integer,
  pack_label       text,
  mrp              numeric,
  similarity_score real,
  match_source     text
)
language sql
stable
security invoker
set search_path = public, extensions, pg_catalog
as $$
  with q as (
    select public.normalize_drug_text(drug_name)                           as t1,
           public.normalize_drug_text(concat_ws(' ', drug_name, strength)) as t2
  ),
  alias_hits as (
    select m.id as sku_id, m.brand_name, m.salt_composition, m.dosage_form, m.pack_size,
           m.pack_label, m.mrp, 1.0::real as similarity_score, 'alias'::text as match_source
    from public.medicine_alias a
    join public.medicine_master m on m.id = a.sku_id
    cross join q
    where a.confirmations >= 2
      and m.is_active
      and a.alias_norm in (q.t1, q.t2)
  ),
  trgm_hits as (
    select * from public.match_medicine_sku(drug_name, strength, 10)
  ),
  best as (
    select distinct on (u.sku_id) u.*
    from (select * from alias_hits union all select * from trgm_hits) u
    order by u.sku_id, u.similarity_score desc, (u.match_source = 'alias') desc
  )
  select * from best
  order by similarity_score desc, (match_source = 'alias') desc, brand_name
  limit least(greatest(coalesce(match_limit, 3), 1), 10);
$$;

-- ---------------------------------------------------------------------
-- apply_bill_line: one line -> stock, atomically, exactly once.
--   purchase: add units to (brand_name, batch) row
--   sale:     take units from matching batch first, then earliest expiry
--             (FEFO); any shortfall goes negative on the no-batch row
-- ---------------------------------------------------------------------
drop function if exists public.apply_bill_line(uuid);
create function public.apply_bill_line(p_line_id uuid)
returns table (moved_medicine_id uuid, moved_batch text, moved_qty integer)
language plpgsql
security invoker
set search_path = public, pg_catalog
as $$
declare
  l          public.bill_scan_lines%rowtype;
  b          public.bill_scans%rowtype;
  s          public.medicine_master%rowtype;
  r          record;
  remaining  integer;
  take       integer;
  mid        uuid;
begin
  select * into l from public.bill_scan_lines where id = p_line_id for update;
  if not found then
    raise exception 'bill line % not found', p_line_id;
  end if;
  if l.applied then
    return;
  end if;
  if l.confirmed_sku_id is null then
    raise exception 'bill line % has no confirmed SKU', p_line_id;
  end if;
  if l.units is null then
    raise exception 'bill line % has no quantity', p_line_id;
  end if;

  select * into b from public.bill_scans where id = l.bill_id for update;
  if b.status = 'undone' then
    raise exception 'bill % was undone', b.id;
  end if;
  if b.bill_type is null then
    raise exception 'bill % has no type (sale/purchase)', b.id;
  end if;

  select * into s from public.medicine_master where id = l.confirmed_sku_id;

  if l.units > 0 and b.bill_type = 'purchase' then
    insert into public.medicines as m (name, batch, quantity, mrp, expiry, sku_id, updated_at)
    values (s.brand_name, coalesce(l.batch, ''), l.units, coalesce(l.mrp, s.mrp), l.expiry, s.id, now())
    on conflict (name, batch) do update
      set quantity   = coalesce(m.quantity, 0) + excluded.quantity,
          mrp        = excluded.mrp,
          expiry     = coalesce(excluded.expiry, m.expiry),
          sku_id     = excluded.sku_id,
          updated_at = now()
    returning m.id into mid;

    insert into public.stock_movements (sku_id, medicine_id, batch, qty_change, movement_type, bill_line_id)
    values (s.id, mid, coalesce(l.batch, ''), l.units, 'purchase', l.id);

    moved_medicine_id := mid; moved_batch := coalesce(l.batch, ''); moved_qty := l.units;
    return next;

  elsif l.units > 0 then
    remaining := l.units;
    for r in
      select m.id, m.batch, m.quantity
      from public.medicines m
      where (m.sku_id = s.id or (m.sku_id is null and m.name = s.brand_name))
        and coalesce(m.quantity, 0) > 0
      order by (m.batch = coalesce(l.batch, chr(1))) desc, m.expiry nulls last, m.updated_at
      for update
    loop
      exit when remaining <= 0;
      take := least(r.quantity, remaining);

      update public.medicines
         set quantity = quantity - take, sku_id = s.id, updated_at = now()
       where id = r.id;

      insert into public.stock_movements (sku_id, medicine_id, batch, qty_change, movement_type, bill_line_id)
      values (s.id, r.id, coalesce(r.batch, ''), -take, 'sale', l.id);

      moved_medicine_id := r.id; moved_batch := coalesce(r.batch, ''); moved_qty := -take;
      return next;
      remaining := remaining - take;
    end loop;

    if remaining > 0 then
      insert into public.medicines as m (name, batch, quantity, mrp, sku_id, updated_at)
      values (s.brand_name, '', -remaining, s.mrp, s.id, now())
      on conflict (name, batch) do update
        set quantity   = coalesce(m.quantity, 0) + excluded.quantity,
            sku_id     = excluded.sku_id,
            updated_at = now()
      returning m.id into mid;

      insert into public.stock_movements (sku_id, medicine_id, batch, qty_change, movement_type, bill_line_id)
      values (s.id, mid, '', -remaining, 'sale', l.id);

      moved_medicine_id := mid; moved_batch := ''; moved_qty := -remaining;
      return next;
    end if;
  end if;

  update public.bill_scan_lines set applied = true, applied_at = now() where id = l.id;
end;
$$;

-- ---------------------------------------------------------------------
-- undo_bill: reverse every stock movement of a bill, exactly once.
-- ---------------------------------------------------------------------
drop function if exists public.undo_bill(uuid);
create function public.undo_bill(p_bill_id uuid)
returns integer
language plpgsql
security invoker
set search_path = public, pg_catalog
as $$
declare
  mv record;
  n  integer := 0;
begin
  perform 1 from public.bill_scans where id = p_bill_id and status <> 'undone' for update;
  if not found then
    raise exception 'bill % not found or already undone', p_bill_id;
  end if;

  for mv in
    select sm.*
    from public.stock_movements sm
    join public.bill_scan_lines l on l.id = sm.bill_line_id
    where l.bill_id = p_bill_id
      and sm.movement_type in ('sale', 'purchase')
  loop
    if mv.medicine_id is not null then
      update public.medicines
         set quantity = coalesce(quantity, 0) - mv.qty_change, updated_at = now()
       where id = mv.medicine_id;
    end if;
    insert into public.stock_movements (sku_id, medicine_id, batch, qty_change, movement_type, bill_line_id)
    values (mv.sku_id, mv.medicine_id, mv.batch, -mv.qty_change, 'undo', mv.bill_line_id);
    n := n + 1;
  end loop;

  update public.bill_scans set status = 'undone', undone_at = now(), updated_at = now()
   where id = p_bill_id;
  return n;
end;
$$;

-- ---------------------------------------------------------------------
-- confirm_alias: staff confirmed "what was written" -> SKU.
-- Ignored when the text already IS the catalog brand.
-- ---------------------------------------------------------------------
drop function if exists public.confirm_alias(text, uuid, text);
create function public.confirm_alias(p_raw_text text, p_sku_id uuid, p_source text default 'bill')
returns integer
language plpgsql
security invoker
set search_path = public, pg_catalog
as $$
declare
  norm   text := public.normalize_drug_text(p_raw_text);
  result integer;
begin
  if char_length(norm) < 2 or char_length(norm) > 120 then
    return 0;
  end if;
  if exists (select 1 from public.medicine_master where id = p_sku_id and brand_norm = norm) then
    return 0;
  end if;

  insert into public.medicine_alias as a (alias_norm, sku_id, source)
  values (norm, p_sku_id, coalesce(p_source, 'bill'))
  on conflict (alias_norm, sku_id) do update
    set confirmations = a.confirmations + 1, last_confirmed_at = now()
  returning a.confirmations into result;
  return result;
end;
$$;

-- ---------------------------------------------------------------------
-- create_sku_from_line: purchase-invoice line -> new catalog product.
-- Salt is left as '-' for the owner to fill in later.
-- ---------------------------------------------------------------------
drop function if exists public.create_sku_from_line(uuid);
create function public.create_sku_from_line(p_line_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_catalog
as $$
declare
  l     public.bill_scan_lines%rowtype;
  brand text;
  psize integer;
  label text;
  new_id uuid;
begin
  select * into l from public.bill_scan_lines where id = p_line_id;
  if not found then
    raise exception 'bill line % not found', p_line_id;
  end if;

  brand := left(pg_catalog.btrim(concat_ws(' ', l.raw_name,
             case when l.strength is not null
                       and position(pg_catalog.lower(l.strength) in pg_catalog.lower(l.raw_name)) = 0
                  then l.strength end)), 120);
  psize := coalesce(l.pack_size, 1);
  label := case
             when l.dosage_form in ('Tab','Cap') then format('Strip of %s %s', psize,
                    case when l.dosage_form = 'Cap' then 'capsules' else 'tablets' end)
             when l.dosage_form in ('Syp','Drops') then format('Bottle of %s ml', psize)
             when l.dosage_form = 'Oint' then format('Tube of %s g', psize)
             else format('Pack of %s', psize)
           end;

  insert into public.medicine_master as mm (brand_name, salt_composition, dosage_form, pack_size, pack_label, mrp)
  values (brand, '-', l.dosage_form, psize, label, coalesce(l.mrp, 0))
  on conflict (brand_name, pack_size) do update
    set mrp = case when excluded.mrp > 0 then excluded.mrp else mm.mrp end,
        is_active = true
  returning mm.id into new_id;
  return new_id;
end;
$$;

-- ---------------------------------------------------------------------
-- Units sold per SKU in the last 30 days (undone bills excluded).
-- ---------------------------------------------------------------------
create or replace view public.sku_sales_30d
with (security_invoker = true) as
select sm.sku_id,
       m.brand_name,
       (-sum(sm.qty_change))::integer as units_sold
from public.stock_movements sm
join public.bill_scan_lines l on l.id = sm.bill_line_id
join public.bill_scans b      on b.id = l.bill_id
join public.medicine_master m on m.id = sm.sku_id
where sm.movement_type = 'sale'
  and b.status <> 'undone'
  and sm.created_at > now() - interval '30 days'
group by sm.sku_id, m.brand_name;

-- ---------------------------------------------------------------------
-- Security: server only
-- ---------------------------------------------------------------------
alter table public.medicine_alias  enable row level security;
alter table public.bill_scans      enable row level security;
alter table public.bill_scan_lines enable row level security;
alter table public.stock_movements enable row level security;

revoke all on public.medicine_alias, public.bill_scans, public.bill_scan_lines,
              public.stock_movements, public.sku_sales_30d from anon, authenticated;
grant select, insert, update, delete on public.medicine_alias, public.bill_scans,
              public.bill_scan_lines, public.stock_movements to service_role;
grant select on public.sku_sales_30d to service_role;
grant select, insert, update on public.medicines to service_role;
grant select, insert, update on public.medicine_master to service_role;

revoke execute on function public.match_bill_item(text, text, integer)  from public, anon, authenticated;
revoke execute on function public.apply_bill_line(uuid)                 from public, anon, authenticated;
revoke execute on function public.undo_bill(uuid)                       from public, anon, authenticated;
revoke execute on function public.confirm_alias(text, uuid, text)       from public, anon, authenticated;
revoke execute on function public.create_sku_from_line(uuid)            from public, anon, authenticated;
grant  execute on function public.match_bill_item(text, text, integer)  to service_role;
grant  execute on function public.apply_bill_line(uuid)                 to service_role;
grant  execute on function public.undo_bill(uuid)                       to service_role;
grant  execute on function public.confirm_alias(text, uuid, text)       to service_role;
grant  execute on function public.create_sku_from_line(uuid)            to service_role;
grant  execute on function public.search_medicine_sku(text, integer)    to service_role;

-- Smoke test: expected "Dolo 650 | 1 | brand"
select brand_name, similarity_score, match_source from public.match_bill_item('Dolo', '650', 3);
