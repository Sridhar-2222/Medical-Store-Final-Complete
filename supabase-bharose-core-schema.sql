-- =============================================================================
-- Bharose central core: one database for pharmacy, bakery, restaurant, hotel, retail and
-- distributor businesses (Chemist Circle is the first user). Each business sees only its own data.
-- Run AFTER prescription-skill/01_supabase_schema.sql (shared medicine_master catalog).
-- Idempotent: safe to run again. Table names do not clash with the existing rx-fingertip-care tables.
-- Applied to rx-fingertip-care (Mumbai, ap-south-1) on 2026-12-12 as migrations
-- "medicine_catalog" (01 schema) and "bharose_business_core" (this file).
--
-- Rules:
--  * A user signs up (Supabase Auth), then registers a business. Pharmacies and distributors
--    must give a valid GSTIN and drug licence number; other types may register without them.
--    The business stays "pending" until the help desk approves it.
--  * Every business row carries business_id. Row Level Security lets a user see only the
--    businesses they belong to. Approved status is required to write.
--  * Bills are saved through save_sales_bill(): exactly once per client_bill_id (offline
--    retries and printer re-taps never double-count), stock deducted in the same transaction.
--  * Schedule H1 / X register rows hold patient data: only the pharmacy owner can read them.
--  * Money is integer paise, matching lib/billing-engine.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- GSTIN validation (same algorithm as lib/registration.js)
-- ---------------------------------------------------------------------------
create or replace function public.gstin_is_valid(p_gstin text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  chars constant text := '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  g text := upper(coalesce(p_gstin, ''));
  s int := 0;
  v int;
  p int;
  i int;
begin
  if g !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$' then
    return false;
  end if;
  if not (substr(g, 1, 2)::int between 1 and 38 or substr(g, 1, 2) in ('97', '99')) then
    return false;
  end if;
  for i in 1..14 loop
    v := strpos(chars, substr(g, i, 1)) - 1;
    p := v * (case when i % 2 = 1 then 1 else 2 end);
    s := s + (p / 36) + (p % 36);
  end loop;
  return substr(chars, ((36 - (s % 36)) % 36) + 1, 1) = substr(g, 15, 1);
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.helpdesk_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  business_type text not null default 'pharmacy'
    check (business_type in ('pharmacy', 'distributor', 'bakery', 'restaurant', 'hotel', 'retail')),
  trade_name text not null check (char_length(trade_name) between 3 and 120),
  gstin text check (gstin is null or public.gstin_is_valid(gstin)),
  state_code text generated always as (substr(gstin, 1, 2)) stored,
  drug_licence_1 text check (drug_licence_1 is null or char_length(drug_licence_1) between 5 and 60),
  drug_licence_2 text check (drug_licence_2 is null or char_length(drug_licence_2) between 5 and 60),
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  address text not null check (char_length(address) between 10 and 300),
  -- Composition (bill of supply) unless the chemist asked for GST billing.
  gst_billing boolean not null default false,
  invoice_prefix text not null default '' check (invoice_prefix ~ '^[A-Z0-9]{0,4}$'),
  max_discount_percent numeric(5,2) not null default 20 check (max_discount_percent between 0 and 100),
  discount_rules jsonb,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'suspended')),
  status_reason text,
  reviewed_by uuid references auth.users (id),
  reviewed_at timestamptz,
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  -- Drug sellers must carry GSTIN and drug licence.
  constraint businesses_drug_seller_ids check (
    business_type not in ('pharmacy', 'distributor') or (gstin is not null and drug_licence_1 is not null))
);
-- One drug licence = one premises. The same GSTIN may have several branches.
create unique index if not exists businesses_dl1_uidx on public.businesses (upper(drug_licence_1)) where status <> 'rejected' and drug_licence_1 is not null;
create index if not exists businesses_gstin_idx on public.businesses (gstin);
create index if not exists businesses_status_idx on public.businesses (status);
create index if not exists businesses_created_by_idx on public.businesses (created_by);
create index if not exists businesses_reviewed_by_idx on public.businesses (reviewed_by);

create table if not exists public.business_members (
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'staff')),
  device_code text check (device_code ~ '^[A-Z0-9]{1,2}$'),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (business_id, user_id)
);
create unique index if not exists business_members_device_uidx on public.business_members (business_id, device_code) where device_code is not null;
create index if not exists business_members_user_idx on public.business_members (user_id);

