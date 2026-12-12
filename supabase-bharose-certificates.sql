-- =====================================================================
-- Bharose: shop certificates (GST, drug licence 20B, 21B) as photos / PDFs.
-- Applied after supabase-bharose-photos.sql. Safe to run more than once.
--
--  * shop_photos.kind gains 'certificate' with doc_type gst | dl20 | dl21.
--  * Files live under <business_id>/certificate/... in the private bucket.
--  * The owner can add certificates even before the shop is approved
--    (registration); the help desk can see certificates only, to verify.
-- =====================================================================

alter table public.shop_photos drop constraint if exists shop_photos_kind_check;
alter table public.shop_photos add constraint shop_photos_kind_check check (kind in ('prescription', 'purchase_bill', 'certificate'));
alter table public.shop_photos add column if not exists doc_type text;
alter table public.shop_photos drop constraint if exists shop_photos_doc_type_check;
alter table public.shop_photos add constraint shop_photos_doc_type_check check (
  (kind = 'certificate' and doc_type in ('gst', 'dl20', 'dl21')) or (kind <> 'certificate' and doc_type is null));
-- the folder after the shop id must be the kind
alter table public.shop_photos drop constraint if exists shop_photos_folder_check;
alter table public.shop_photos add constraint shop_photos_folder_check check (split_part(path, '/', 2) = kind);

drop policy if exists shop_photos_read on public.shop_photos;
create policy shop_photos_read on public.shop_photos for select to authenticated
  using (public.is_member(business_id) or (kind = 'certificate' and public.is_helpdesk()));
drop policy if exists shop_photos_insert on public.shop_photos;
create policy shop_photos_insert on public.shop_photos for insert to authenticated
  with check (public.can_operate(business_id) or (kind = 'certificate' and public.is_owner(business_id)));

grant insert (doc_type) on public.shop_photos to authenticated;

drop policy if exists shop_photos_obj_read on storage.objects;
create policy shop_photos_obj_read on storage.objects for select to authenticated
  using (bucket_id = 'shop-photos' and (public.is_member(public.photo_business(name))
         or (split_part(name, '/', 2) = 'certificate' and public.is_helpdesk())));
drop policy if exists shop_photos_obj_insert on storage.objects;
create policy shop_photos_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'shop-photos' and (public.can_operate(public.photo_business(name))
              or (split_part(name, '/', 2) = 'certificate' and public.is_owner(public.photo_business(name)))));

-- What the AI found on a certificate. Written only by the verify-certificate
-- function (service role); shop users can read it but never write it.
alter table public.shop_photos add column if not exists ai_check jsonb;
revoke update (ai_check) on public.shop_photos from authenticated;

-- Approve a shop when its certificates passed the AI check.
--  pharmacy / distributor: drug licence 20B passed, and GST passed if a GSTIN is given.
--  other shops: GST passed.
create or replace function public.ai_review_business(p_business uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  b public.businesses%rowtype;
  ok_gst boolean;
  ok_dl20 boolean;
begin
  select * into b from public.businesses where id = p_business for update;
  if not found then return null; end if;
  if b.status not in ('trial', 'pending') then return b.status; end if;
  select exists (select 1 from public.shop_photos p where p.business_id = p_business and p.kind = 'certificate'
                  and p.doc_type = 'gst' and (p.ai_check ->> 'ok')::boolean) into ok_gst;
  select exists (select 1 from public.shop_photos p where p.business_id = p_business and p.kind = 'certificate'
                  and p.doc_type = 'dl20' and (p.ai_check ->> 'ok')::boolean) into ok_dl20;
  if (b.business_type in ('pharmacy', 'distributor') and ok_dl20 and (b.gstin is null or ok_gst))
     or (b.business_type not in ('pharmacy', 'distributor') and b.gstin is not null and ok_gst) then
    update public.businesses set status = 'approved', status_reason = 'AI verified certificates' where id = p_business;
    return 'approved';
  end if;
  return b.status;
end;
$$;
revoke execute on function public.ai_review_business(uuid) from public, anon, authenticated;
grant execute on function public.ai_review_business(uuid) to service_role;
