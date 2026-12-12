-- =====================================================================
-- Bharose: stock & sales summary (works with or without billing)
-- Applied after supabase-bharose-stock-alerts.sql. Safe to run more than once.
--
--   Opening stock + Purchases - Closing stock = Sales (what went out)
--
-- Everything comes from stock_ledger, so a chemist who only enters purchases
-- and corrects stock counts still gets sales. Dates are shop days (IST).
-- Per medicine, for the period p_from .. p_to (both included):
--   opening_units, purchased_units, closing_units, sold_units (= opening + purchased - closing)
--   billed_units  (part of sold that was billed in the app)
--   values in rupees at purchase cost and at MRP
--   sold_90d_units: sales in the 90 days up to p_to (for the projection)
-- Runs with the caller's rights: Row Level Security keeps it to their own shop.
-- =====================================================================

create or replace function public.stock_sales_summary(p_business uuid, p_from date, p_to date)
returns table (
  sku_id uuid, brand_name text, pack_size int, category text,
  opening_units int, purchased_units int, closing_units int, sold_units int, billed_units int,
  purchased_cost_paise bigint, sold_mrp_paise bigint, sold_cost_paise bigint,
  closing_cost_paise bigint, closing_mrp_paise bigint, sold_90d_units int)
language sql
stable
security invoker
set search_path = ''
as $$
  with bounds as (
    select (p_from::timestamp at time zone 'Asia/Kolkata') as t_from,
           ((p_to + 1)::timestamp at time zone 'Asia/Kolkata') as t_to,
           ((p_to - 89)::timestamp at time zone 'Asia/Kolkata') as t_90
  ), per_batch as (
    select sb.id, sb.sku_id, sb.mrp_paise, coalesce(sb.cost_paise, 0) as cost_paise, m.pack_size,
           coalesce(sum(l.change_units) filter (where l.created_at < bd.t_from), 0) as opening,
           coalesce(sum(l.change_units) filter (where l.created_at >= bd.t_from and l.created_at < bd.t_to
                                                 and l.reason = 'purchase'), 0) as purchased,
           coalesce(sum(l.change_units) filter (where l.created_at < bd.t_to), 0) as closing,
           coalesce(-sum(l.change_units) filter (where l.created_at >= bd.t_from and l.created_at < bd.t_to
                                                  and l.sales_bill_id is not null), 0) as billed,
           coalesce(sum(l.change_units) filter (where l.created_at < bd.t_90), 0) as opening_90,
           coalesce(sum(l.change_units) filter (where l.created_at >= bd.t_90 and l.created_at < bd.t_to
                                                 and l.reason = 'purchase'), 0) as purchased_90
      from public.stock_batches sb
      join public.medicine_master m on m.id = sb.sku_id
      cross join bounds bd
      left join public.stock_ledger l on l.batch_id = sb.id and l.business_id = sb.business_id
     where sb.business_id = p_business
     group by sb.id, sb.sku_id, sb.mrp_paise, sb.cost_paise, m.pack_size
  )
  select pb.sku_id, m.brand_name, m.pack_size, m.category,
         sum(pb.opening)::int, sum(pb.purchased)::int, sum(pb.closing)::int,
         sum(pb.opening + pb.purchased - pb.closing)::int,
         sum(pb.billed)::int,
         sum(round(pb.purchased::numeric * pb.cost_paise / pb.pack_size))::bigint,
         sum(round((pb.opening + pb.purchased - pb.closing)::numeric * pb.mrp_paise / pb.pack_size))::bigint,
         sum(round((pb.opening + pb.purchased - pb.closing)::numeric * pb.cost_paise / pb.pack_size))::bigint,
         sum(round(pb.closing::numeric * pb.cost_paise / pb.pack_size))::bigint,
         sum(round(pb.closing::numeric * pb.mrp_paise / pb.pack_size))::bigint,
         sum(pb.opening_90 + pb.purchased_90 - pb.closing)::int
    from per_batch pb
    join public.medicine_master m on m.id = pb.sku_id
   group by pb.sku_id, m.brand_name, m.pack_size, m.category
  having sum(pb.opening) <> 0 or sum(pb.purchased) <> 0 or sum(pb.closing) <> 0 or sum(pb.opening_90 + pb.purchased_90 - pb.closing) <> 0
$$;

revoke execute on function public.stock_sales_summary(uuid, date, date) from public, anon;
grant execute on function public.stock_sales_summary(uuid, date, date) to authenticated;
