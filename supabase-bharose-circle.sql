-- =====================================================================
-- Bharose Customer Circle (stage 1)
--  * customers (patients) join a shop's circle with the shop link or phone
--  * shop location (map + directions), nearest shop / hospital
--  * orders: prescription photo + optional delivery location -> shop
--  * stock search: "available / not available" only (no quantities, no cost)
--  * customer's own files (prescriptions, hospital files, documents),
--    private to that customer
--  * hospitals and emergency services: shop list, customer suggestions
--    (shop approves); government import is stage 2
--  * shop videos: YouTube links or uploaded video files
-- Depends on core, books and photos schema (is_member, is_owner, can_operate,
-- photo_business, shortage_items, medicine_master, stock_batches).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Shop location and circle switch
-- ---------------------------------------------------------------------
alter table public.businesses add column if not exists lat double precision check (lat is null or lat between -90 and 90);
alter table public.businesses add column if not exists lng double precision check (lng is null or lng between -180 and 180);
alter table public.businesses add column if not exists circle_open boolean not null default true;
grant select (lat, lng, circle_open) on public.businesses to authenticated;

create or replace function public.set_shop_location(p_business uuid, p_lat double precision, p_lng double precision, p_circle_open boolean default true)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_owner(p_business) then raise exception 'Only the owner can change this' using errcode = '42501'; end if;
  if (p_lat is null) <> (p_lng is null) then raise exception 'Give both latitude and longitude' using errcode = '22023'; end if;
  update public.businesses set lat = p_lat, lng = p_lng, circle_open = coalesce(p_circle_open, true) where id = p_business;
end;
$$;

-- ---------------------------------------------------------------------
-- Circle members (customers of a shop)
-- ---------------------------------------------------------------------
create table if not exists public.circle_members (
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  phone text check (phone is null or phone ~ '^[6-9][0-9]{9}$'),
  account_type text not null default 'personal' check (account_type in ('personal', 'professional')),
  profession text check (profession is null or char_length(profession) <= 80),
  created_at timestamptz not null default now(),
  primary key (business_id, user_id)
);
create index if not exists circle_members_user_idx on public.circle_members (user_id);

create or replace function public.is_circle_member(p_business uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.circle_members c where c.business_id = p_business and c.user_id = (select auth.uid()))
$$;

-- A shop that can take customers: open circle and operating (approved, or trial not ended).
create or replace function public.circle_shop_ok(p_business uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.businesses b where b.id = p_business and b.circle_open
    and (b.status = 'approved' or (b.status = 'trial' and b.trial_ends_at > now())))
$$;

-- Public card of a shop for the join screen (no ids, licences or money).
create or replace function public.circle_shop(p_business uuid)
returns table (id uuid, trade_name text, address text, phone text, lat double precision, lng double precision, open boolean)
language sql stable security definer set search_path = ''
as $$
  select b.id, b.trade_name, b.address, b.phone, b.lat, b.lng, public.circle_shop_ok(b.id)
  from public.businesses b where b.id = p_business and (select auth.uid()) is not null
$$;

-- Find a shop by its phone number (for customers without the link).
create or replace function public.find_circle_shop(p_phone text)
returns table (id uuid, trade_name text, address text)
language sql stable security definer set search_path = ''
as $$
  select b.id, b.trade_name, b.address from public.businesses b
  where (select auth.uid()) is not null and b.phone = regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')
    and public.circle_shop_ok(b.id)
  limit 5
$$;

create or replace function public.join_circle(p_business uuid, p_name text, p_phone text default null,
  p_account_type text default 'personal', p_profession text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_phone text := nullif(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), '');
begin
  if (select auth.uid()) is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if not public.circle_shop_ok(p_business) then raise exception 'This shop is not taking customers now' using errcode = '22023'; end if;
  if v_phone is not null and length(v_phone) = 12 and v_phone like '91%' then v_phone := substr(v_phone, 3); end if;
  insert into public.circle_members (business_id, user_id, name, phone, account_type, profession)
  values (p_business, (select auth.uid()), btrim(p_name), v_phone, coalesce(p_account_type, 'personal'),
          nullif(btrim(coalesce(p_profession, '')), ''))
  on conflict (business_id, user_id) do update set name = excluded.name, phone = excluded.phone,
    account_type = excluded.account_type, profession = excluded.profession;
end;
$$;

-- The customer's shops with the public card.
create or replace function public.my_circle_shops()
returns table (id uuid, trade_name text, address text, phone text, lat double precision, lng double precision, open boolean,
  name text, member_phone text, account_type text, profession text)
