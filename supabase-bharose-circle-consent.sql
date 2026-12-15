-- =====================================================================
-- Bharose Customer Circle: patient consent and privacy (store box step 1)
--  * circle_members.consent_at: when the patient said "I agree" for this shop
--  * join_circle records consent (the join screen only sends after the tick)
--  * circle_consent: "Stay" on the welcome card (number added by the shop)
--  * delivery location and address are wiped once an order is delivered
--    or cancelled
-- Depends on supabase-bharose-circle.sql. Safe to run more than once.
-- =====================================================================

alter table public.circle_members add column if not exists consent_at timestamptz;

create or replace function public.join_circle(p_business uuid, p_name text, p_phone text default null,
  p_account_type text default 'personal', p_profession text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_phone text := nullif(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), '');
begin
  if (select auth.uid()) is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if not public.circle_shop_ok(p_business) then raise exception 'This shop is not taking customers now' using errcode = '22023'; end if;
  if v_phone is not null and length(v_phone) = 12 and v_phone like '91%' then v_phone := substr(v_phone, 3); end if;
  insert into public.circle_members (business_id, user_id, name, phone, account_type, profession, consent_at)
  values (p_business, (select auth.uid()), btrim(p_name), v_phone, coalesce(p_account_type, 'personal'),
          nullif(btrim(coalesce(p_profession, '')), ''), now())
  on conflict (business_id, user_id) do update set name = excluded.name, phone = excluded.phone,
    account_type = excluded.account_type, profession = excluded.profession,
    consent_at = coalesce(public.circle_members.consent_at, excluded.consent_at);
end;
$$;

-- "Stay" on the welcome card: the patient agrees for a shop that added their number.
create or replace function public.circle_consent(p_business uuid)
returns void language sql security definer set search_path = ''
as $$
  update public.circle_members set consent_at = coalesce(consent_at, now())
  where business_id = p_business and user_id = (select auth.uid())
$$;
revoke all on function public.circle_consent(uuid) from public, anon;
grant execute on function public.circle_consent(uuid) to authenticated;

-- Status: as before, plus the delivery location goes once the order is closed.
create or replace function public.set_order_status(p_order uuid, p_status text, p_shop_note text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare o public.circle_orders;
begin
  select * into o from public.circle_orders where id = p_order;
  if not found then raise exception 'Order not found' using errcode = '02000'; end if;
  if public.is_member(o.business_id) then
    if p_status not in ('accepted', 'ready', 'out', 'delivered', 'cancelled') then raise exception 'Bad status' using errcode = '22023'; end if;
    update public.circle_orders set status = p_status, shop_note = coalesce(nullif(btrim(coalesce(p_shop_note, '')), ''), shop_note), updated_at = now() where id = p_order;
  elsif o.user_id = (select auth.uid()) then
    if p_status <> 'cancelled' or o.status <> 'new' then raise exception 'Only a new order can be cancelled' using errcode = '22023'; end if;
    update public.circle_orders set status = 'cancelled', updated_at = now() where id = p_order;
  else
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_status in ('delivered', 'cancelled') then
    update public.circle_orders set lat = null, lng = null, address = null where id = p_order;
  end if;
end;
$$;

-- Orders already closed before this change: wipe their location too.
update public.circle_orders set lat = null, lng = null, address = null
where status in ('delivered', 'cancelled') and (lat is not null or lng is not null or address is not null);
