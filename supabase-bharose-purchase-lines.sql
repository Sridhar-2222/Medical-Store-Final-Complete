-- =====================================================================
-- Bharose Pharma: purchase lines (who supplied which medicine, when, at what rate)
-- One row per medicine per stock-in: from a purchase bill (PDF/photo read by AI)
-- or typed stock-in. Stock itself stays in stock_batches; this is the history
-- the Shortage Book and the AI assistant read ("who did I buy this from?").
-- Rows are a record: members read, operating members add; nobody edits.
-- Run after supabase-bharose-books.sql and supabase-bharose-photos.sql.
-- =====================================================================

create table if not exists public.purchase_lines (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  sku_id uuid not null references public.medicine_master (id),
  distributor_id uuid references public.distributors (id) on delete set null,
  distributor_name text check (distributor_name is null or char_length(btrim(distributor_name)) between 2 and 120),
  bill_photo_id uuid references public.shop_photos (id) on delete set null,
  invoice_no text check (invoice_no is null or char_length(invoice_no) <= 40),
  invoice_date date,
  batch_no text not null default '' check (char_length(batch_no) <= 30),
  expiry date,
  packs integer not null check (packs between 1 and 100000),
  free_packs integer not null default 0 check (free_packs between 0 and 100000),
  units integer not null check (units > 0),
  rate_paise integer check (rate_paise is null or rate_paise >= 0),
  discount_percent numeric(5,2) not null default 0 check (discount_percent between 0 and 100),
  gst_rate numeric(4,2) check (gst_rate is null or gst_rate between 0 and 40),
  mrp_paise integer check (mrp_paise is null or mrp_paise > 0),
  cost_paise integer check (cost_paise is null or cost_paise >= 0),
  source text not null check (source in ('bill', 'manual')),
  created_by uuid default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);
create index if not exists purchase_lines_sku_idx on public.purchase_lines (business_id, sku_id, created_at desc);
create index if not exists purchase_lines_distributor_idx on public.purchase_lines (distributor_id);
create index if not exists purchase_lines_photo_idx on public.purchase_lines (bill_photo_id);
create index if not exists purchase_lines_sku_fk_idx on public.purchase_lines (sku_id);
create index if not exists purchase_lines_created_by_idx on public.purchase_lines (created_by);

-- Distributor and bill must belong to the same shop; created_by is the caller.
create or replace function public.purchase_line_check()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.distributor_id is not null
     and not exists (select 1 from public.distributors d where d.id = new.distributor_id and d.business_id = new.business_id) then
    raise exception 'Distributor is not in this business' using errcode = '22023';
  end if;
  if new.bill_photo_id is not null
     and not exists (select 1 from public.shop_photos p where p.id = new.bill_photo_id and p.business_id = new.business_id) then
    raise exception 'Bill is not in this business' using errcode = '22023';
  end if;
  new.created_by := auth.uid();
  new.created_at := now();
  return new;
end;
$$;
revoke execute on function public.purchase_line_check() from public, anon, authenticated;
drop trigger if exists purchase_lines_check on public.purchase_lines;
create trigger purchase_lines_check before insert on public.purchase_lines for each row execute function public.purchase_line_check();

alter table public.purchase_lines enable row level security;
drop policy if exists purchase_lines_read on public.purchase_lines;
create policy purchase_lines_read on public.purchase_lines for select to authenticated using (public.is_member(business_id));
drop policy if exists purchase_lines_insert on public.purchase_lines;
create policy purchase_lines_insert on public.purchase_lines for insert to authenticated with check (public.can_operate(business_id));

revoke all on public.purchase_lines from anon, authenticated;
grant select on public.purchase_lines to authenticated;
grant insert (business_id, sku_id, distributor_id, distributor_name, bill_photo_id, invoice_no, invoice_date, batch_no, expiry,
  packs, free_packs, units, rate_paise, discount_percent, gst_rate, mrp_paise, cost_paise, source) on public.purchase_lines to authenticated;
grant all on public.purchase_lines to service_role;