create table if not exists public.stock_batches (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  sku_id uuid not null references public.medicine_master (id),
  batch_no text not null default '',
  expiry date,
  mrp_paise integer not null check (mrp_paise > 0),
  cost_paise integer check (cost_paise >= 0),
  gst_rate numeric(4,2) not null default 5 check (gst_rate between 0 and 40),
  stock_units integer not null default 0,
  updated_at timestamptz not null default now(),
  unique (business_id, sku_id, batch_no)
);
create index if not exists stock_batches_sku_idx on public.stock_batches (business_id, sku_id, expiry);
create index if not exists stock_batches_sku_fk_idx on public.stock_batches (sku_id);

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  phone text check (phone is null or phone ~ '^[6-9][0-9]{9}$'),
  tier text not null default 'walk_in' check (tier in ('walk_in', 'regular', 'chronic', 'senior', 'special')),
  created_at timestamptz not null default now()
);
create unique index if not exists customers_phone_uidx on public.customers (business_id, phone) where phone is not null;
create index if not exists customers_business_idx on public.customers (business_id);

create table if not exists public.sales_bills (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  client_bill_id uuid not null,
  invoice_number text not null check (char_length(invoice_number) <= 16),
  billed_at timestamptz not null,
  business_date date generated always as ((billed_at at time zone 'Asia/Kolkata')::date) stored,
  source text not null check (source in ('counter', 'voice', 'handwritten_estimate')),
  verified boolean not null,
  document_type text not null check (document_type in ('tax_invoice', 'bill_of_supply')),
  customer_id uuid references public.customers (id),
  payable_paise integer not null check (payable_paise >= 0),
  taxable_paise integer not null,
  cgst_paise integer not null default 0,
  sgst_paise integer not null default 0,
  igst_paise integer not null default 0,
  discount_paise integer not null default 0,
  round_off_paise integer not null default 0,
  profit_paise integer,
  cash_paise integer not null default 0,
  upi_paise integer not null default 0,
  card_paise integer not null default 0,
  credit_paise integer not null default 0,
  fingerprint text not null,
  bill jsonb not null,
  status text not null default 'final' check (status in ('final', 'cancelled')),
  created_by uuid not null references auth.users (id),
  synced_at timestamptz not null default now(),
  unique (business_id, client_bill_id),
  unique (business_id, invoice_number)
);
create index if not exists sales_bills_day_idx on public.sales_bills (business_id, business_date);
create index if not exists sales_bills_fp_idx on public.sales_bills (business_id, fingerprint);
create index if not exists sales_bills_customer_idx on public.sales_bills (customer_id);
create index if not exists sales_bills_created_by_idx on public.sales_bills (created_by);

create table if not exists public.stock_ledger (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses (id) on delete cascade,
  batch_id uuid not null references public.stock_batches (id),
  change_units integer not null check (change_units <> 0),
  reason text not null check (reason in ('sale', 'sale_return', 'purchase', 'purchase_return', 'adjustment', 'expiry')),
  sales_bill_id uuid references public.sales_bills (id),
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);
create index if not exists stock_ledger_batch_idx on public.stock_ledger (business_id, batch_id, created_at);
create index if not exists stock_ledger_batch_fk_idx on public.stock_ledger (batch_id);
create index if not exists stock_ledger_bill_idx on public.stock_ledger (sales_bill_id);
create index if not exists stock_ledger_created_by_idx on public.stock_ledger (created_by);

-- Schedule H1 / X register: patient data, owner-only, never sent to AI.
create table if not exists public.schedule_register (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses (id) on delete cascade,
  sales_bill_id uuid not null references public.sales_bills (id),
  invoice_number text not null,
  schedule text not null check (schedule in ('H1', 'X')),
  drug_name text not null,
  batch_no text not null default '',
  quantity integer not null check (quantity > 0),
  patient_name text not null check (char_length(patient_name) >= 2),
  patient_address text,
  prescriber_name text not null check (char_length(prescriber_name) >= 2),
  prescriber_address text not null check (char_length(prescriber_address) >= 2),
  created_at timestamptz not null default now()
);
create index if not exists schedule_register_idx on public.schedule_register (business_id, created_at);
create index if not exists schedule_register_bill_idx on public.schedule_register (sales_bill_id);

-- Handmade bills entered as estimates; closed into one consolidated entry per day.
create table if not exists public.daily_estimates (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  business_date date not null,
  amount_paise integer not null check (amount_paise > 0),
  payment_mode text check (payment_mode in ('cash', 'upi', 'card', 'credit')),
  items jsonb not null default '[]'::jsonb,
  photo_path text,
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);
create index if not exists daily_estimates_day_idx on public.daily_estimates (business_id, business_date);
create index if not exists daily_estimates_created_by_idx on public.daily_estimates (created_by);

