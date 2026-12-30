\set ON_ERROR_STOP on
-- d1, d2: distributors. c1, c2: chemist shops. u1..u4 own them; u5 is staff at d1; u6 has no shop.
insert into public.businesses (id, business_type, trade_name, phone) values
 ('d1000000-0000-4000-8000-000000000001', 'distributor', 'Sample Agencies', '9000000001'),
 ('d2000000-0000-4000-8000-000000000002', 'distributor', 'Other Agencies', '9000000002'),
 ('c1000000-0000-4000-8000-000000000001', 'pharmacy', 'Sample Medicals', '9000000003'),
 ('c2000000-0000-4000-8000-000000000002', 'pharmacy', 'Second Medicals', '9000000004');
insert into public.business_members (business_id, user_id, role) values
 ('d1000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'owner'),
 ('d2000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002', 'owner'),
 ('c1000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000003', 'owner'),
 ('c2000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000004', 'owner'),
 ('d1000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000005', 'staff');

create schema t;
grant usage on schema t to anon, authenticated;
create table t.v (k text primary key, v text);
grant all on t.v to anon, authenticated;
create function t.ok(cond boolean, what text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FAILED: %', what; end if; raise notice 'ok  %', what; end $$;
-- Runs sql as the current role and expects this error text.
create function t.fails(q text, want text, what text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm not like '%' || want || '%' then raise exception 'FAILED: % (got: %)', what, sqlerrm; end if;
    raise notice 'ok  %', what; return;
  end;
  raise exception 'FAILED: % (no error)', what;
end $$;
create function t.g(key text) returns text language sql as $$ select v from t.v where k = key $$;
create function t.line(j jsonb, nm text) returns jsonb language sql as $$ select x from jsonb_array_elements(j->'items') x where x->>1 = nm $$;
create function t.items(variadic p text[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('k', split_part(x, ':', 1), 'qty', split_part(x, ':', 2)::int)) from unnest(p) x $$;

-- Distributor 1 publishes a list and gets a QR.
set role authenticated;
set test.uid = '00000000-0000-4000-8000-000000000001';
select public.distributor_publish('d1000000-0000-4000-8000-000000000001', current_date, 'csv', 'a.csv', '[
 {"name":"Cotton roll","pack":"100 g","batch":"A","qty":5,"availability":"in","rate_paise":4200,"sku_key":"1"},
 {"name":"Cotton roll","pack":"100 g","batch":"B","qty":0,"availability":"out","rate_paise":9900,"sku_key":"2"},
 {"name":"Cotton roll","pack":"100 g","batch":"C","qty":2,"availability":"low","rate_paise":4300,"sku_key":"3"},
 {"name":"Face mask","pack":"50","qty":0,"availability":"out","rate_paise":12000,"sku_key":"4"},
 {"name":"Hot water bag","availability":"unknown","sku_key":"5"},
 {"name":"Walking stick","qty":9,"availability":"in","rate_paise":26000,"sku_key":"6"}]');
insert into t.v select 'code', public.menu_my_qr('d1000000-0000-4000-8000-000000000001')->>'code';
select t.ok(t.g('code') ~ '^[0-9a-f]{32}$', 'the QR code is 32 random characters');
select t.ok(public.menu_my_qr('d1000000-0000-4000-8000-000000000001')->>'code' = t.g('code'), 'the QR never changes');
select t.ok((public.menu_my_qr('d1000000-0000-4000-8000-000000000001')->>'show_prices')::boolean = false, 'prices start off');
set test.uid = '00000000-0000-4000-8000-000000000005';
select t.ok(public.menu_my_qr('d1000000-0000-4000-8000-000000000001')->>'code' = t.g('code'), 'staff see the same QR');
select t.fails($$select public.menu_set_prices('d1000000-0000-4000-8000-000000000001', true)$$, 'menu_not_distributor', 'staff cannot turn prices on');
set test.uid = '00000000-0000-4000-8000-000000000002';
select t.fails($$select public.menu_my_qr('d1000000-0000-4000-8000-000000000001')$$, 'menu_not_distributor', 'another distributor cannot read the QR page');
select t.fails($$select public.menu_set_prices('d1000000-0000-4000-8000-000000000001', true)$$, 'menu_not_distributor', 'another distributor cannot turn prices on');
select t.ok(public.menu_my_qr('d2000000-0000-4000-8000-000000000002')->>'code' <> t.g('code'), 'each distributor has its own QR');
set test.uid = '00000000-0000-4000-8000-000000000003';
select t.fails($$select public.menu_my_qr('c1000000-0000-4000-8000-000000000001')$$, 'menu_not_distributor', 'a chemist shop has no QR page');

-- Someone with only the QR (not signed in).
set role anon; set test.uid = '';
insert into t.v select 'open', public.menu_open(t.g('code'))::text;
select t.ok(jsonb_array_length(t.g('open')::jsonb->'items') = 4, 'QR only: one line per product');
select t.ok(t.line(t.g('open')::jsonb, 'Cotton roll')->>4 = 'in' and t.line(t.g('open')::jsonb, 'Face mask')->>4 = 'out' and t.line(t.g('open')::jsonb, 'Hot water bag')->>4 = 'unknown', 'QR only: In, Out, not stated');
select t.ok((select bool_and(jsonb_array_length(x) = 5) from jsonb_array_elements(t.g('open')::jsonb->'items') x)
  and (select array_agg(k order by k) from jsonb_object_keys(t.g('open')::jsonb) k) = array['as_of', 'items', 'name'], 'QR only: nothing more than name, date and lines');
select t.ok(t.g('open') !~ '4200|4300|26000|12000|90000000|d1000000', 'QR only: no price, phone number or id');
select t.ok(public.menu_open('00000000000000000000000000000000') is null and public.menu_open(null) is null and public.menu_open('%') is null, 'a changed code opens nothing');
select t.fails($$select public.menu_join(t.g('code'), 'c1000000-0000-4000-8000-000000000001')$$, 'permission denied', 'not signed in: no prices');
select t.fails($$select public.menu_send(t.g('code'), 'c1000000-0000-4000-8000-000000000001', '[]', null, gen_random_uuid())$$, 'permission denied', 'not signed in: no order');
select t.fails($$select public.menu_orders('d1000000-0000-4000-8000-000000000001')$$, 'permission denied', 'not signed in: no orders to read');
select t.fails($$select * from public.menu_lines('d1000000-0000-4000-8000-000000000001')$$, 'permission denied', 'not signed in: inside helper closed');
select t.fails($$select * from public.distributor_menus$$, 'permission denied', 'not signed in: table of codes closed');
select t.fails($$select * from public.distributor_orders$$, 'permission denied', 'not signed in: table of orders closed');
select t.fails($$select * from public.distributor_stock_items$$, 'permission denied', 'not signed in: stock table closed');

-- Chemist 1, prices off.
set role authenticated; set test.uid = '00000000-0000-4000-8000-000000000003';
select t.fails($$select * from public.menu_lines('d1000000-0000-4000-8000-000000000001')$$, 'permission denied', 'signed in: inside helper with rates closed');
select t.fails($$select * from public.distributor_menus$$, 'permission denied', 'signed in: table of codes closed');
select t.fails($$select * from public.distributor_orders$$, 'permission denied', 'signed in: table of orders closed');
select t.ok((select count(*) = 0 from public.distributor_stock_items), 'signed in chemist: stock table with rates shows nothing');
select t.ok(public.menu_join(t.g('code'), 'c1000000-0000-4000-8000-000000000001')->'prices' = 'null'::jsonb, 'signed in, prices off: no prices');
select t.fails($$select public.menu_join(t.g('code'), 'c2000000-0000-4000-8000-000000000002')$$, 'menu_not_chemist', 'cannot use another shop');
select t.ok(public.menu_mine('c1000000-0000-4000-8000-000000000001')->0->>'code' = t.g('code'), 'the distributor is kept for next time');
select t.fails($$select public.menu_mine('c2000000-0000-4000-8000-000000000002')$$, 'menu_not_chemist', 'cannot see another shop''s distributors');
insert into t.v select 'cot', t.line(t.g('open')::jsonb, 'Cotton roll')->>0;
insert into t.v select 'mask', t.line(t.g('open')::jsonb, 'Face mask')->>0;
insert into t.v select 'bag', t.line(t.g('open')::jsonb, 'Hot water bag')->>0;
insert into t.v select 'stick', t.line(t.g('open')::jsonb, 'Walking stick')->>0;
insert into t.v select 'o1', public.menu_send(t.g('code'), 'c1000000-0000-4000-8000-000000000001', t.items(t.g('cot') || ':3', t.g('bag') || ':1'), null, 'aaaaaaaa-0000-4000-8000-000000000001')->>'id';
select t.ok(public.menu_send(t.g('code'), 'c1000000-0000-4000-8000-000000000001', t.items(t.g('cot') || ':3', t.g('bag') || ':1'), null, 'aaaaaaaa-0000-4000-8000-000000000001')->>'id' = t.g('o1'), 'a second tap does not send twice');
select t.ok(public.menu_orders('c1000000-0000-4000-8000-000000000001')::text !~ '4200|4300' and jsonb_array_length(public.menu_orders('c1000000-0000-4000-8000-000000000001')) = 1, 'prices off: the chemist''s order shows no rate');
select t.ok(public.menu_orders('c1000000-0000-4000-8000-000000000001')->0->>'phone' is null, 'the chemist gets no distributor phone number');
select t.fails($$select public.menu_send(t.g('code'), 'c1000000-0000-4000-8000-000000000001', t.items(t.g('mask') || ':1'), null, gen_random_uuid())$$, 'menu_changed', 'an Out item cannot be ordered');
select t.fails($$select public.menu_send(t.g('code'), 'c1000000-0000-4000-8000-000000000001', t.items('feedfeedfeedfeed:1'), null, gen_random_uuid())$$, 'menu_changed', 'an unknown item cannot be ordered');
select t.fails($$select public.menu_send(t.g('code'), 'c1000000-0000-4000-8000-000000000001', t.items(t.g('cot') || ':0'), null, gen_random_uuid())$$, 'menu_bad_order', 'quantity 0 refused');
select t.fails($$select public.menu_send(t.g('code'), 'c1000000-0000-4000-8000-000000000001', t.items(t.g('cot') || ':1', t.g('cot') || ':2'), null, gen_random_uuid())$$, 'menu_bad_order', 'the same item twice refused');
select t.fails($$select public.menu_send(t.g('code'), 'c1000000-0000-4000-8000-000000000001', '[{"k":"x","qty":"1; drop"}]', null, gen_random_uuid())$$, 'menu_bad_order', 'a broken quantity refused');
select t.fails($$select public.menu_send(t.g('code'), 'c1000000-0000-4000-8000-000000000001', '{}', null, gen_random_uuid())$$, 'menu_bad_order', 'a broken order refused');
select t.fails($$select public.menu_send(t.g('code'), 'c2000000-0000-4000-8000-000000000002', t.items(t.g('cot') || ':1'), null, gen_random_uuid())$$, 'menu_not_chemist', 'cannot send as another shop');
select t.fails($$select public.menu_send(t.g('code'), 'd1000000-0000-4000-8000-000000000001', t.items(t.g('cot') || ':1'), null, gen_random_uuid())$$, 'menu_not_chemist', 'cannot send as the distributor');

-- The owner turns prices on.
set test.uid = '00000000-0000-4000-8000-000000000001';
select t.ok(public.menu_set_prices('d1000000-0000-4000-8000-000000000001', true), 'the owner turns prices on');
set role anon; set test.uid = '';
select t.ok(public.menu_open(t.g('code'))::text !~ '4200|4300|26000|12000', 'prices on: the QR alone still shows none');
set role authenticated; set test.uid = '00000000-0000-4000-8000-000000000003';
select t.ok((public.menu_join(t.g('code'), 'c1000000-0000-4000-8000-000000000001')->'prices'->>t.g('cot'))::int = 4300, 'prices on: highest rate of the batches in stock');
select t.fails($$select public.menu_send(t.g('code'), 'c1000000-0000-4000-8000-000000000001', t.items(t.g('cot') || ':2', t.g('stick') || ':1'), 100, gen_random_uuid())$$, 'menu_changed', 'a wrong total is not sent');
insert into t.v select 'o2', public.menu_send(t.g('code'), 'c1000000-0000-4000-8000-000000000001', t.items(t.g('cot') || ':2', t.g('stick') || ':1'), 34600, 'aaaaaaaa-0000-4000-8000-000000000002')->>'id';
select t.ok((public.menu_orders('c1000000-0000-4000-8000-000000000001')->0->>'total_paise')::int = 34600, 'the total is kept with the order');
select t.ok(public.menu_send(t.g('code'), 'c1000000-0000-4000-8000-000000000001', t.items(t.g('cot') || ':1', t.g('bag') || ':1'), null, 'aaaaaaaa-0000-4000-8000-000000000003') is not null, 'an item with no price: sent with no total');

-- Reading orders.
set test.uid = '00000000-0000-4000-8000-000000000005';
select t.ok(jsonb_array_length(public.menu_orders('d1000000-0000-4000-8000-000000000001')) = 3 and public.menu_orders('d1000000-0000-4000-8000-000000000001')->0->>'name' = 'Sample Medicals', 'the distributor''s staff see the orders and the shop name');
select t.ok((public.menu_my_qr('d1000000-0000-4000-8000-000000000001')->>'new_orders')::int = 3, 'new orders are counted');
select public.menu_order_done(t.g('o1')::uuid);
select public.menu_order_done(t.g('o1')::uuid);
select t.ok((public.menu_my_qr('d1000000-0000-4000-8000-000000000001')->>'new_orders')::int = 2, 'Done takes one off');
set test.uid = '00000000-0000-4000-8000-000000000002';
select t.fails($$select public.menu_orders('d1000000-0000-4000-8000-000000000001')$$, 'menu_not_allowed', 'another distributor cannot read the orders');
select t.ok(jsonb_array_length(public.menu_orders('d2000000-0000-4000-8000-000000000002')) = 0, 'and has none of its own');
select t.fails($$select public.menu_order_done(t.g('o2')::uuid)$$, 'menu_not_allowed', 'another distributor cannot close an order');
set test.uid = '00000000-0000-4000-8000-000000000004';
select t.fails($$select public.menu_orders('c1000000-0000-4000-8000-000000000001')$$, 'menu_not_allowed', 'another chemist cannot read the orders');
select t.ok(jsonb_array_length(public.menu_orders('c2000000-0000-4000-8000-000000000002')) = 0, 'and sees none');
set test.uid = '00000000-0000-4000-8000-000000000003';
select t.fails($$select public.menu_order_done(t.g('o2')::uuid)$$, 'menu_not_allowed', 'the chemist cannot mark it done');
set test.uid = '00000000-0000-4000-8000-000000000006';
select t.fails($$select public.menu_join(t.g('code'), 'c1000000-0000-4000-8000-000000000001')$$, 'menu_not_chemist', 'a login with no shop sees no prices');

-- The distributor stops a shop: scanning again does not bring it back.
set test.uid = '00000000-0000-4000-8000-000000000001';
select public.distributor_revoke('d1000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000001');
set test.uid = '00000000-0000-4000-8000-000000000003';
select t.fails($$select public.menu_join(t.g('code'), 'c1000000-0000-4000-8000-000000000001')$$, 'menu_stopped', 'a stopped shop gets no prices');
select t.fails($$select public.menu_send(t.g('code'), 'c1000000-0000-4000-8000-000000000001', t.items(t.g('cot') || ':1'), 4300, gen_random_uuid())$$, 'menu_stopped', 'a stopped shop cannot send');
select t.ok(jsonb_array_length(public.menu_mine('c1000000-0000-4000-8000-000000000001')) = 0, 'and loses the shortcut');

-- Daily limit, then an ended account.
reset role;
insert into public.distributor_orders (distributor_id, chemist_id, client_id, list_date, items, item_count, created_by)
 select 'd1000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000002', gen_random_uuid(), current_date, '[]', 1, '00000000-0000-4000-8000-000000000004' from generate_series(1, 100);
set role authenticated; set test.uid = '00000000-0000-4000-8000-000000000004';
select t.fails($$select public.menu_send(t.g('code'), 'c2000000-0000-4000-8000-000000000002', t.items(t.g('cot') || ':1'), 4300, gen_random_uuid())$$, 'menu_too_many', 'at most 100 orders a day from one shop');

-- A long list: 10,000 lines, 5,000 products, two batches each.
set test.uid = '00000000-0000-4000-8000-000000000002';
\timing on
select public.distributor_publish('d2000000-0000-4000-8000-000000000002', current_date, 'excel', 'long.xlsx',
 (select jsonb_agg(jsonb_build_object('name', 'Sample product ' || (i / 2), 'pack', '10 pcs', 'batch', 'B' || i, 'qty', i % 7, 'availability', case when i % 7 = 0 then 'out' else 'in' end, 'rate_paise', 100 + i, 'sku_key', i::text)) from generate_series(0, 9999) i)) is not null as published;
select length(public.menu_open(public.menu_my_qr('d2000000-0000-4000-8000-000000000002')->>'code')::text) as bytes;
\timing off
select t.ok(jsonb_array_length(public.menu_open(public.menu_my_qr('d2000000-0000-4000-8000-000000000002')->>'code')->'items') = 5000, '5,000 products come back in full');

reset role;
update public.businesses set status = 'suspended' where id = 'd1000000-0000-4000-8000-000000000001';
set role anon; set test.uid = '';
select t.ok(public.menu_open(t.g('code')) is null, 'a suspended distributor''s QR opens nothing');
