begin;
select plan(29);

select ok(not has_table_privilege('anon','public.settlement_payments','SELECT'),'anonymous users cannot read settlement records');
select ok(not has_function_privilege('anon','public.record_settlement_payment(uuid,uuid,uuid,bigint,uuid)','EXECUTE'),'anonymous users cannot record payments');
select ok(not has_function_privilege('anon','public.close_trip(uuid)','EXECUTE'),'anonymous users cannot close trips');
select ok(not has_table_privilege('authenticated','public.settlement_payments','INSERT'),'clients cannot insert payments outside the RPC');

insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('50000000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','p5-admin@example.test','',now(),'{}','{"display_name":"Finance Admin"}',now(),now()),
 ('50000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','p5-member@example.test','',now(),'{}','{"display_name":"Finance Member"}',now(),now()),
 ('50000000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','p5-outsider@example.test','',now(),'{}','{"display_name":"Other Trip Member"}',now(),now());
create temporary table finance_context(admin_user uuid,member_user uuid,other_user uuid,trip_id uuid,other_trip uuid,admin_member uuid,member_id uuid,other_member uuid,expense_id uuid,payment_id uuid,payment_key uuid);
insert into finance_context values ('50000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000003',null,null,null,null,null,null,null,'50000000-0000-4000-8000-000000000099');
grant select,update on finance_context to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000001',true);
update finance_context set trip_id=public.create_trip('Finance test trip','Delhi','Jaipur',current_date,current_date+3,'INR','Asia/Kolkata');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000003',true);
update finance_context set other_trip=public.create_trip('Other finance trip','Jodhpur','Jaisalmer',current_date,current_date+2,'INR','Asia/Kolkata');
reset role;
update finance_context set other_member=(select id from public.trip_members where trip_id=finance_context.other_trip and user_id=other_user);
insert into public.trip_members(trip_id,user_id,role) select trip_id,member_user,'member' from finance_context;
update finance_context set admin_member=(select id from public.trip_members where trip_id=finance_context.trip_id and user_id=admin_user),member_id=(select id from public.trip_members where trip_id=finance_context.trip_id and user_id=member_user);

set local role authenticated;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000001',true);
update finance_context set expense_id=public.create_trip_expense(
 trip_id,'Shared dinner',10000,'food',timezone('Asia/Kolkata',now())+interval '1 hour',admin_member,'exact',false,null,
 jsonb_build_array(jsonb_build_object('member_id',admin_member::text,'share_paise','6000','admin_override',false,'override_reason',null),jsonb_build_object('member_id',member_id::text,'share_paise','4000','admin_override',false,'override_reason',null))
);
reset role;
update public.trip_members set status='left',left_at=now() where id=(select member_id from finance_context);
select is((select status from public.trip_members where id=(select member_id from finance_context)),'left','left members retain their historical trip membership');
select is(private.trip_member_net_balance((select trip_id from finance_context),(select admin_member from finance_context)),4000::numeric,'payer balance includes their saved consumption share');
select is(private.trip_member_net_balance((select trip_id from finance_context),(select member_id from finance_context)),-4000::numeric,'member balance uses persisted expense shares');