-- ---------------------------------------------------------------------------
-- Membership helpers (SECURITY DEFINER so RLS policies do not recurse)
-- ---------------------------------------------------------------------------
create or replace function public.is_helpdesk()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.helpdesk_admins where user_id = (select auth.uid())) $$;

create or replace function public.is_member(p_business uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.business_members m
    where m.business_id = p_business and m.user_id = (select auth.uid()) and m.active
  )
$$;

create or replace function public.is_owner(p_business uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.business_members m
    where m.business_id = p_business and m.user_id = (select auth.uid()) and m.active and m.role = 'owner'
  )
$$;

-- Member of an APPROVED business: required for every business write.
create or replace function public.can_operate(p_business uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.business_members m
    join public.businesses p on p.id = m.business_id
    where m.business_id = p_business and m.user_id = (select auth.uid()) and m.active and p.status = 'approved'
  )
$$;

-- ---------------------------------------------------------------------------
-- Registration and help-desk review
-- ---------------------------------------------------------------------------
create or replace function public.register_business(
  p_business_type text,
  p_trade_name text,
  p_gstin text,
  p_drug_licence_1 text,
  p_drug_licence_2 text,
  p_phone text,
  p_address text,
  p_gst_billing boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  t text := lower(coalesce(p_business_type, 'pharmacy'));
  drug_seller boolean := lower(coalesce(p_business_type, 'pharmacy')) in ('pharmacy', 'distributor');
  g text := nullif(upper(regexp_replace(coalesce(p_gstin, ''), '[\s-]', '', 'g')), '');
  dl1 text := nullif(upper(btrim(regexp_replace(coalesce(p_drug_licence_1, ''), '\s+', ' ', 'g'))), '');
  dl2 text := nullif(upper(btrim(regexp_replace(coalesce(p_drug_licence_2, ''), '\s+', ' ', 'g'))), '');
  ph text := regexp_replace(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), '^(91|0)(?=[0-9]{10}$)', '');
  new_id uuid;
begin
  if uid is null then
    raise exception 'Sign in first' using errcode = '28000';
  end if;
  if t not in ('pharmacy', 'distributor', 'bakery', 'restaurant', 'hotel', 'retail') then
    raise exception 'Unknown business type' using errcode = '22023';
  end if;
  if (select count(*) from public.business_members where user_id = uid and role = 'owner') >= 3 then
    raise exception 'One login can own at most 3 businesses; contact the help desk' using errcode = 'P0001';
  end if;
  if drug_seller and g is null then
    raise exception 'GSTIN is required for pharmacies and distributors' using errcode = '22023';
  end if;
  if g is not null and not public.gstin_is_valid(g) then
    raise exception 'GSTIN is not valid' using errcode = '22023';
  end if;
  if drug_seller and dl1 is null then
    raise exception 'Drug licence number is required for pharmacies and distributors' using errcode = '22023';
  end if;
  if dl1 is not null and (char_length(dl1) < 5 or dl1 !~ '^[A-Z0-9][A-Z0-9 /().,-]*$' or char_length(regexp_replace(dl1, '\D', '', 'g')) < 3) then
    raise exception 'Drug licence number is not valid' using errcode = '22023';
  end if;
  if dl2 is not null and (dl1 is null or dl2 = dl1 or char_length(dl2) < 5 or dl2 !~ '^[A-Z0-9][A-Z0-9 /().,-]*$') then
    raise exception 'Second drug licence number is not valid' using errcode = '22023';
  end if;
  if dl1 is not null and exists (select 1 from public.businesses where upper(drug_licence_1) = dl1 and status <> 'rejected') then
    raise exception 'This drug licence is already registered; contact the help desk' using errcode = '23505';
  end if;

  insert into public.businesses (business_type, trade_name, gstin, drug_licence_1, drug_licence_2, phone, address, gst_billing, created_by)
  values (t, btrim(p_trade_name), g, dl1, dl2, ph, btrim(p_address), coalesce(p_gst_billing, false), uid)
  returning id into new_id;

  insert into public.business_members (business_id, user_id, role, device_code)
  values (new_id, uid, 'owner', '1');
  return new_id;
end;
$$;

