begin;
select plan(36);

select ok(not has_table_privilege('anon','public.expenses','SELECT'),'anonymous users cannot read expenses');
select ok(not has_table_privilege('anon','public.expense_shares','SELECT'),'anonymous users cannot read expense shares');
select ok(not has_function_privilege('anon','public.create_trip_expense(uuid,text,bigint,text,timestamp,uuid,text,boolean,text,jsonb)','EXECUTE'),'anonymous users cannot create expenses');
select ok(not has_table_privilege('authenticated','public.expenses','INSERT'),'clients cannot write expenses outside RPCs');

insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('40000000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','p4-admin@example.test','',now(),'{}','{"display_name":"Expense Admin"}',now(),now()),
 ('40000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','p4-member@example.test','',now(),'{}','{"display_name":"Expense Member"}',now(),now()),
 ('40000000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','p4-late@example.test','',now(),'{}','{"display_name":"Late Joiner"}',now(),now()),
 ('40000000-0000-4000-8000-000000000004','00000000-0000-0000-0000-000000000000','authenticated','authenticated','p4-early@example.test','',now(),'{}','{"display_name":"Early Leaver"}',now(),now()),
 ('40000000-0000-4000-8000-000000000005','00000000-0000-0000-0000-000000000000','authenticated','authenticated','p4-outsider@example.test','',now(),'{}','{"display_name":"Outsider"}',now(),now());

create temporary table expense_context(
  admin_user uuid,member_user uuid,late_user uuid,early_user uuid,outsider_user uuid,trip_id uuid,
  admin_member uuid,member_id uuid,late_member uuid,early_member uuid,expense_local timestamp,
  dinner_id uuid,hotel_id uuid,late_expense_id uuid,member_expense_id uuid,expected_updated_at timestamptz
);
insert into expense_context values (
 '40000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000003',
 '40000000-0000-4000-8000-000000000004','40000000-0000-4000-8000-000000000005',null,null,null,null,null,
 (localtimestamp+interval '2 days')::timestamp,null,null,null,null,null
);
grant select,insert,update on expense_context to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',true);
update expense_context set trip_id=public.create_trip('Expense test trip','Camp near the lake','Quiet camp site',current_date,current_date+6,'USD','Asia/Kolkata');
update expense_context set admin_member=(select id from public.trip_members where trip_id=expense_context.trip_id and user_id=admin_user);
reset role;

insert into public.trip_members(trip_id,user_id,role,joined_at)
select trip_id,member_user,'member',(expense_local at time zone 'Asia/Kolkata')-interval '1 day' from expense_context;
insert into public.trip_members(trip_id,user_id,role,joined_at)
select trip_id,late_user,'member',(expense_local at time zone 'Asia/Kolkata')+interval '1 day' from expense_context;
insert into public.trip_members(trip_id,user_id,role,status,joined_at,left_at)
select trip_id,early_user,'member','left',(expense_local at time zone 'Asia/Kolkata')-interval '1 day',(expense_local at time zone 'Asia/Kolkata')+interval '3 days' from expense_context;
update expense_context set member_id=(select id from public.trip_members where trip_id=expense_context.trip_id and user_id=member_user),
 late_member=(select id from public.trip_members where trip_id=expense_context.trip_id and user_id=late_user),
 early_member=(select id from public.trip_members where trip_id=expense_context.trip_id and user_id=early_user);
update public.trip_members m set joined_at=(c.expense_local at time zone 'Asia/Kolkata')-interval '1 day'
from expense_context c where m.id=c.admin_member;

select is((select base_currency from public.trips where id=(select trip_id from expense_context)),'USD','selected ISO currency code persists for later reads');
select is((select name from public.trip_stops where trip_id=(select trip_id from expense_context) and stop_type='origin'),'Camp near the lake','custom location text persists for later reads');

set local role authenticated;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',true);
update expense_context set dinner_id=public.create_trip_expense(trip_id,'Day 2 dinner',10000,'food',expense_local,admin_member,'equal',false,'Original group dinner',
 jsonb_build_array(
  jsonb_build_object('member_id',admin_member::text,'share_paise',case when admin_member=(select id from (values(admin_member),(member_id),(early_member)) v(id) order by id limit 1) then '3334' else '3333' end,'admin_override',false,'override_reason',null),
  jsonb_build_object('member_id',member_id::text,'share_paise',case when member_id=(select id from (values(admin_member),(member_id),(early_member)) v(id) order by id limit 1) then '3334' else '3333' end,'admin_override',false,'override_reason',null),
  jsonb_build_object('member_id',early_member::text,'share_paise',case when early_member=(select id from (values(admin_member),(member_id),(early_member)) v(id) order by id limit 1) then '3334' else '3333' end,'admin_override',false,'override_reason',null)
 ));
