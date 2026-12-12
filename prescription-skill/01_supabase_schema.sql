-- =====================================================================
-- 01_supabase_schema.sql
-- Prescription-to-SKU Extraction Skill — database layer
--
-- Run once in Supabase Dashboard -> SQL Editor -> New query -> Run.
-- The script is idempotent: running it again is safe.
--
-- Creates:
--   * pg_trgm extension (trigram similarity)
--   * public.normalize_drug_text()      text normaliser shared by index + RPC
--   * public.medicine_master            catalog with GIN trigram indexes + 10 seed SKUs
--   * public.prescription_corrections   pharmacist correction log (learning loop)
--   * public.match_medicine_sku()       deterministic validation gate RPC
--   * public.search_medicine_sku()      instant search RPC for manual selection
--   * Row Level Security + grants (signed-in users only)
-- =====================================================================

create extension if not exists pg_trgm with schema extensions;
create extension if not exists pgcrypto with schema extensions;

set search_path = public, extensions;

-- ---------------------------------------------------------------------
-- 1. Normaliser
--    Lower-cases, removes units glued to numbers (650mg -> 650),
--    removes dosage-form words (Tab, Cap, Syp ...), turns punctuation
--    into spaces (Pan-D -> pan d) and collapses whitespace.
--    The SAME function feeds the stored columns and the RPC input, so
--    catalog text and AI text are always compared like-for-like.
-- ---------------------------------------------------------------------
create or replace function public.normalize_drug_text(input text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select pg_catalog.btrim(
    pg_catalog.regexp_replace(
      pg_catalog.regexp_replace(
        pg_catalog.regexp_replace(
          pg_catalog.regexp_replace(
            pg_catalog.lower(coalesce(input, '')),
            '([0-9])\s*(mg|mcg|gm|g|ml|iu|units?)\M', '\1', 'g'),
          '\m(tab|tabs|tablet|tablets|cap|caps|capsule|capsules|syp|syr|syrup|susp|suspension|inj|injection|oint|ointment|cream|gel|drop|drops|gtt|lotion)\M', ' ', 'g'),
        '[^a-z0-9]+', ' ', 'g'),
      '\s+', ' ', 'g')
  );
$$;

-- ---------------------------------------------------------------------
-- 2. Catalog
-- ---------------------------------------------------------------------
create table if not exists public.medicine_master (
  id               uuid primary key default gen_random_uuid(),
  brand_name       text not null check (char_length(brand_name) between 1 and 120),
  salt_composition text not null check (char_length(salt_composition) between 1 and 300),
  dosage_form      text not null check (dosage_form in ('Tab','Cap','Syp','Inj','Oint','Drops','Other')),
  pack_size        integer not null check (pack_size > 0),
  pack_label       text not null,
  mrp              numeric(10,2) not null check (mrp >= 0),
  is_active        boolean not null default true,
  brand_norm       text generated always as (public.normalize_drug_text(brand_name)) stored,
  salt_norm        text generated always as (public.normalize_drug_text(salt_composition)) stored,
  created_at       timestamptz not null default now(),
  constraint medicine_master_brand_pack_key unique (brand_name, pack_size)
);

comment on column public.medicine_master.pack_size is
  'Tab/Cap: tablets or capsules per strip. Syp/Drops: ml per bottle. Oint: grams per tube. Inj: vials/ampoules per pack.';

create index if not exists medicine_master_brand_norm_trgm
  on public.medicine_master using gin (brand_norm gin_trgm_ops);
create index if not exists medicine_master_salt_norm_trgm
  on public.medicine_master using gin (salt_norm gin_trgm_ops);

-- Seed: 10 common Indian retail SKUs. MRPs are indicative — update them
-- from your distributor price list before going live.
insert into public.medicine_master (brand_name, salt_composition, dosage_form, pack_size, pack_label, mrp) values
  ('Augmentin 625 Duo', 'Amoxycillin 500mg + Clavulanic Acid 125mg',                 'Tab', 10,  'Strip of 10 tablets',   223.43),
  ('Moxikind-CV 625',   'Amoxycillin 500mg + Clavulanic Acid 125mg',                 'Tab', 10,  'Strip of 10 tablets',   182.90),
  ('Pan-D',             'Pantoprazole 40mg + Domperidone 30mg',                      'Cap', 15,  'Strip of 15 capsules',  228.00),
  ('Pan 40',            'Pantoprazole 40mg',                                         'Tab', 15,  'Strip of 15 tablets',   155.00),
  ('Dolo 650',          'Paracetamol 650mg',                                         'Tab', 15,  'Strip of 15 tablets',    33.60),
  ('Telma 40',          'Telmisartan 40mg',                                          'Tab', 30,  'Strip of 30 tablets',   238.00),
  ('Azithral 500',      'Azithromycin 500mg',                                        'Tab', 5,   'Strip of 5 tablets',    119.50),
  ('Montair LC',        'Montelukast 10mg + Levocetirizine 5mg',                     'Tab', 10,  'Strip of 10 tablets',   241.00),
  ('Ascoril LS',        'Ambroxol 30mg + Levosalbutamol 1mg + Guaiphenesin 50mg per 5ml', 'Syp', 100, 'Bottle of 100 ml', 118.00),
  ('Shelcal 500',       'Calcium Carbonate 1250mg + Vitamin D3 250IU',               'Tab', 15,  'Strip of 15 tablets',   126.00)
on conflict (brand_name, pack_size) do nothing;

-- ---------------------------------------------------------------------
-- 3. Correction log (continuous learning loop)
--    pharmacy_id = the signed-in pharmacy account (auth.uid()).
-- ---------------------------------------------------------------------
create table if not exists public.prescription_corrections (
  id               uuid primary key default gen_random_uuid(),
  pharmacy_id      uuid not null default auth.uid(),
  raw_ai_text      text not null check (char_length(raw_ai_text) between 1 and 200),
  confirmed_sku_id uuid not null references public.medicine_master(id) on delete restrict,
  suggested_sku_id uuid references public.medicine_master(id) on delete set null,
  match_status     text check (match_status in ('auto_matched','needs_review','manual_required')),
  created_at       timestamptz not null default now()
);

create index if not exists prescription_corrections_pharmacy_created_idx
  on public.prescription_corrections (pharmacy_id, created_at desc);
create index if not exists prescription_corrections_confirmed_sku_idx
  on public.prescription_corrections (confirmed_sku_id);
create index if not exists prescription_corrections_suggested_sku_idx
  on public.prescription_corrections (suggested_sku_id);

-- ---------------------------------------------------------------------
-- 4. Validation gate RPC
--    match_medicine_sku(drug_name, strength, match_limit)
--    Scores every active SKU with pg_trgm similarity() against BOTH
--    "name" and "name + strength", on brand and salt, keeps the best.
--    Returns up to match_limit rows (1..10), best first.
--    match_source = 'salt' means the doctor wrote a generic name: the
--    Edge Function never auto-selects a brand for it.
-- ---------------------------------------------------------------------
drop function if exists public.match_medicine_sku(text, text, integer);
create function public.match_medicine_sku(
  drug_name   text,
  strength    text    default null,
  match_limit integer default 3
)
returns table (
  sku_id           uuid,
  brand_name       text,
  salt_composition text,
  dosage_form      text,
  pack_size        integer,
  pack_label       text,
  mrp              numeric,
  similarity_score real,
  match_source     text
)
language sql
stable
security invoker
set search_path = public, extensions, pg_catalog
set pg_trgm.similarity_threshold = '0.3'
as $$
  with q as (
    select public.normalize_drug_text(drug_name)                        as t1,
           public.normalize_drug_text(concat_ws(' ', drug_name, strength)) as t2
  ),
  scored as (
    select m.*,
           greatest(similarity(m.brand_norm, q.t1), similarity(m.brand_norm, q.t2)) as b_score,
           greatest(similarity(m.salt_norm,  q.t1), similarity(m.salt_norm,  q.t2)) as s_score
    from public.medicine_master m
    cross join q
    where m.is_active
      and char_length(q.t1) >= 2
      and (m.brand_norm % q.t1 or m.brand_norm % q.t2
           or m.salt_norm % q.t1 or m.salt_norm % q.t2)
  )
  select s.id,
         s.brand_name,
         s.salt_composition,
         s.dosage_form,
         s.pack_size,
         s.pack_label,
         s.mrp,
         round(greatest(s.b_score, s.s_score)::numeric, 4)::real,
         case when s.b_score >= s.s_score then 'brand' else 'salt' end
  from scored s
  order by greatest(s.b_score, s.s_score) desc, s.b_score desc, s.brand_name
  limit least(greatest(coalesce(match_limit, 3), 1), 10);
$$;

-- ---------------------------------------------------------------------
-- 5. Instant search RPC (manual selection / "Change" on a card)
--    Prefix + substring + word-similarity search on brand and salt.
-- ---------------------------------------------------------------------
drop function if exists public.search_medicine_sku(text, integer);
create function public.search_medicine_sku(
  search_text  text,
  result_limit integer default 8
)
returns table (
  sku_id           uuid,
  brand_name       text,
  salt_composition text,
  dosage_form      text,
  pack_size        integer,
  pack_label       text,
  mrp              numeric,
  similarity_score real,
  match_source     text
)
language sql
stable
security invoker
set search_path = public, extensions, pg_catalog
set pg_trgm.word_similarity_threshold = '0.4'
as $$
  with q as (select public.normalize_drug_text(search_text) as t),
  scored as (
    select m.*,
           word_similarity(q.t, m.brand_norm) as b_score,
           word_similarity(q.t, m.salt_norm)  as s_score,
           (m.brand_norm like q.t || '%')     as is_prefix
    from public.medicine_master m
    cross join q
    where m.is_active
      and char_length(q.t) >= 2
      and (m.brand_norm like '%' || q.t || '%'
           or m.salt_norm like '%' || q.t || '%'
           or q.t <% m.brand_norm
           or q.t <% m.salt_norm)
  )
  select s.id,
         s.brand_name,
         s.salt_composition,
         s.dosage_form,
         s.pack_size,
         s.pack_label,
         s.mrp,
         round(greatest(s.b_score, s.s_score)::numeric, 4)::real,
         case when s.b_score >= s.s_score then 'brand' else 'salt' end
  from scored s
  order by s.is_prefix desc, greatest(s.b_score, s.s_score) desc, s.brand_name
  limit least(greatest(coalesce(result_limit, 8), 1), 25);
$$;

-- ---------------------------------------------------------------------
-- 6. Security: Row Level Security + least-privilege grants
-- ---------------------------------------------------------------------
alter table public.medicine_master          enable row level security;
alter table public.prescription_corrections enable row level security;

drop policy if exists "medicine_master_select_authenticated" on public.medicine_master;
create policy "medicine_master_select_authenticated"
  on public.medicine_master for select
  to authenticated
  using (is_active);

drop policy if exists "corrections_insert_own" on public.prescription_corrections;
create policy "corrections_insert_own"
  on public.prescription_corrections for insert
  to authenticated
  with check (pharmacy_id = (select auth.uid()));

drop policy if exists "corrections_select_own" on public.prescription_corrections;
create policy "corrections_select_own"
  on public.prescription_corrections for select
  to authenticated
  using (pharmacy_id = (select auth.uid()));

revoke all on public.medicine_master          from anon;
revoke all on public.prescription_corrections from anon;
grant select         on public.medicine_master          to authenticated;
grant select, insert on public.prescription_corrections to authenticated;

revoke execute on function public.match_medicine_sku(text, text, integer)  from public, anon;
revoke execute on function public.search_medicine_sku(text, integer)       from public, anon;
grant  execute on function public.match_medicine_sku(text, text, integer)  to authenticated, service_role;
grant  execute on function public.search_medicine_sku(text, integer)       to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 7. Smoke test (read-only). Expected: Dolo 650 at 1.0 / brand.
-- ---------------------------------------------------------------------
select brand_name, similarity_score, match_source
from public.match_medicine_sku('Dolo', '650 mg', 3);
