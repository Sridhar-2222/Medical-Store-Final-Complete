-- =====================================================================
-- Bharose 100-day trial: billing opens at sign-up, GSTIN / drug licence later
-- Applied after supabase-bharose-core-schema.sql and supabase-bharose-billing-schema.sql.
--
-- Trial bills are normal bills, but nothing here files GST, so a shop can start
-- without its GSTIN or drug licence and add them later with a note.
--  * New businesses start as 'trial' for 100 days; can_operate() allows an active trial.
--  * GSTIN and drug licence are optional for every business type.
--    A GST tax invoice still needs a GSTIN (constraint businesses_gst_billing_needs_gstin).
--  * update_business_ids(): the owner adds or corrects GSTIN / licences and a note.
--  * The help desk can still approve, reject or suspend, or put a business back on trial.
-- Safe to run more than once.
-- =====================================================================

alter table public.businesses add column if not exists trial_ends_at timestamptz;
alter table public.businesses add column if not exists ids_note text;
alter table public.businesses drop constraint if exists businesses_ids_note_len;
alter table public.businesses add constraint businesses_ids_note_len check (ids_note is null or char_length(ids_note) <= 300);

alter table public.businesses drop constraint if exists businesses_status_check;
alter table public.businesses add constraint businesses_status_check
  check (status in ('trial', 'pending', 'approved', 'rejected', 'suspended'));
alter table public.businesses alter column status set default 'trial';

alter table public.businesses drop constraint if exists businesses_drug_seller_ids;
alter table public.businesses drop constraint if exists businesses_gst_billing_needs_gstin;
alter table public.businesses add constraint businesses_gst_billing_needs_gstin
  check (not gst_billing or gstin is not null);

-- Businesses still waiting for review start their trial now.
update public.businesses set status = 'trial', trial_ends_at = now() + interval '100 days'
 where status = 'pending';

-- Member of an approved business, or of one whose trial is still running.
create or replace function public.can_operate(p_business uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.business_members m
    join public.businesses p on p.id = m.business_id
    where m.business_id = p_business and m.user_id = (select auth.uid()) and m.active
      and (p.status = 'approved' or (p.status = 'trial' and p.trial_ends_at > now()))
  )
$$;

