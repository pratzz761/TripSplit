begin;
select plan(29);

select ok((select relrowsecurity from pg_catalog.pg_class where oid='public.profiles'::regclass), 'profiles has RLS enabled');
select ok((select relrowsecurity from pg_catalog.pg_class where oid='public.trips'::regclass), 'trips has RLS enabled');
select ok((select relrowsecurity from pg_catalog.pg_class where oid='public.trip_members'::regclass), 'trip_members has RLS enabled');
select ok((select relrowsecurity from pg_catalog.pg_class where oid='public.trip_stops'::regclass), 'trip_stops has RLS enabled');
select ok((select relrowsecurity from pg_catalog.pg_class where oid='public.trip_invites'::regclass), 'trip_invites has RLS enabled');
select ok(has_function_privilege('anon','public.validate_trip_invite(text)','EXECUTE'), 'anonymous callers can validate invite status');
select ok(not has_function_privilege('anon','public.accept_trip_invite(text)','EXECUTE'), 'anonymous callers cannot accept invites');
select ok(not has_table_privilege('authenticated','public.trip_members','INSERT'), 'authenticated clients cannot insert memberships directly');

insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
  ('10000000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','p2-admin@example.test','',now(),'{}','{"display_name":"Phase Two Admin"}',now(),now()),
  ('10000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','p2-member@example.test','',now(),'{}','{"display_name":"Phase Two Member"}',now(),now());

create temporary table phase2_context(user_a uuid, user_b uuid, trip_id uuid, invite_code text, revoked_code text, expired_code text);
grant select,insert,update on phase2_context to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
insert into phase2_context(user_a,user_b,trip_id)
select '10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002',
  public.create_trip('Security test trip','Delhi','Udaipur',current_date,current_date + 5,'INR','Asia/Kolkata');
select is((select role from public.trip_members where trip_id=(select trip_id from phase2_context) and user_id=auth.uid()),'admin','trip creator is made an Admin');
update phase2_context set invite_code=public.create_trip_invite(trip_id,now() + interval '2 days',1);
update phase2_context set revoked_code=public.create_trip_invite(trip_id,now() + interval '2 days',null);
update phase2_context set expired_code=public.create_trip_invite(trip_id,now() + interval '2 days',null);
reset role;

select is(public.validate_trip_invite((select invite_code from phase2_context)),'valid','public invite validation returns only a valid status');
select is(public.validate_trip_invite('not-a-real-invite'),'invalid','unknown invite is rejected without disclosing trip details');
update public.trip_invites set created_at=now() - interval '2 days', expires_at=now() - interval '1 day'
where code_hash=encode(extensions.digest(convert_to((select expired_code from phase2_context),'UTF8'),'sha256'),'hex');
select is(public.validate_trip_invite((select expired_code from phase2_context)),'expired','expired invite is rejected');
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select lives_ok(format('select public.revoke_trip_invite(%L::uuid)',(select id from public.trip_invites where code_hash=encode(extensions.digest(convert_to((select revoked_code from phase2_context),'UTF8'),'sha256'),'hex'))),'Admin can revoke an invitation');
reset role;
select is(public.validate_trip_invite((select revoked_code from phase2_context)),'revoked','revoked invite is rejected');
select is((select count(*)::integer from public.trip_invites where trip_id=(select trip_id from phase2_context)),3,'Admin can review invitation records');

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
select is((select count(*)::integer from public.trips),0,'non-member cannot read private trips');
select is((select public.accept_trip_invite(invite_code) from phase2_context),(select trip_id from phase2_context),'authenticated invite acceptance returns the joined trip');
select is((select count(*)::integer from public.trips),1,'joined Member can read the shared trip');
select is((select count(*)::integer from public.trip_stops where trip_id=(select trip_id from phase2_context)),2,'joined Member can read the trip endpoints');
select throws_ok(format('select public.mark_trip_member_left(%L::uuid)',(select id from public.trip_members where trip_id=(select trip_id from phase2_context) and user_id=auth.uid())),'42501','Trip admin access required','Member cannot perform the Admin-only membership action');
select is((select public.accept_trip_invite(invite_code) from phase2_context),(select trip_id from phase2_context),'duplicate acceptance is idempotent for an active member');
reset role;

select is((select used_count from public.trip_invites where code_hash=encode(extensions.digest(convert_to((select invite_code from phase2_context),'UTF8'),'sha256'),'hex')),1,'duplicate acceptance does not consume invite uses twice');
select is(public.validate_trip_invite((select invite_code from phase2_context)),'exhausted','maximum invite uses are enforced');
select is((select count(*)::integer from public.trip_members where trip_id=(select trip_id from phase2_context) and user_id=(select user_b from phase2_context)),1,'invite acceptance creates one membership');

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
select lives_ok(format('select public.leave_trip(%L::uuid)',(select trip_id from phase2_context)),'member can leave through the protected RPC');
select is((select status from public.trip_members where trip_id=(select trip_id from phase2_context) and user_id=auth.uid()),'left','leave records historical status');
select ok((select left_at is not null from public.trip_members where trip_id=(select trip_id from phase2_context) and user_id=auth.uid()),'leave records a database timestamp');
select is((select count(*)::integer from public.trips),1,'historical member retains read-only trip history');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select throws_ok(format('select public.leave_trip(%L::uuid)',(select trip_id from phase2_context)),'P0001','The last active admin cannot leave','last active Admin cannot abandon the trip');
reset role;

select * from finish();
rollback;
