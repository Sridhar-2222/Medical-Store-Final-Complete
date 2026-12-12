-- =====================================================================
-- Bharose: prescription and purchase-bill photos.
-- Applied after supabase-bharose-books.sql. Safe to run more than once.
--
--  * Private storage bucket "shop-photos"; files live under <business_id>/...
--  * shop_photos: one row per file (kind prescription | purchase_bill),
--    optional patient link, and the medicine lines the reader found
--    (ai_items: medicine names and doses only, never patient details).
--  * Members of the shop can see; members of an operating shop can add;
--    only the owner can delete.
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shop-photos', 'shop-photos', false, 4194304, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- The shop a storage path belongs to (first folder), or null.
create or replace function public.photo_business(p_name text)
returns uuid language sql immutable set search_path = ''
as $$
  select case when split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then split_part(p_name, '/', 1)::uuid end
$$;

create table if not exists public.shop_photos (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  kind text not null check (kind in ('prescription', 'purchase_bill')),
  customer_id uuid references public.customers (id) on delete set null,
  path text not null unique check (char_length(path) <= 200),
  mime text not null check (mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size_bytes integer not null check (size_bytes between 1 and 4194304),
  note text check (note is null or char_length(note) <= 120),
  ai_items jsonb,
  ai_read_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  check (public.photo_business(path) = business_id)
);
create index if not exists shop_photos_business_idx on public.shop_photos (business_id, kind, created_at desc);
create index if not exists shop_photos_customer_idx on public.shop_photos (customer_id);
create index if not exists shop_photos_created_by_idx on public.shop_photos (created_by);

create or replace function public.shop_photo_check()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.customer_id is not null
     and not exists (select 1 from public.customers c where c.id = new.customer_id and c.business_id = new.business_id) then
    raise exception 'Customer is not in this business' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke execute on function public.shop_photo_check() from public, anon, authenticated;
drop trigger if exists shop_photos_party on public.shop_photos;
create trigger shop_photos_party before insert or update on public.shop_photos for each row execute function public.shop_photo_check();

alter table public.shop_photos enable row level security;
drop policy if exists shop_photos_read on public.shop_photos;
create policy shop_photos_read on public.shop_photos for select to authenticated using (public.is_member(business_id));
drop policy if exists shop_photos_insert on public.shop_photos;
create policy shop_photos_insert on public.shop_photos for insert to authenticated with check (public.can_operate(business_id));
drop policy if exists shop_photos_update on public.shop_photos;
create policy shop_photos_update on public.shop_photos for update to authenticated using (public.can_operate(business_id)) with check (public.can_operate(business_id));
drop policy if exists shop_photos_delete on public.shop_photos;
create policy shop_photos_delete on public.shop_photos for delete to authenticated using (public.is_owner(business_id));

revoke all on public.shop_photos from anon, authenticated;
grant select, delete on public.shop_photos to authenticated;
grant insert (business_id, kind, customer_id, path, mime, size_bytes, note) on public.shop_photos to authenticated;
grant update (customer_id, note, ai_items, ai_read_at) on public.shop_photos to authenticated;
grant all on public.shop_photos to service_role;

-- Storage: same rules on the files themselves.
drop policy if exists shop_photos_obj_read on storage.objects;
create policy shop_photos_obj_read on storage.objects for select to authenticated
  using (bucket_id = 'shop-photos' and public.is_member(public.photo_business(name)));
drop policy if exists shop_photos_obj_insert on storage.objects;
create policy shop_photos_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'shop-photos' and public.can_operate(public.photo_business(name)));
drop policy if exists shop_photos_obj_delete on storage.objects;
create policy shop_photos_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'shop-photos' and public.is_owner(public.photo_business(name)));
