-- =====================================================================
-- Bharose: shop item aliases for file import (Marg ERP / ProfitMaker / distributor files).
-- NOT APPLIED. Needs the owner's approval before it runs on the live database.
-- Run after supabase-bharose-core-schema.sql (is_member, can_operate) and
-- prescription-skill/01_supabase_schema.sql (medicine_master). Safe to re-run.
--
-- When a pharmacist confirms "this line in my billing software's file is this catalog
-- medicine", the app remembers it for that shop only: alias_key is the file's item name +
-- pack, normalised (ErpFormats.aliasKey in lib/erpFormats.js), e.g. 'pantocidd|strip15'.
-- Until this table exists the app keeps the same map on the phone (localStorage).
-- =====================================================================

create table if not exists public.shop_item_aliases (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.businesses(id) on delete cascade,
  alias_key    text not null check (char_length(alias_key) between 2 and 200),
  sku_id       uuid not null references public.medicine_master(id) on delete cascade,
  source       text not null default 'generic_distributor'
               check (source in ('marg_erp', 'profitmaker', 'generic_distributor', 'bharose')),
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (business_id, alias_key)
);
create index if not exists shop_item_aliases_sku_idx on public.shop_item_aliases (sku_id);

alter table public.shop_item_aliases enable row level security;

-- The shop's own team reads its aliases; people who can operate the shop write them.
drop policy if exists sia_read on public.shop_item_aliases;
create policy sia_read on public.shop_item_aliases for select
  using (public.is_member(business_id));

drop policy if exists sia_insert on public.shop_item_aliases;
create policy sia_insert on public.shop_item_aliases for insert
  with check (public.can_operate(business_id));

drop policy if exists sia_update on public.shop_item_aliases;
create policy sia_update on public.shop_item_aliases for update
  using (public.can_operate(business_id)) with check (public.can_operate(business_id));

drop policy if exists sia_delete on public.shop_item_aliases;
create policy sia_delete on public.shop_item_aliases for delete
  using (public.can_operate(business_id));

-- updated_at on change (upsert from the app)
create or replace function public.shop_item_aliases_touch()
returns trigger language plpgsql set search_path = public, pg_catalog as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists shop_item_aliases_touch on public.shop_item_aliases;
create trigger shop_item_aliases_touch before update on public.shop_item_aliases
  for each row execute function public.shop_item_aliases_touch();

-- Column-level grants: created_by / created_at / updated_at are set by the database only
-- (a table-wide grant followed by a column revoke would not restrict anything).
revoke all on public.shop_item_aliases from anon, authenticated;
grant select, delete on public.shop_item_aliases to authenticated;
grant insert (business_id, alias_key, sku_id, source) on public.shop_item_aliases to authenticated;
grant update (business_id, alias_key, sku_id, source) on public.shop_item_aliases to authenticated;