create or replace function public.review_business(p_business uuid, p_status text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_helpdesk() then
    raise exception 'Help desk only' using errcode = '42501';
  end if;
  if p_status not in ('approved', 'rejected', 'suspended') then
    raise exception 'Status must be approved, rejected or suspended' using errcode = '22023';
  end if;
  if p_status <> 'approved' and coalesce(btrim(p_reason), '') = '' then
    raise exception 'Give a reason when rejecting or suspending' using errcode = '22023';
  end if;
  update public.businesses
     set status = p_status, status_reason = nullif(btrim(p_reason), ''), reviewed_by = auth.uid(), reviewed_at = now()
   where id = p_business;
  if not found then
    raise exception 'Business not found' using errcode = 'P0002';
  end if;
end;
$$;

-- Owner adds a staff login (the staff member must have signed up already).
create or replace function public.add_staff(p_business uuid, p_user uuid, p_device_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_owner(p_business) or not public.can_operate(p_business) then
    raise exception 'Only the owner of an approved business can add staff' using errcode = '42501';
  end if;
  if (select count(*) from public.business_members where business_id = p_business and active) >= 10 then
    raise exception 'At most 10 logins per business during the pilot' using errcode = 'P0001';
  end if;
  insert into public.business_members (business_id, user_id, role, device_code)
  values (p_business, p_user, 'staff', upper(p_device_code))
  on conflict (business_id, user_id) do update set active = true, device_code = excluded.device_code;
end;
$$;

-- ---------------------------------------------------------------------------
-- Save a finalized bill (output of lib/billing-engine finalizePharmacyBill)
-- Idempotent on client_bill_id; stock deducted atomically; H1/X register written.
-- Returns the sales_bills.id (the existing one on a repeat).
-- ---------------------------------------------------------------------------
create or replace function public.save_sales_bill(p_business uuid, p_bill jsonb, p_register jsonb default '[]'::jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  existing uuid;
  new_id uuid;
  ln jsonb;
  b public.stock_batches%rowtype;
  units int;
  sku uuid;
  reg jsonb;
  t jsonb := p_bill -> 'totals';
  pay jsonb := p_bill -> 'payment';
  cust uuid := nullif(p_bill #>> '{customer,id}', '')::uuid;
begin
  if not public.can_operate(p_business) then
    raise exception 'Not allowed: business not approved or you are not a member' using errcode = '42501';
  end if;
  if coalesce(p_bill ->> 'status', '') <> 'final' then
    raise exception 'Only finalized bills can be saved' using errcode = '22023';
  end if;

  select id into existing from public.sales_bills
   where business_id = p_business and client_bill_id = (p_bill ->> 'clientBillId')::uuid;
  if existing is not null then
    return existing; -- retry after a network drop or printer jam: no second sale
  end if;

  if cust is not null and not exists (select 1 from public.customers where id = cust and business_id = p_business) then
    raise exception 'Customer does not belong to this business' using errcode = '42501';
  end if;

  insert into public.sales_bills (
    business_id, client_bill_id, invoice_number, billed_at, source, verified, document_type, customer_id,
    payable_paise, taxable_paise, cgst_paise, sgst_paise, igst_paise, discount_paise, round_off_paise, profit_paise,
    cash_paise, upi_paise, card_paise, credit_paise, fingerprint, bill, created_by)
  values (
    p_business, (p_bill ->> 'clientBillId')::uuid, p_bill ->> 'invoiceNumber', (p_bill ->> 'createdAt')::timestamptz,
    p_bill ->> 'source', (p_bill ->> 'verified')::boolean, p_bill ->> 'documentType', cust,
    (t ->> 'payablePaise')::int, (t ->> 'taxablePaise')::int, (t ->> 'cgstPaise')::int, (t ->> 'sgstPaise')::int,
    (t ->> 'igstPaise')::int, (t ->> 'discountPaise')::int, (t ->> 'roundOffPaise')::int, (t ->> 'profitPaise')::int,
    coalesce((pay ->> 'cashPaise')::int, 0), coalesce((pay ->> 'upiPaise')::int, 0),
    coalesce((pay ->> 'cardPaise')::int, 0), coalesce((pay ->> 'creditPaise')::int, 0),
    p_bill ->> 'fingerprint', p_bill, uid)
  on conflict (business_id, client_bill_id) do nothing
  returning id into new_id;

  if new_id is null then
    -- A parallel retry won the race.
    select id into new_id from public.sales_bills
     where business_id = p_business and client_bill_id = (p_bill ->> 'clientBillId')::uuid;
    return new_id;
  end if;

  -- Verified sales move stock. Handwritten estimates never touch verified stock.
  if (p_bill ->> 'verified')::boolean then
    for ln in select * from jsonb_array_elements(p_bill -> 'lines') loop
      sku := nullif(ln #>> '{meta,skuId}', '')::uuid;
      continue when sku is null;
      units := (ln ->> 'quantity')::int;
      select * into b from public.stock_batches
       where business_id = p_business and sku_id = sku and batch_no = coalesce(ln #>> '{meta,batchNo}', '')
       for update;
      if not found then
        raise exception 'Batch % of % is not in this business''s stock', ln #>> '{meta,batchNo}', ln ->> 'name' using errcode = 'P0002';
      end if;
      update public.stock_batches set stock_units = stock_units - units, updated_at = now() where id = b.id;
      insert into public.stock_ledger (business_id, batch_id, change_units, reason, sales_bill_id, created_by)
      values (p_business, b.id, -units, 'sale', new_id, uid);
    end loop;
  end if;

  for reg in select * from jsonb_array_elements(coalesce(p_register, '[]'::jsonb)) loop
    insert into public.schedule_register (business_id, sales_bill_id, invoice_number, schedule, drug_name, batch_no, quantity,
                                          patient_name, patient_address, prescriber_name, prescriber_address)
    values (p_business, new_id, p_bill ->> 'invoiceNumber', reg ->> 'schedule', reg ->> 'drugName', coalesce(reg ->> 'batchNo', ''),
            (reg ->> 'quantity')::int, reg ->> 'patientName', reg ->> 'patientAddress', reg ->> 'prescriberName', reg ->> 'prescriberAddress');
  end loop;

  -- H1 / X lines must arrive with their register rows.
  if exists (select 1 from jsonb_array_elements(p_bill -> 'lines') l where l #>> '{meta,schedule}' in ('H1', 'X'))
     and not exists (select 1 from public.schedule_register where sales_bill_id = new_id) then
    raise exception 'Schedule H1 / X register details are missing' using errcode = '22023';
  end if;
  return new_id;
end;
$$;

-- Add purchased stock to a batch (creates the batch if new).
create or replace function public.receive_stock(
  p_business uuid, p_sku uuid, p_batch_no text, p_expiry date, p_mrp_paise int, p_cost_paise int,
  p_units int, p_gst_rate numeric default 5)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  bid uuid;
begin
  if not public.can_operate(p_business) then
    raise exception 'Not allowed: business not approved or you are not a member' using errcode = '42501';
  end if;
  if p_units is null or p_units <= 0 then
    raise exception 'Units must be positive' using errcode = '22023';
  end if;
  insert into public.stock_batches (business_id, sku_id, batch_no, expiry, mrp_paise, cost_paise, gst_rate, stock_units)
  values (p_business, p_sku, upper(btrim(coalesce(p_batch_no, ''))), p_expiry, p_mrp_paise, p_cost_paise, coalesce(p_gst_rate, 5), p_units)
  on conflict (business_id, sku_id, batch_no) do update
     set stock_units = public.stock_batches.stock_units + excluded.stock_units,
         expiry = coalesce(excluded.expiry, public.stock_batches.expiry),
         mrp_paise = excluded.mrp_paise,
         cost_paise = coalesce(excluded.cost_paise, public.stock_batches.cost_paise),
         gst_rate = excluded.gst_rate,
         updated_at = now()
  returning id into bid;
  insert into public.stock_ledger (business_id, batch_id, change_units, reason, created_by)
  values (p_business, bid, p_units, 'purchase', auth.uid());
  return bid;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.helpdesk_admins   enable row level security;
alter table public.businesses        enable row level security;
alter table public.business_members  enable row level security;
alter table public.stock_batches     enable row level security;
alter table public.customers         enable row level security;
alter table public.sales_bills       enable row level security;
alter table public.stock_ledger      enable row level security;
alter table public.schedule_register enable row level security;
alter table public.daily_estimates   enable row level security;

drop policy if exists helpdesk_self on public.helpdesk_admins;
create policy helpdesk_self on public.helpdesk_admins for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists businesses_read on public.businesses;
create policy businesses_read on public.businesses for select to authenticated
  using (public.is_member(id) or public.is_helpdesk());
drop policy if exists businesses_owner_update on public.businesses;
-- Owners may edit only settings; status and identity columns are protected by the column grants below.
create policy businesses_owner_update on public.businesses for update to authenticated
  using (public.is_owner(id)) with check (public.is_owner(id));

drop policy if exists members_read on public.business_members;
create policy members_read on public.business_members for select to authenticated
  using (user_id = (select auth.uid()) or public.is_owner(business_id) or public.is_helpdesk());

drop policy if exists batches_read on public.stock_batches;
create policy batches_read on public.stock_batches for select to authenticated using (public.is_member(business_id));
drop policy if exists batches_update on public.stock_batches;
create policy batches_update on public.stock_batches for update to authenticated
  using (public.can_operate(business_id)) with check (public.can_operate(business_id));

drop policy if exists customers_read on public.customers;
create policy customers_read on public.customers for select to authenticated using (public.is_member(business_id));
drop policy if exists customers_write on public.customers;
create policy customers_write on public.customers for insert to authenticated with check (public.can_operate(business_id));
drop policy if exists customers_update on public.customers;
create policy customers_update on public.customers for update to authenticated
  using (public.can_operate(business_id)) with check (public.can_operate(business_id));

drop policy if exists bills_read on public.sales_bills;
create policy bills_read on public.sales_bills for select to authenticated using (public.is_member(business_id));

drop policy if exists ledger_read on public.stock_ledger;
create policy ledger_read on public.stock_ledger for select to authenticated using (public.is_member(business_id));

drop policy if exists register_owner_read on public.schedule_register;
create policy register_owner_read on public.schedule_register for select to authenticated using (public.is_owner(business_id));

drop policy if exists estimates_read on public.daily_estimates;
create policy estimates_read on public.daily_estimates for select to authenticated using (public.is_member(business_id));
drop policy if exists estimates_write on public.daily_estimates;
create policy estimates_write on public.daily_estimates for insert to authenticated
  with check (public.can_operate(business_id) and created_by = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Grants: anon gets nothing; writes that need integrity go through functions only.
-- ---------------------------------------------------------------------------
revoke all on public.helpdesk_admins, public.businesses, public.business_members, public.stock_batches,
  public.customers, public.sales_bills, public.stock_ledger, public.schedule_register, public.daily_estimates
  from anon, authenticated;

grant select on public.helpdesk_admins, public.businesses, public.business_members, public.stock_batches,
  public.customers, public.sales_bills, public.stock_ledger, public.schedule_register, public.daily_estimates
  to authenticated;
grant update (trade_name, phone, address, gst_billing, invoice_prefix, max_discount_percent, discount_rules)
  on public.businesses to authenticated;
grant update (expiry, mrp_paise, cost_paise, gst_rate) on public.stock_batches to authenticated;
grant insert (business_id, name, phone, tier) on public.customers to authenticated;
grant update (name, phone, tier) on public.customers to authenticated;
grant insert (business_id, business_date, amount_paise, payment_mode, items, photo_path, created_by) on public.daily_estimates to authenticated;

grant all on public.helpdesk_admins, public.businesses, public.business_members, public.stock_batches,
  public.customers, public.sales_bills, public.stock_ledger, public.schedule_register, public.daily_estimates
  to service_role;

revoke execute on function public.gstin_is_valid(text) from public, anon;
revoke execute on function public.is_helpdesk() from public, anon;
revoke execute on function public.is_member(uuid) from public, anon;
revoke execute on function public.is_owner(uuid) from public, anon;
revoke execute on function public.can_operate(uuid) from public, anon;
revoke execute on function public.register_business(text, text, text, text, text, text, text, boolean) from public, anon;
revoke execute on function public.review_business(uuid, text, text) from public, anon;
revoke execute on function public.add_staff(uuid, uuid, text) from public, anon;
revoke execute on function public.save_sales_bill(uuid, jsonb, jsonb) from public, anon;
revoke execute on function public.receive_stock(uuid, uuid, text, date, integer, integer, integer, numeric) from public, anon;

grant execute on function public.gstin_is_valid(text) to authenticated, service_role;
grant execute on function public.is_helpdesk() to authenticated, service_role;
grant execute on function public.is_member(uuid) to authenticated, service_role;
grant execute on function public.is_owner(uuid) to authenticated, service_role;
grant execute on function public.can_operate(uuid) to authenticated, service_role;
grant execute on function public.register_business(text, text, text, text, text, text, text, boolean) to authenticated;
grant execute on function public.review_business(uuid, text, text) to authenticated;
grant execute on function public.add_staff(uuid, uuid, text) to authenticated;
grant execute on function public.save_sales_bill(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.receive_stock(uuid, uuid, text, date, integer, integer, integer, numeric) to authenticated;