language sql stable security definer set search_path = ''
as $$
  select b.id, b.trade_name, b.address, b.phone, b.lat, b.lng, public.circle_shop_ok(b.id),
         c.name, c.phone, c.account_type, c.profession
  from public.circle_members c join public.businesses b on b.id = c.business_id
  where c.user_id = (select auth.uid())
  order by c.created_at
$$;

-- ---------------------------------------------------------------------
-- Private bucket for customer files (prescriptions, hospital files, documents)
-- Path: <customer user id>/<folder>/<uuid>.<ext>
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('circle-files', 'circle-files', false, 4194304, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.customer_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  folder text not null check (folder in ('prescription', 'hospital', 'personal', 'professional')),
  title text check (title is null or char_length(title) <= 120),
  path text not null unique,
  mime text not null check (mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size_bytes integer not null check (size_bytes between 1 and 4194304),
  created_at timestamptz not null default now(),
  check (split_part(path, '/', 1) = user_id::text and split_part(path, '/', 2) = folder)
);
create index if not exists customer_files_user_idx on public.customer_files (user_id, folder, created_at desc);

-- ---------------------------------------------------------------------
-- Orders: customer -> shop
-- ---------------------------------------------------------------------
create table if not exists public.circle_orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  note text check (note is null or char_length(note) <= 300),
  photo_path text check (photo_path is null or split_part(photo_path, '/', 1) = user_id::text),
  photo_mime text check (photo_mime is null or photo_mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  delivery boolean not null default false,
  lat double precision check (lat is null or lat between -90 and 90),
  lng double precision check (lng is null or lng between -180 and 180),
  address text check (address is null or char_length(address) <= 200),
  status text not null default 'new' check (status in ('new', 'accepted', 'ready', 'out', 'delivered', 'cancelled')),
  shop_note text check (shop_note is null or char_length(shop_note) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (photo_path is not null or note is not null),
  check ((lat is null) = (lng is null))
);
create index if not exists circle_orders_business_idx on public.circle_orders (business_id, status, created_at desc);
create index if not exists circle_orders_user_idx on public.circle_orders (user_id, created_at desc);
create index if not exists circle_orders_photo_idx on public.circle_orders (photo_path);

create or replace function public.circle_order_check()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not public.circle_shop_ok(new.business_id) then raise exception 'This shop is not taking orders now' using errcode = '22023'; end if;
  new.status := 'new'; new.shop_note := null; new.created_at := now(); new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists circle_orders_check on public.circle_orders;
create trigger circle_orders_check before insert on public.circle_orders for each row execute function public.circle_order_check();

-- Status: the shop moves it along; the customer can only cancel a new order.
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
end;
$$;

-- ---------------------------------------------------------------------
-- Stock search for customers: available or not, nothing more
-- ---------------------------------------------------------------------
create or replace function public.circle_stock_search(p_business uuid, p_query text)
returns table (sku_id uuid, brand_name text, pack_label text, available boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare q text := btrim(coalesce(p_query, ''));
begin
  if not (public.is_circle_member(p_business) or public.is_member(p_business)) then raise exception 'Join this shop first' using errcode = '42501'; end if;
  if char_length(q) < 2 then return; end if;
  q := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  return query
    select m.id, m.brand_name, m.pack_label,
      exists (select 1 from public.stock_batches s where s.business_id = p_business and s.sku_id = m.id
              and s.stock_units > 0 and (s.expiry is null or s.expiry > current_date))
    from public.medicine_master m
    where m.brand_name ilike q || '%' or m.brand_name ilike '% ' || q || '%' or m.salt_composition ilike '%' || q || '%'
    order by 4 desc, m.brand_name
    limit 20;
end;
$$;

-- "Please get this": goes to the shop's shortage book.
create or replace function public.circle_request_medicine(p_business uuid, p_sku uuid, p_name text, p_qty integer default 1)
returns void language plpgsql security definer set search_path = ''
as $$
declare c public.circle_members; v_name text;
begin
  select * into c from public.circle_members where business_id = p_business and user_id = (select auth.uid());
  if not found then raise exception 'Join this shop first' using errcode = '42501'; end if;
  if not public.circle_shop_ok(p_business) then raise exception 'This shop is not taking orders now' using errcode = '22023'; end if;
  if p_sku is not null then select brand_name into v_name from public.medicine_master where id = p_sku; end if;
  v_name := coalesce(v_name, btrim(coalesce(p_name, '')));
  if (select count(*) from public.shortage_items where business_id = p_business and created_by = (select auth.uid())
      and created_at > now() - interval '1 day') >= 20 then
    raise exception 'Too many requests today' using errcode = '22023';
  end if;
  insert into public.shortage_items (business_id, sku_id, name, qty, source, customer_name, customer_phone)
  values (p_business, case when v_name is not null and p_sku is not null then p_sku end, v_name,
          greatest(1, least(coalesce(p_qty, 1), 100)), 'customer', c.name, c.phone);
end;
$$;

-- ---------------------------------------------------------------------
-- Hospitals and emergency services
-- ---------------------------------------------------------------------
create table if not exists public.emergency_places (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  kind text not null check (kind in ('hospital', 'ambulance', 'blood_bank', 'doctor', 'pharmacy_24h', 'lab', 'other')),
  phone text check (phone is null or phone ~ '^[0-9+ -]{3,20}$'),
  address text check (address is null or char_length(address) <= 200),
  lat double precision check (lat is null or lat between -90 and 90),
  lng double precision check (lng is null or lng between -180 and 180),
  open_24h boolean not null default false,
  source text not null default 'shop' check (source in ('shop', 'customer', 'govt')),
  approved boolean not null default false,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((lat is null) = (lng is null)),
  check (source = 'govt' or business_id is not null)
);
create index if not exists emergency_places_business_idx on public.emergency_places (business_id, approved);
create index if not exists emergency_places_created_by_idx on public.emergency_places (created_by);

-- Shop members add approved entries; a customer's entry waits for the shop.
create or replace function public.emergency_place_check()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := (select auth.uid());
    if public.can_operate(new.business_id) then new.source := 'shop'; new.approved := true;
    else new.source := 'customer'; new.approved := false;
    end if;
  else
    new.source := old.source; new.business_id := old.business_id; new.created_by := old.created_by;
  end if;
  return new;
end;
$$;
drop trigger if exists emergency_places_check on public.emergency_places;
create trigger emergency_places_check before insert or update on public.emergency_places for each row execute function public.emergency_place_check();

-- ---------------------------------------------------------------------
-- Shop videos: YouTube link or uploaded file (bucket shop-videos, <business id>/video/<uuid>.mp4)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shop-videos', 'shop-videos', false, 52428800, array['video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.shop_videos (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 120),
  youtube_id text check (youtube_id is null or youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  path text unique check (path is null or (public.photo_business(path) = business_id and split_part(path, '/', 2) = 'video')),
  mime text check (mime is null or mime in ('video/mp4', 'video/webm', 'video/quicktime')),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((youtube_id is null) <> (path is null)),
  check ((path is null) = (mime is null))
);
create index if not exists shop_videos_business_idx on public.shop_videos (business_id, created_at desc);
create index if not exists shop_videos_created_by_idx on public.shop_videos (created_by);

-- ---------------------------------------------------------------------
-- Row Level Security and grants
-- ---------------------------------------------------------------------
alter table public.circle_members enable row level security;
alter table public.customer_files enable row level security;
alter table public.circle_orders enable row level security;
alter table public.emergency_places enable row level security;
alter table public.shop_videos enable row level security;

revoke all on public.circle_members, public.customer_files, public.circle_orders, public.emergency_places, public.shop_videos from anon, authenticated;

-- circle_members: the customer sees and edits their own row; the shop sees its customers. Join via join_circle().
grant select, delete on public.circle_members to authenticated;
grant update (name, phone, account_type, profession) on public.circle_members to authenticated;
drop policy if exists circle_members_read on public.circle_members;
create policy circle_members_read on public.circle_members for select to authenticated
  using (user_id = (select auth.uid()) or public.is_member(business_id));
drop policy if exists circle_members_update on public.circle_members;
create policy circle_members_update on public.circle_members for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists circle_members_delete on public.circle_members;
create policy circle_members_delete on public.circle_members for delete to authenticated
  using (user_id = (select auth.uid()) or public.is_owner(business_id));

-- customer_files: only the customer.
grant select, delete on public.customer_files to authenticated;
grant insert (folder, title, path, mime, size_bytes) on public.customer_files to authenticated;
grant update (title) on public.customer_files to authenticated;
drop policy if exists customer_files_own on public.customer_files;
create policy customer_files_own on public.customer_files for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- circle_orders: the customer and the shop read; the customer inserts; status via set_order_status().
grant select on public.circle_orders to authenticated;
grant insert (business_id, note, photo_path, photo_mime, delivery, lat, lng, address) on public.circle_orders to authenticated;
drop policy if exists circle_orders_read on public.circle_orders;
create policy circle_orders_read on public.circle_orders for select to authenticated
  using (user_id = (select auth.uid()) or public.is_member(business_id));
drop policy if exists circle_orders_insert on public.circle_orders;
create policy circle_orders_insert on public.circle_orders for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_circle_member(business_id));

-- emergency_places
grant select, delete on public.emergency_places to authenticated;
grant insert (business_id, name, kind, phone, address, lat, lng, open_24h) on public.emergency_places to authenticated;
grant update (name, kind, phone, address, lat, lng, open_24h, approved) on public.emergency_places to authenticated;
drop policy if exists emergency_places_read on public.emergency_places;
create policy emergency_places_read on public.emergency_places for select to authenticated
  using (source = 'govt' or public.is_member(business_id) or created_by = (select auth.uid())
         or (approved and public.is_circle_member(business_id)));
drop policy if exists emergency_places_insert on public.emergency_places;
create policy emergency_places_insert on public.emergency_places for insert to authenticated
  with check (public.can_operate(business_id) or public.is_circle_member(business_id));
drop policy if exists emergency_places_update on public.emergency_places;
create policy emergency_places_update on public.emergency_places for update to authenticated
  using (public.can_operate(business_id)) with check (public.can_operate(business_id));
drop policy if exists emergency_places_delete on public.emergency_places;
create policy emergency_places_delete on public.emergency_places for delete to authenticated
  using (public.can_operate(business_id) or (created_by = (select auth.uid()) and not approved));

-- shop_videos
grant select, delete on public.shop_videos to authenticated;
grant insert (business_id, title, youtube_id, path, mime) on public.shop_videos to authenticated;
drop policy if exists shop_videos_read on public.shop_videos;
create policy shop_videos_read on public.shop_videos for select to authenticated
  using (public.is_member(business_id) or public.is_circle_member(business_id));
drop policy if exists shop_videos_insert on public.shop_videos;
create policy shop_videos_insert on public.shop_videos for insert to authenticated
  with check (public.can_operate(business_id));
drop policy if exists shop_videos_delete on public.shop_videos;
create policy shop_videos_delete on public.shop_videos for delete to authenticated
  using (public.is_owner(business_id));

-- Storage: circle-files
drop policy if exists circle_files_read on storage.objects;
create policy circle_files_read on storage.objects for select to authenticated
  using (bucket_id = 'circle-files' and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or exists (select 1 from public.circle_orders o where o.photo_path = name and public.is_member(o.business_id))));
drop policy if exists circle_files_insert on storage.objects;
create policy circle_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'circle-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists circle_files_delete on storage.objects;
create policy circle_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'circle-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Storage: shop-videos
drop policy if exists shop_videos_obj_read on storage.objects;
create policy shop_videos_obj_read on storage.objects for select to authenticated
  using (bucket_id = 'shop-videos' and (public.is_member(public.photo_business(name)) or public.is_circle_member(public.photo_business(name))));
drop policy if exists shop_videos_obj_insert on storage.objects;
create policy shop_videos_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'shop-videos' and public.can_operate(public.photo_business(name)) and (storage.foldername(name))[2] = 'video');
drop policy if exists shop_videos_obj_delete on storage.objects;
create policy shop_videos_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'shop-videos' and public.is_owner(public.photo_business(name)));

