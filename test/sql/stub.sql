-- A small stand-in for the parts of the Supabase database the distributor files need.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated;
-- Supabase gives new tables and functions to these roles by default.
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
create table public.businesses (
  id uuid primary key default gen_random_uuid(), business_type text not null, trade_name text not null,
  phone text not null, address text not null default 'x', status text not null default 'trial',
  trial_ends_at timestamptz default now() + interval '100 days');
create table public.business_members (business_id uuid, user_id uuid, role text, active boolean default true, primary key (business_id, user_id));
alter table public.businesses enable row level security;
alter table public.business_members enable row level security;
create function public.is_member(p_business uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.business_members m where m.business_id = p_business and m.user_id = (select auth.uid()) and m.active) $$;
create function public.is_owner(p_business uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.business_members m where m.business_id = p_business and m.user_id = (select auth.uid()) and m.active and m.role = 'owner') $$;
create function public.can_operate(p_business uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.business_members m join public.businesses p on p.id = m.business_id
    where m.business_id = p_business and m.user_id = (select auth.uid()) and m.active
      and (p.status = 'approved' or (p.status = 'trial' and p.trial_ends_at > now()))) $$;