reset role;

select is((select count(*)::integer from public.expenses where id=(select dinner_id from expense_context)),1,'expense and shares commit as a single saved record');
select is((select sum(share_paise)::bigint from public.expense_shares where expense_id=(select dinner_id from expense_context)),10000::bigint,'saved shares add up exactly to the expense');
select is((select share_paise from public.expense_shares where expense_id=(select dinner_id from expense_context) and member_id=(select id from (select admin_member as id from expense_context union all select member_id from expense_context union all select early_member from expense_context) ordered order by id limit 1)),3334::bigint,'equal split assigns the remainder paise by stable member order');
select is((select count(*)::integer from public.expense_shares where expense_id=(select dinner_id from expense_context) and member_id=(select late_member from expense_context)),0,'late joiner is excluded from earlier expense by default');
select is((select count(*)::integer from public.expense_shares where expense_id=(select dinner_id from expense_context) and member_id=(select early_member from expense_context)),1,'early leaver is eligible before left_at');
select is((select count(*)::integer from public.expense_shares where expense_id=(select dinner_id from expense_context) and member_id=(select admin_member from expense_context)),1,'payer may also have a saved consumption share');

set local role authenticated;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',true);
update expense_context set hotel_id=public.create_trip_expense(trip_id,'Jaipur hotel booking',100000,'stay',expense_local,admin_member,'exact',true,'Advance hotel booking',
 jsonb_build_array(
  jsonb_build_object('member_id',admin_member::text,'share_paise','45000','admin_override',false,'override_reason',null),
  jsonb_build_object('member_id',member_id::text,'share_paise','45000','admin_override',false,'override_reason',null),
  jsonb_build_object('member_id',late_member::text,'share_paise','10000','admin_override',true,'override_reason','Hotel booked before member joined')
 ));
update expense_context set late_expense_id=public.create_trip_expense(trip_id,'Day 5 rental',600,'transport',expense_local+interval '4 days',admin_member,'equal',false,null,
 jsonb_build_array(
  jsonb_build_object('member_id',admin_member::text,'share_paise','200','admin_override',false,'override_reason',null),
  jsonb_build_object('member_id',member_id::text,'share_paise','200','admin_override',false,'override_reason',null),
  jsonb_build_object('member_id',late_member::text,'share_paise','200','admin_override',false,'override_reason',null)
 ));
reset role;

select is((select is_fixed_cost from public.expenses where id=(select hotel_id from expense_context)),true,'fixed advance expense is saved with its marker');
select is((select participation_reason from public.expense_shares where expense_id=(select hotel_id from expense_context) and member_id=(select late_member from expense_context)),'admin_override','explicit Admin participation is stored as an override');
select is((select override_reason from public.expense_shares where expense_id=(select hotel_id from expense_context) and member_id=(select late_member from expense_context)),'Hotel booked before member joined','Admin override reason is auditable');
select is((select count(*)::integer from public.expense_shares where expense_id=(select late_expense_id from expense_context) and member_id=(select early_member from expense_context)),0,'early leaver is excluded at and after left_at');
select is((select count(*)::integer from public.expense_shares where expense_id=(select late_expense_id from expense_context) and member_id=(select late_member from expense_context)),1,'late joiner is eligible after joined_at');

set local role authenticated;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',true);
update expense_context set member_expense_id=public.create_trip_expense(trip_id,'Member paid tea',500,'food',expense_local,member_id,'exact',false,null,
 jsonb_build_array(jsonb_build_object('member_id',member_id::text,'share_paise','500','admin_override',false,'override_reason',null)));
reset role;
select is((select share_paise from public.expense_shares where expense_id=(select member_expense_id from expense_context)),500::bigint,'a participant who paid remains recorded as consuming their own share');

set local role authenticated;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',true);
select throws_ok(format('select public.create_trip_expense(%L::uuid,''Invalid exact split'',10000,''food'',%L::timestamp,%L::uuid,''exact'',false,null,jsonb_build_array(jsonb_build_object(''member_id'',%L,''share_paise'',''9999'',''admin_override'',false,''override_reason'',null)))',(select trip_id from expense_context),(select expense_local from expense_context),(select admin_member from expense_context),(select admin_member::text from expense_context)),'P0001','Participant shares must add up exactly to the expense amount','invalid exact total is rejected');
select is((select count(*)::integer from public.expenses where trip_id=(select trip_id from expense_context) and title='Invalid exact split'),0,'failed exact split leaves no partial expense');
update expense_context set expected_updated_at=(select updated_at from public.expenses where id=member_expense_id);
select lives_ok(format('select public.update_trip_expense(%L::uuid,%L::timestamptz,%L,500,%L,%L::timestamp,%L::uuid,''exact'',false,null,%L::jsonb)',
 (select member_expense_id from expense_context),(select expected_updated_at from expense_context),'Member tea updated','food',(select expense_local from expense_context),(select member_id from expense_context),
 (select jsonb_build_array(jsonb_build_object('member_id',member_id::text,'share_paise','500','admin_override',false,'override_reason',null))::text from expense_context)),
 'trip Admin can edit another member’s expense atomically');