-- Functions: signed-in users only.
revoke execute on function public.set_shop_location(uuid, double precision, double precision, boolean) from public, anon;
revoke execute on function public.is_circle_member(uuid) from public, anon;
revoke execute on function public.circle_shop_ok(uuid) from public, anon;
revoke execute on function public.circle_shop(uuid) from public, anon;
revoke execute on function public.find_circle_shop(text) from public, anon;
revoke execute on function public.join_circle(uuid, text, text, text, text) from public, anon;
revoke execute on function public.my_circle_shops() from public, anon;
revoke execute on function public.set_order_status(uuid, text, text) from public, anon;
revoke execute on function public.circle_stock_search(uuid, text) from public, anon;
revoke execute on function public.circle_request_medicine(uuid, uuid, text, integer) from public, anon;
revoke execute on function public.circle_order_check() from public, anon, authenticated;
revoke execute on function public.emergency_place_check() from public, anon, authenticated;
grant execute on function public.set_shop_location(uuid, double precision, double precision, boolean) to authenticated;
grant execute on function public.is_circle_member(uuid) to authenticated;
grant execute on function public.circle_shop_ok(uuid) to authenticated;
grant execute on function public.circle_shop(uuid) to authenticated;
grant execute on function public.find_circle_shop(text) to authenticated;
grant execute on function public.join_circle(uuid, text, text, text, text) to authenticated;
grant execute on function public.my_circle_shops() to authenticated;
grant execute on function public.set_order_status(uuid, text, text) to authenticated;
grant execute on function public.circle_stock_search(uuid, text) to authenticated;
grant execute on function public.circle_request_medicine(uuid, uuid, text, integer) to authenticated;