-- Shared checks for GSTIN and drug licences (raise on bad input, return normalized values).
create or replace function public.normalize_business_ids(
  p_gstin text, p_drug_licence_1 text, p_drug_licence_2 text, p_except uuid default null,
  out gstin text, out dl1 text, out dl2 text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  gstin := nullif(upper(regexp_replace(coalesce(p_gstin, ''), '[\s-]', '', 'g')), '');
  dl1 := nullif(upper(btrim(regexp_replace(coalesce(p_drug_licence_1, ''), '\s+', ' ', 'g'))), '');
  dl2 := nullif(upper(btrim(regexp_replace(coalesce(p_drug_licence_2, ''), '\s+', ' ', 'g'))), '');
  if gstin is not null and not public.gstin_is_valid(gstin) then
    raise exception 'GSTIN is not valid' using errcode = '22023';
  end if;
  if dl1 is not null and (char_length(dl1) < 5 or char_length(dl1) > 60 or dl1 !~ '^[A-Z0-9][A-Z0-9 /().,-]*$' or char_length(regexp_replace(dl1, '\D', '', 'g')) < 3) then
    raise exception 'Drug licence number is not valid' using errcode = '22023';
  end if;
  if dl2 is not null and (dl1 is null or dl2 = dl1 or char_length(dl2) < 5 or char_length(dl2) > 60 or dl2 !~ '^[A-Z0-9][A-Z0-9 /().,-]*$') then
    raise exception 'Second drug licence number is not valid' using errcode = '22023';
  end if;
  if dl1 is not null and exists (
    select 1 from public.businesses b
     where upper(b.drug_licence_1) = dl1 and b.status <> 'rejected' and b.id is distinct from p_except) then
    raise exception 'This drug licence is already registered; contact the help desk' using errcode = '23505';
  end if;
end;
$$;

drop function if exists public.register_business(text, text, text, text, text, text, text, boolean);
create or replace function public.register_business(
  p_business_type text,
  p_trade_name text,
  p_gstin text,
  p_drug_licence_1 text,
  p_drug_licence_2 text,
  p_phone text,
  p_address text,
  p_gst_billing boolean default false,
  p_ids_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  t text := lower(coalesce(p_business_type, 'pharmacy'));
  ph text := regexp_replace(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), '^(91|0)(?=[0-9]{10}$)', '');
  ids record;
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
  select * into ids from public.normalize_business_ids(p_gstin, p_drug_licence_1, p_drug_licence_2);
  if coalesce(p_gst_billing, false) and ids.gstin is null then
    raise exception 'GST billing needs a GSTIN' using errcode = '22023';
  end if;

  insert into public.businesses (business_type, trade_name, gstin, drug_licence_1, drug_licence_2, phone, address,
                                 gst_billing, ids_note, status, trial_ends_at, created_by)
  values (t, btrim(p_trade_name), ids.gstin, ids.dl1, ids.dl2, ph, btrim(p_address), coalesce(p_gst_billing, false),
          nullif(btrim(p_ids_note), ''), 'trial', now() + interval '100 days', uid)
  returning id into new_id;

  insert into public.business_members (business_id, user_id, role, device_code)
  values (new_id, uid, 'owner', '1');
  return new_id;
end;
$$;

-- Owner adds or corrects GSTIN / drug licences later, with an optional note.
create or replace function public.update_business_ids(
  p_business uuid, p_gstin text, p_drug_licence_1 text, p_drug_licence_2 text, p_ids_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ids record;
begin
  if not public.is_owner(p_business) then
    raise exception 'Only the owner can change licence details' using errcode = '42501';
  end if;
  select * into ids from public.normalize_business_ids(p_gstin, p_drug_licence_1, p_drug_licence_2, p_business);
  if ids.gstin is null and (select gst_billing from public.businesses where id = p_business) then
    raise exception 'GST billing is on; turn it off before removing the GSTIN' using errcode = '22023';
  end if;
  update public.businesses
     set gstin = ids.gstin, drug_licence_1 = ids.dl1, drug_licence_2 = ids.dl2, ids_note = nullif(btrim(p_ids_note), '')
   where id = p_business;
end;
$$;

drop function if exists public.review_business(uuid, text, text);
create or replace function public.review_business(p_business uuid, p_status text, p_reason text default null, p_trial_days int default 100)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_helpdesk() then
    raise exception 'Help desk only' using errcode = '42501';
  end if;
  if p_status not in ('trial', 'approved', 'rejected', 'suspended') then
    raise exception 'Status must be trial, approved, rejected or suspended' using errcode = '22023';
  end if;
  if p_status in ('rejected', 'suspended') and coalesce(btrim(p_reason), '') = '' then
    raise exception 'Give a reason when rejecting or suspending' using errcode = '22023';
  end if;
  if p_status = 'trial' and (p_trial_days is null or p_trial_days not between 1 and 365) then
    raise exception 'Trial days must be 1 to 365' using errcode = '22023';
  end if;
  update public.businesses
     set status = p_status,
         status_reason = nullif(btrim(p_reason), ''),
         trial_ends_at = case when p_status = 'trial' then now() + make_interval(days => p_trial_days) else trial_ends_at end,
         reviewed_by = auth.uid(), reviewed_at = now()
   where id = p_business;
  if not found then
    raise exception 'Business not found' using errcode = 'P0002';
  end if;
end;
$$;

revoke execute on function public.normalize_business_ids(text, text, text, uuid) from public, anon, authenticated;
revoke execute on function public.register_business(text, text, text, text, text, text, text, boolean, text) from public, anon;
revoke execute on function public.update_business_ids(uuid, text, text, text, text) from public, anon;
revoke execute on function public.review_business(uuid, text, text, int) from public, anon;
grant execute on function public.register_business(text, text, text, text, text, text, text, boolean, text) to authenticated;
grant execute on function public.update_business_ids(uuid, text, text, text, text) to authenticated;
grant execute on function public.review_business(uuid, text, text, int) to authenticated;