set local role authenticated;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000002',true);
select lives_ok(format('select public.record_settlement_payment(%L::uuid,%L::uuid,%L::uuid,1000,%L::uuid)',(select trip_id from finance_context),(select member_id from finance_context),(select admin_member from finance_context),(select payment_key from finance_context)),'member can record a partial payment from their own balance');
update finance_context set payment_id=(select id from public.settlement_payments where trip_id=finance_context.trip_id);
select is(public.record_settlement_payment((select trip_id from finance_context),(select member_id from finance_context),(select admin_member from finance_context),1000,(select payment_key from finance_context)),(select payment_id from finance_context),'duplicate request key returns the original payment');
select throws_ok(format('select public.record_settlement_payment(%L::uuid,%L::uuid,%L::uuid,1,%L::uuid)',(select trip_id from finance_context),(select member_id from finance_context),(select member_id from finance_context),'50000000-0000-4000-8000-000000000098'),'P0001','A member cannot pay themselves','self-payments are rejected');
select throws_ok(format('select public.record_settlement_payment(%L::uuid,%L::uuid,%L::uuid,4000,%L::uuid)',(select trip_id from finance_context),(select member_id from finance_context),(select admin_member from finance_context),'50000000-0000-4000-8000-000000000097'),'P0001','Payment exceeds the current suggested settlement','over-settlement is rejected');
select throws_ok(format('select public.record_settlement_payment(%L::uuid,%L::uuid,%L::uuid,0,%L::uuid)',(select trip_id from finance_context),(select member_id from finance_context),(select admin_member from finance_context),'50000000-0000-4000-8000-000000000094'),'P0001','Payment amount and request key are required','zero payment is rejected');
select throws_ok(format('select public.record_settlement_payment(%L::uuid,%L::uuid,%L::uuid,1,%L::uuid)',(select trip_id from finance_context),(select member_id from finance_context),(select other_member from finance_context),'50000000-0000-4000-8000-000000000093'),'P0001','Both people must belong to this trip','cross-trip recipients are rejected');
select throws_ok(format('select public.record_settlement_payment(%L::uuid,%L::uuid,%L::uuid,1,%L::uuid)',(select trip_id from finance_context),(select admin_member from finance_context),(select member_id from finance_context),'50000000-0000-4000-8000-000000000096'),'42501','Members may record only their own payments','member cannot record another member’s payment');
select throws_ok(format('select public.close_trip(%L::uuid)',(select trip_id from finance_context)),'42501','Trip admin access required','a member cannot close a trip');
reset role;
select is((select count(*)::integer from public.settlement_payments where trip_id=(select trip_id from finance_context)),1,'repeated submission creates only one payment record');
select is(private.trip_member_net_balance((select trip_id from finance_context),(select admin_member from finance_context)),3000::numeric,'confirmed sent payment reduces the receiver balance once');
select is(private.trip_member_net_balance((select trip_id from finance_context),(select member_id from finance_context)),-3000::numeric,'confirmed partial payment reduces the sender debt');

set local role authenticated;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000001',true);
select lives_ok(format('select public.close_trip(%L::uuid)',(select trip_id from finance_context)),'Admin can close the trip');
reset role;
select is((select status from public.trips where id=(select trip_id from finance_context)),'closed','close records the closed status');
select ok((select closed_at is not null from public.trips where id=(select trip_id from finance_context)),'close records its timestamp');
select throws_ok(format('select public.create_trip_expense(%L::uuid,''Closed cost'',100,''other'',localtimestamp,%L::uuid,''exact'',false,null,jsonb_build_array(jsonb_build_object(''member_id'',%L,''share_paise'',''100'',''admin_override'',false,''override_reason'',null)))',(select trip_id from finance_context),(select admin_member from finance_context),(select admin_member::text from finance_context)),'55000','Closed trips are read-only','closed trip rejects new expenses');
select throws_ok(format('insert into public.trip_members(trip_id,user_id,role) values (%L::uuid,%L::uuid,''member'')',(select trip_id from finance_context),(select other_user from finance_context)),'55000','Closed trips do not allow membership or invite changes','closed trip rejects new memberships');
set local role authenticated;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000002',true);
select lives_ok(format('select public.record_settlement_payment(%L::uuid,%L::uuid,%L::uuid,3000,%L::uuid)',(select trip_id from finance_context),(select member_id from finance_context),(select admin_member from finance_context),'50000000-0000-4000-8000-000000000095'),'members may record final settlement after closure');
select is((select count(*)::integer from public.expenses where id=(select expense_id from finance_context)),1,'members retain read access to closed trip history');
reset role;
select is((select count(*)::integer from public.settlement_payments where trip_id=(select trip_id from finance_context)),2,'partial and final payments remain separate actual payment records');
select is(private.trip_member_net_balance((select trip_id from finance_context),(select admin_member from finance_context)),0::numeric,'settlement after closure updates the final receiver balance');
select is(private.trip_member_net_balance((select trip_id from finance_context),(select member_id from finance_context)),0::numeric,'settlement after closure updates the final sender balance');
select is(private.trip_member_net_balance((select trip_id from finance_context),(select admin_member from finance_context))+private.trip_member_net_balance((select trip_id from finance_context),(select member_id from finance_context)),0::numeric,'all final balances reconcile to zero');

select * from finish();
rollback;
