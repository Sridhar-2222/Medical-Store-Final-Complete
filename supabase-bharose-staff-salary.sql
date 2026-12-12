-- =====================================================================
-- Bharose: staff attendance + simple salary
-- Applied after supabase-bharose-stock-alerts.sql. Safe to run more than once.
--
-- Attendance is kept in the shop's register book (or another system) and
-- entered here once a month per staff member:
--   per-day salary = monthly salary / working days
--   earned         = monthly salary x (present days + paid leave) / working days
--   net pay        = earned + additions (bonus, overtime) - deductions (advance)
-- Salaries are private: only the owner can see or change these tables.
-- The same formula lives in lib/salary.js (preview in the app, tests).
-- =====================================================================

create table if not exists public.staff (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  phone text check (phone is null or phone ~ '^[6-9][0-9]{9}$'),
  role_title text check (role_title is null or char_length(role_title) <= 40),
  monthly_salary_paise integer not null check (monthly_salary_paise between 0 and 100000000),
  joined_on date,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists staff_business_idx on public.staff (business_id, active);

create table if not exists public.salary_months (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  staff_id uuid not null references public.staff (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  -- the salary that applied this month (a later raise does not change old months)
  monthly_salary_paise integer not null check (monthly_salary_paise between 0 and 100000000),
  working_days numeric(4,1) not null check (working_days > 0 and working_days <= 31),
  present_days numeric(4,1) not null check (present_days >= 0 and present_days <= 31 and present_days * 2 = round(present_days * 2)),
  paid_leave_days numeric(4,1) not null default 0 check (paid_leave_days >= 0 and paid_leave_days * 2 = round(paid_leave_days * 2)),
  additions_paise integer not null default 0 check (additions_paise between 0 and 100000000),
  deductions_paise integer not null default 0 check (deductions_paise between 0 and 100000000),
  source text not null default 'register' check (source in ('register', 'other_system', 'manual')),
  note text check (note is null or char_length(note) <= 200),
  per_day_paise integer generated always as (round(monthly_salary_paise / working_days)::int) stored,
  earned_paise integer generated always as
    (round(monthly_salary_paise * least(present_days + paid_leave_days, working_days) / working_days)::int) stored,
  net_paise integer generated always as
    (round(monthly_salary_paise * least(present_days + paid_leave_days, working_days) / working_days)::int
      + additions_paise - deductions_paise) stored,
  paid_on date,
  payment_mode text check (payment_mode is null or payment_mode in ('cash', 'upi', 'bank')),
  updated_at timestamptz not null default now(),
  unique (staff_id, month)
);
create index if not exists salary_months_business_idx on public.salary_months (business_id, month);

-- The staff member must belong to the same shop.
create or replace function public.salary_month_check()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.staff s where s.id = new.staff_id and s.business_id = new.business_id) then
    raise exception 'Staff member is not in this business' using errcode = '22023';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists salary_month_check on public.salary_months;
create trigger salary_month_check before insert or update on public.salary_months
  for each row execute function public.salary_month_check();
revoke execute on function public.salary_month_check() from public, anon, authenticated;

alter table public.staff enable row level security;
alter table public.salary_months enable row level security;

drop policy if exists staff_owner on public.staff;
create policy staff_owner on public.staff for all to authenticated
  using (public.is_owner(business_id)) with check (public.is_owner(business_id));
drop policy if exists salary_owner on public.salary_months;
create policy salary_owner on public.salary_months for all to authenticated
  using (public.is_owner(business_id)) with check (public.is_owner(business_id));

revoke all on public.staff, public.salary_months from anon, authenticated;
grant select, delete on public.staff, public.salary_months to authenticated;
grant insert (business_id, name, phone, role_title, monthly_salary_paise, joined_on, active) on public.staff to authenticated;
grant update (name, phone, role_title, monthly_salary_paise, joined_on, active) on public.staff to authenticated;
grant insert (business_id, staff_id, month, monthly_salary_paise, working_days, present_days, paid_leave_days,
              additions_paise, deductions_paise, source, note, paid_on, payment_mode) on public.salary_months to authenticated;
grant update (monthly_salary_paise, working_days, present_days, paid_leave_days, additions_paise, deductions_paise,
              source, note, paid_on, payment_mode) on public.salary_months to authenticated;
grant all on public.staff, public.salary_months to service_role;
