-- =====================================================================
-- Bharose: shortage book, distributors, account book (cash book, dues,
-- expenses) and patient details. Applied after supabase-bharose-reports.sql.
-- Safe to run more than once.
--
--  * distributors: the shop's suppliers.
--  * shortage_items: medicines to order (low stock, customer asked, manual),
--    status open -> ordered -> received.
--  * money_entries: money that is not a sales bill: customer payments,
--    distributor bills (amount owed) and payments, expenses, opening cash,
--    counted cash at day close.
--  * customers get patient fields (age, conditions, regular medicines, refill date).
--  * customer_dues() / distributor_dues(): what is owed, with the caller's rights.
-- Members of the shop can read; members of an operating shop can write.
-- =====================================================================

create table if not exists public.distributors (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  phone text check (phone is null or phone ~ '^[6-9][0-9]{9}$'),
  gstin text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z0-9]{13}$'),
  created_at timestamptz not null default now()
);
create index if not exists distributors_business_idx on public.distributors (business_id);

create table if not exists public.shortage_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  sku_id uuid references public.medicine_master (id),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  qty integer not null default 1 check (qty between 1 and 100000),
  source text not null default 'manual' check (source in ('low', 'customer', 'manual')),
  customer_name text check (customer_name is null or char_length(customer_name) <= 120),
  customer_phone text check (customer_phone is null or customer_phone ~ '^[6-9][0-9]{9}$'),
  distributor_id uuid references public.distributors (id) on delete set null,
  status text not null default 'open' check (status in ('open', 'ordered', 'received')),
  created_by uuid default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists shortage_items_business_idx on public.shortage_items (business_id, status);
create index if not exists shortage_items_sku_idx on public.shortage_items (sku_id);
create index if not exists shortage_items_distributor_idx on public.shortage_items (distributor_id);
create index if not exists shortage_items_created_by_idx on public.shortage_items (created_by);

create table if not exists public.money_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  entry_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
  kind text not null check (kind in ('customer_payment', 'distributor_bill', 'distributor_payment', 'expense', 'cash_opening', 'cash_count')),
  amount_paise integer not null check (amount_paise between 0 and 1000000000),
  mode text check (mode is null or mode in ('cash', 'upi', 'card', 'bank')),
  customer_id uuid references public.customers (id) on delete set null,
  distributor_id uuid references public.distributors (id) on delete set null,
  category text check (category is null or category in ('rent', 'power', 'salary', 'transport', 'other')),
  note text check (note is null or char_length(note) <= 120),
  created_by uuid default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  -- the right party for each kind
  check (kind <> 'customer_payment' or customer_id is not null),
  check (kind not in ('distributor_bill', 'distributor_payment') or distributor_id is not null),
  check (kind <> 'expense' or category is not null),
  check (kind in ('distributor_bill', 'cash_opening', 'cash_count') or mode is not null)
);
create index if not exists money_entries_business_idx on public.money_entries (business_id, entry_date);
create index if not exists money_entries_customer_idx on public.money_entries (customer_id);
create index if not exists money_entries_distributor_idx on public.money_entries (distributor_id);
create index if not exists money_entries_created_by_idx on public.money_entries (created_by);

-- A party must belong to the same shop.
create or replace function public.money_entry_party_check()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.distributor_id is not null
     and not exists (select 1 from public.distributors d where d.id = new.distributor_id and d.business_id = new.business_id) then
    raise exception 'Distributor is not in this business' using errcode = '22023';
  end if;
  if new.customer_id is not null
     and not exists (select 1 from public.customers c where c.id = new.customer_id and c.business_id = new.business_id) then
    raise exception 'Customer is not in this business' using errcode = '22023';
  end if;
  return new;
end;
$$;
create or replace function public.shortage_item_check()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.distributor_id is not null
     and not exists (select 1 from public.distributors d where d.id = new.distributor_id and d.business_id = new.business_id) then
    raise exception 'Distributor is not in this business' using errcode = '22023';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop function if exists public.books_party_check() cascade;
revoke execute on function public.money_entry_party_check() from public, anon, authenticated;
revoke execute on function public.shortage_item_check() from public, anon, authenticated;
drop trigger if exists money_entries_party on public.money_entries;
create trigger money_entries_party before insert or update on public.money_entries for each row execute function public.money_entry_party_check();
drop trigger if exists shortage_items_party on public.shortage_items;
create trigger shortage_items_party before insert or update on public.shortage_items for each row execute function public.shortage_item_check();

-- Patient details on customers.
alter table public.customers add column if not exists age smallint check (age is null or age between 0 and 120);
alter table public.customers add column if not exists conditions text check (conditions is null or char_length(conditions) <= 200);
alter table public.customers add column if not exists regular_medicines text check (regular_medicines is null or char_length(regular_medicines) <= 300);
alter table public.customers add column if not exists refill_on date;
grant select (age, conditions, regular_medicines, refill_on) on public.customers to authenticated;
grant insert (age, conditions, regular_medicines, refill_on) on public.customers to authenticated;
grant update (age, conditions, regular_medicines, refill_on) on public.customers to authenticated;

