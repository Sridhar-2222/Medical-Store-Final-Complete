-- =====================================================================
-- Bharose: default patient circle from the chemist's own numbers.
-- Every phone number the shop already has (patients, bill customers, dues) is on
-- the shop's circle list. When that person logs in to the app with the same
-- number (OTP), they are put in the shop's circle at once and can leave with one
-- tap; once they leave they are never added again. The chemist can also add
-- numbers picked from the phone's contacts. Run after supabase-bharose-circle.sql.
-- Nothing existing is changed: this only adds a list.
-- =====================================================================

create table if not exists public.circle_contacts (
  business_id uuid not null references public.businesses (id) on delete cascade,
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  name text check (name is null or char_length(name) between 1 and 80),
  source text not null default 'customer' check (source in ('customer', 'contact', 'manual', 'joined')),
  status text not null default 'listed' check (status in ('listed', 'joined', 'declined')),
  user_id uuid references auth.users (id) on delete set null,
  invited_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (business_id, phone)
);
create index if not exists circle_contacts_phone_idx on public.circle_contacts (phone);
create index if not exists circle_contacts_user_idx on public.circle_contacts (user_id);

create or replace function public.norm_in_mobile(p text)
returns text language sql immutable set search_path = ''
as $$
  select case when d ~ '^[6-9][0-9]{9}$' then d end
  from (select right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 10) d) x
$$;

-- Numbers already in the shop (customers = patients, bill customers, dues).
insert into public.circle_contacts (business_id, phone, name, source)
select c.business_id, c.phone, nullif(left(btrim(c.name), 80), ''), 'customer'
from public.customers c where c.phone is not null
on conflict (business_id, phone) do nothing;

-- People who already joined by link.
insert into public.circle_contacts (business_id, phone, name, source, status, user_id)
select m.business_id, m.phone, m.name, 'joined', 'joined', m.user_id
from public.circle_members m where m.phone is not null
on conflict (business_id, phone) do update set status = 'joined', user_id = excluded.user_id;

-- New or changed customer numbers go on the list.
create or replace function public.circle_contacts_from_customer()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.phone is not null then
    insert into public.circle_contacts (business_id, phone, name, source)
    values (new.business_id, new.phone, nullif(left(btrim(new.name), 80), ''), 'customer')
    on conflict (business_id, phone) do update set name = coalesce(public.circle_contacts.name, excluded.name);
  end if;
  return null;
end;
$$;
drop trigger if exists customers_circle_contact on public.customers;
create trigger customers_circle_contact after insert or update of phone on public.customers
  for each row execute function public.circle_contacts_from_customer();

-- Joining (by link or automatically) marks the number joined; leaving marks it declined.
create or replace function public.circle_contacts_follow_member()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.phone is not null then
      insert into public.circle_contacts (business_id, phone, name, source, status, user_id)
      values (new.business_id, new.phone, new.name, 'joined', 'joined', new.user_id)
      on conflict (business_id, phone) do update set status = 'joined', user_id = excluded.user_id;
    end if;
    update public.circle_contacts set status = 'joined'
     where business_id = new.business_id and user_id = new.user_id and status <> 'joined';
    return null;
  end if;
  update public.circle_contacts set status = 'declined'
   where business_id = old.business_id and (user_id = old.user_id or (old.phone is not null and phone = old.phone));
  return null;
end;
$$;
drop trigger if exists circle_members_contact on public.circle_members;
create trigger circle_members_contact after insert or delete on public.circle_members
  for each row execute function public.circle_contacts_follow_member();

-- Called by the app right after login: a verified phone number joins every open shop
-- that has it on its list (and that the person has not left). Returns those shops.
create or replace function public.claim_circle_contacts()
returns table (business_id uuid, trade_name text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_phone text;
  r record;
begin
  if v_uid is null then return; end if;
  select public.norm_in_mobile(u.phone) into v_phone
    from auth.users u where u.id = v_uid and u.phone_confirmed_at is not null;
  if v_phone is null then return; end if;
  for r in
    select cc.business_id, cc.name, b.trade_name
    from public.circle_contacts cc join public.businesses b on b.id = cc.business_id
    where cc.phone = v_phone and cc.status = 'listed' and public.circle_shop_ok(cc.business_id)
      and not exists (select 1 from public.circle_members m where m.business_id = cc.business_id and m.user_id = v_uid)
  loop
    insert into public.circle_members (business_id, user_id, name, phone)
    values (r.business_id, v_uid, case when char_length(btrim(coalesce(r.name, ''))) >= 2 then btrim(r.name) else v_phone end, v_phone)
    on conflict on constraint circle_members_pkey do nothing;
    business_id := r.business_id; trade_name := r.trade_name;
    return next;
  end loop;
end;
$$;

-- Shop adds numbers (picked from phone contacts or typed). Returns how many were new.
-- A number that left the circle stays out.
create or replace function public.add_circle_contacts(p_business uuid, p_contacts jsonb, p_source text default 'contact')
returns integer language plpgsql security definer set search_path = ''
as $$
declare n integer;
begin
  if not public.is_member(p_business) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_source not in ('contact', 'manual') then raise exception 'Bad source' using errcode = '22023'; end if;
  if jsonb_typeof(p_contacts) <> 'array' or jsonb_array_length(p_contacts) > 2000 then
    raise exception 'Up to 2000 numbers at a time' using errcode = '22023';
  end if;
  insert into public.circle_contacts (business_id, phone, name, source)
  select distinct on (ph) p_business, ph, nm, p_source
  from (select public.norm_in_mobile(e->>'phone') ph, nullif(left(btrim(coalesce(e->>'name', '')), 80), '') nm
        from jsonb_array_elements(p_contacts) e) x
  where ph is not null
  on conflict (business_id, phone) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;

create or replace function public.mark_circle_invited(p_business uuid, p_phone text)
returns void language sql security definer set search_path = ''
as $$
  update public.circle_contacts set invited_at = now()
   where business_id = p_business and phone = public.norm_in_mobile(p_phone) and public.is_member(p_business)
$$;

alter table public.circle_contacts enable row level security;
revoke all on public.circle_contacts from anon, authenticated;
grant select, delete on public.circle_contacts to authenticated;
drop policy if exists circle_contacts_read on public.circle_contacts;
create policy circle_contacts_read on public.circle_contacts for select to authenticated
  using (public.is_member(business_id));
drop policy if exists circle_contacts_delete on public.circle_contacts;
create policy circle_contacts_delete on public.circle_contacts for delete to authenticated
  using (public.is_owner(business_id) and status <> 'declined');

revoke execute on function public.circle_contacts_from_customer() from public, anon, authenticated;
revoke execute on function public.circle_contacts_follow_member() from public, anon, authenticated;
revoke execute on function public.claim_circle_contacts() from public, anon;
revoke execute on function public.add_circle_contacts(uuid, jsonb, text) from public, anon;
revoke execute on function public.mark_circle_invited(uuid, text) from public, anon;
grant execute on function public.claim_circle_contacts() to authenticated;
grant execute on function public.add_circle_contacts(uuid, jsonb, text) to authenticated;
grant execute on function public.mark_circle_invited(uuid, text) to authenticated;
grant execute on function public.norm_in_mobile(text) to authenticated, service_role;