select is((select title from public.expenses where id=(select member_expense_id from expense_context)),'Member tea updated','Admin edit persists');
select throws_ok(format('select public.update_trip_expense(%L::uuid,''2000-01-01T00:00:00Z''::timestamptz,''Stale edit'',500,''food'',%L::timestamp,%L::uuid,''exact'',false,null,''[]''::jsonb)',(select member_expense_id from expense_context),(select expense_local from expense_context),(select member_id from expense_context)),'40001','This expense changed. Reload it before saving again.','stale expense edits are rejected');
select throws_ok(format('select public.update_trip_expense(%L::uuid,%L::timestamptz,''Broken edit'',10000,''food'',%L::timestamp,%L::uuid,''equal'',false,null,''[]''::jsonb)',(select dinner_id from expense_context),(select updated_at from public.expenses where id=(select dinner_id from expense_context)),(select expense_local from expense_context),(select admin_member from expense_context)),'P0001','Select at least one participant','invalid expense update is rejected');
select is((select title from public.expenses where id=(select dinner_id from expense_context)),'Day 2 dinner','failed update rolls back expense changes and shares');
reset role;

update public.trip_members m set left_at=(c.expense_local at time zone 'Asia/Kolkata')-interval '1 hour',status='left'
from expense_context c where m.id=c.early_member;
select is((select count(*)::integer from public.expense_shares where expense_id=(select dinner_id from expense_context) and member_id=(select early_member from expense_context)),1,'membership changes do not recalculate historical shares');

set local role authenticated;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000005',true);
select is((select count(*)::integer from public.expenses where trip_id=(select trip_id from expense_context)),0,'non-member cannot read private expenses');
select is((select count(*)::integer from public.expense_shares where trip_id=(select trip_id from expense_context)),0,'non-member cannot read private expense shares');
select throws_ok(format('select public.create_trip_expense(%L::uuid,''Outsider cost'',100,''other'',%L::timestamp,%L::uuid,''exact'',false,null,''[]''::jsonb)',(select trip_id from expense_context),(select expense_local from expense_context),(select admin_member from expense_context)),'42501','Active trip membership required','non-member cannot create expense');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',true);
select throws_ok(format('select public.create_trip_expense(%L::uuid,''Member fixed cost'',100,''other'',%L::timestamp,%L::uuid,''exact'',true,null,jsonb_build_array(jsonb_build_object(''member_id'',%L,''share_paise'',''100'',''admin_override'',false,''override_reason'',null)))',(select trip_id from expense_context),(select expense_local from expense_context),(select member_id from expense_context),(select member_id::text from expense_context)),'42501','Only a trip Admin can create a fixed expense','only Admins can set fixed expense participation');
select throws_ok(format('select public.create_trip_expense(%L::uuid,''Member override'',100,''other'',%L::timestamp,%L::uuid,''exact'',false,null,jsonb_build_array(jsonb_build_object(''member_id'',%L,''share_paise'',''100'',''admin_override'',true,''override_reason'',''Test reason'')))',(select trip_id from expense_context),(select expense_local from expense_context),(select member_id from expense_context),(select late_member::text from expense_context)),'42501','Only a trip Admin can override expense eligibility','only Admins can override eligibility');
select throws_ok(format('select public.update_trip_expense(%L::uuid,now(),''Changed by other'',10000,''food'',%L::timestamp,%L::uuid,''equal'',false,null,''[]''::jsonb)',(select dinner_id from expense_context),(select expense_local from expense_context),(select admin_member from expense_context)),'42501','Only the expense creator or a trip Admin can edit it','member cannot edit another user’s expense');
select throws_ok(format('select public.delete_trip_expense(%L::uuid)',(select dinner_id from expense_context)),'42501','Only the expense creator or a trip Admin can delete it','member cannot delete another user’s expense');
select lives_ok(format('select public.delete_trip_expense(%L::uuid)',(select member_expense_id from expense_context)),'expense creator can delete their own expense');
reset role;

select is((select count(*)::integer from public.expense_shares where expense_id=(select member_expense_id from expense_context)),0,'deleting an expense removes its shares atomically');
select is((select count(*)::integer from public.expenses where trip_id=(select trip_id from expense_context)),3,'failed unauthorized and invalid writes leave no partial expenses');

select * from finish();
rollback;