-- Row Level Security
alter table public.distributors enable row level security;
alter table public.shortage_items enable row level security;
alter table public.money_entries enable row level security;

do $$
declare tbl text;
begin
  foreach tbl in array array['distributors', 'shortage_items', 'money_entries'] loop
    execute format('drop policy if exists %I on public.%I', tbl || '_read', tbl);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_member(business_id))', tbl || '_read', tbl);
    execute format('drop policy if exists %I on public.%I', tbl || '_insert', tbl);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.can_operate(business_id))', tbl || '_insert', tbl);
    execute format('drop policy if exists %I on public.%I', tbl || '_update', tbl);
    execute format('create policy %I on public.%I for update to authenticated using (public.can_operate(business_id)) with check (public.can_operate(business_id))', tbl || '_update', tbl);
    execute format('drop policy if exists %I on public.%I', tbl || '_delete', tbl);
    execute format('create policy %I on public.%I for delete to authenticated using (public.can_operate(business_id))', tbl || '_delete', tbl);
  end loop;
end $$;

revoke all on public.distributors, public.shortage_items, public.money_entries from anon, authenticated;
grant select, delete on public.distributors, public.shortage_items, public.money_entries to authenticated;
grant insert (business_id, name, phone, gstin) on public.distributors to authenticated;
grant update (name, phone, gstin) on public.distributors to authenticated;
grant insert (business_id, sku_id, name, qty, source, customer_name, customer_phone, distributor_id, status) on public.shortage_items to authenticated;
grant update (qty, distributor_id, status) on public.shortage_items to authenticated;
-- Patient told "your medicine arrived" (WhatsApp from the shop's phone).
alter table public.shortage_items add column if not exists notified_at timestamptz;
grant update (notified_at) on public.shortage_items to authenticated;
create index if not exists shortage_items_waiting_idx on public.shortage_items (business_id) where status = 'received' and customer_phone is not null and notified_at is null;
grant insert (business_id, entry_date, kind, amount_paise, mode, customer_id, distributor_id, category, note) on public.money_entries to authenticated;
grant all on public.distributors, public.shortage_items, public.money_entries to service_role;

-- What each customer owes: credit on final bills minus payments received.
create or replace function public.customer_dues(p_business uuid)
returns table (customer_id uuid, name text, phone text, credit_paise bigint, paid_paise bigint, due_paise bigint)
language sql stable security invoker set search_path = ''
as $$
  with credit as (
    select sb.customer_id, sum(sb.credit_paise)::bigint as amt
      from public.sales_bills sb
     where sb.business_id = p_business and sb.status = 'final' and sb.credit_paise > 0 and sb.customer_id is not null
     group by sb.customer_id
  ), paid as (
    select me.customer_id, sum(me.amount_paise)::bigint as amt
      from public.money_entries me
     where me.business_id = p_business and me.kind = 'customer_payment'
     group by me.customer_id
  )
  select c.id, c.name, c.phone, coalesce(cr.amt, 0), coalesce(p.amt, 0), coalesce(cr.amt, 0) - coalesce(p.amt, 0)
    from public.customers c
    left join credit cr on cr.customer_id = c.id
    left join paid p on p.customer_id = c.id
   where c.business_id = p_business and (cr.amt is not null or p.amt is not null)
$$;

-- What the shop owes each distributor: bills entered minus payments made.
create or replace function public.distributor_dues(p_business uuid)
returns table (distributor_id uuid, name text, phone text, billed_paise bigint, paid_paise bigint, due_paise bigint)
language sql stable security invoker set search_path = ''
as $$
  select d.id, d.name, d.phone,
         coalesce(sum(me.amount_paise) filter (where me.kind = 'distributor_bill'), 0)::bigint,
         coalesce(sum(me.amount_paise) filter (where me.kind = 'distributor_payment'), 0)::bigint,
         (coalesce(sum(me.amount_paise) filter (where me.kind = 'distributor_bill'), 0)
          - coalesce(sum(me.amount_paise) filter (where me.kind = 'distributor_payment'), 0))::bigint
    from public.distributors d
    left join public.money_entries me on me.distributor_id = d.id and me.business_id = d.business_id
   where d.business_id = p_business
   group by d.id, d.name, d.phone
$$;

revoke execute on function public.customer_dues(uuid) from public, anon;
revoke execute on function public.distributor_dues(uuid) from public, anon;
grant execute on function public.customer_dues(uuid) to authenticated;
grant execute on function public.distributor_dues(uuid) to authenticated;

-- 15 Dec 2026: part deliveries. received_qty counts packs that came for a
-- shortage line; the line becomes 'received' only when received_qty reaches qty.
alter table public.shortage_items add column if not exists received_qty integer not null default 0;
do $$ begin
  alter table public.shortage_items add constraint shortage_items_received_qty_chk check (received_qty >= 0 and received_qty <= qty);
exception when duplicate_object then null; end $$;
grant update (received_qty) on public.shortage_items to authenticated;
