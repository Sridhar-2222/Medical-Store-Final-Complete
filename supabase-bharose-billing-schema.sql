-- =============================================================================
-- Bharose billing additions (run AFTER supabase-bharose-core-schema.sql). Idempotent.
--  * Catalog knows each medicine's drug schedule (H / H1 / X), category (for automatic
--    discounts), HSN and GST rate (default 5%).
--  * Approved businesses can add a medicine that is missing from the catalog. It is marked
--    unverified until the help desk checks it; it is usable at once by everyone.
-- =============================================================================

alter table public.medicine_master add column if not exists schedule text not null default 'none';
alter table public.medicine_master add column if not exists category text not null default 'branded';
alter table public.medicine_master add column if not exists hsn text;
alter table public.medicine_master add column if not exists gst_rate numeric(4,2) not null default 5;
alter table public.medicine_master add column if not exists verified boolean not null default true;
alter table public.medicine_master add column if not exists added_by_business uuid references public.businesses (id) on delete set null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'medicine_master_schedule_chk') then
    alter table public.medicine_master add constraint medicine_master_schedule_chk check (schedule in ('none', 'G', 'H', 'H1', 'X'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'medicine_master_category_chk') then
    alter table public.medicine_master add constraint medicine_master_category_chk check (category in ('branded', 'generic', 'otc', 'surgical'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'medicine_master_gst_chk') then
    alter table public.medicine_master add constraint medicine_master_gst_chk check (gst_rate between 0 and 40);
  end if;
end $$;
create index if not exists medicine_master_added_by_idx on public.medicine_master (added_by_business);

-- Schedules of the seed medicines (prescription-only drugs are Schedule H).
update public.medicine_master set schedule = 'H'
 where brand_name in ('Augmentin 625 Duo', 'Moxikind-CV 625', 'Pan-D', 'Pan 40', 'Telma 40', 'Azithral 500', 'Montair LC')
   and schedule = 'none';
update public.medicine_master set category = 'otc' where brand_name in ('Shelcal 500') and category = 'branded';

-- Add a missing medicine to the shared catalog (approved members only).
-- Returns the existing id if the same brand + pack size is already there.
create or replace function public.add_medicine(
  p_business uuid,
  p_brand_name text,
  p_salt_composition text,
  p_dosage_form text,
  p_pack_size int,
  p_mrp_paise int,
  p_schedule text default 'none',
  p_category text default 'branded',
  p_gst_rate numeric default 5,
  p_hsn text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  brand text := btrim(regexp_replace(coalesce(p_brand_name, ''), '\s+', ' ', 'g'));
  salt text := nullif(btrim(regexp_replace(coalesce(p_salt_composition, ''), '\s+', ' ', 'g')), '');
  label text;
  mid uuid;
begin
  if not public.can_operate(p_business) then
    raise exception 'Not allowed: business not approved or you are not a member' using errcode = '42501';
  end if;
  if char_length(brand) < 2 or char_length(brand) > 120 then
    raise exception 'Medicine name must be 2-120 characters' using errcode = '22023';
  end if;
  if p_dosage_form not in ('Tab', 'Cap', 'Syp', 'Inj', 'Oint', 'Drops', 'Other') then
    raise exception 'Choose the medicine form' using errcode = '22023';
  end if;
  if p_pack_size is null or p_pack_size < 1 or p_pack_size > 1000 then
    raise exception 'Pack size must be 1-1000' using errcode = '22023';
  end if;
  if p_mrp_paise is null or p_mrp_paise <= 0 then
    raise exception 'MRP must be more than zero' using errcode = '22023';
  end if;
  label := case p_dosage_form
             when 'Tab' then 'Strip of ' || p_pack_size || ' tablets'
             when 'Cap' then 'Strip of ' || p_pack_size || ' capsules'
             when 'Syp' then 'Bottle of ' || p_pack_size || ' ml'
             when 'Drops' then 'Bottle of ' || p_pack_size || ' ml'
             when 'Oint' then 'Tube of ' || p_pack_size || ' g'
             else 'Pack of ' || p_pack_size
           end;
  insert into public.medicine_master (brand_name, salt_composition, dosage_form, pack_size, pack_label, mrp,
                                      schedule, category, gst_rate, hsn, verified, added_by_business)
  values (brand, coalesce(salt, brand), p_dosage_form, p_pack_size, label, round(p_mrp_paise / 100.0, 2),
          coalesce(p_schedule, 'none'), coalesce(p_category, 'branded'), coalesce(p_gst_rate, 5), nullif(btrim(p_hsn), ''), false, p_business)
  on conflict (brand_name, pack_size) do nothing
  returning id into mid;
  if mid is null then
    select id into mid from public.medicine_master where brand_name = brand and pack_size = p_pack_size;
  end if;
  return mid;
end;
$$;

revoke execute on function public.add_medicine(uuid, text, text, text, integer, integer, text, text, numeric, text) from public, anon;
grant execute on function public.add_medicine(uuid, text, text, text, integer, integer, text, text, numeric, text) to authenticated;

-- Next invoice sequence for one device's series in a financial year (e.g. prefix 'CC1', fy '2627').
create or replace function public.next_invoice_sequence(p_business uuid, p_series text, p_fy text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case when public.is_member(p_business) then
    coalesce(max((regexp_match(invoice_number, '/([0-9]+)$'))[1]::int), 0) + 1
  else null end
  from public.sales_bills
  where business_id = p_business and invoice_number like p_series || '/' || p_fy || '/%'
$$;
revoke execute on function public.next_invoice_sequence(uuid, text, text) from public, anon;
grant execute on function public.next_invoice_sequence(uuid, text, text) to authenticated;
