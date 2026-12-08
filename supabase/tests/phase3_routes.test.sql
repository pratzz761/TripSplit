begin;
select plan(26);

select ok(not has_function_privilege('anon','public.add_trip_stop(uuid,integer,uuid,uuid,text,text,timestamp,timestamp,integer,text,jsonb)','EXECUTE'),'anon cannot add route stops');
select ok(not has_function_privilege('anon','public.reorder_trip_stops(uuid,integer,uuid[],jsonb)','EXECUTE'),'anon cannot reorder stops');
select ok(not has_function_privilege('anon','public.set_route_segment_mode(uuid,uuid,integer,text)','EXECUTE'),'anon cannot set segment modes');
select ok(not has_table_privilege('authenticated','public.trip_stops','INSERT'),'clients cannot insert stops outside the route RPC');

insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('30000000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','p3-admin@example.test','',now(),'{}','{"display_name":"Route Admin"}',now(),now()),
 ('30000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','p3-member@example.test','',now(),'{}','{"display_name":"Route Member"}',now(),now()),
 ('30000000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','p3-outsider@example.test','',now(),'{}','{"display_name":"Route Outsider"}',now(),now());

create temporary table route_context(admin_id uuid, outsider_id uuid, trip_id uuid, origin_id uuid, destination_id uuid, stop_a uuid, stop_b uuid, version integer);
insert into route_context values ('30000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002',null,null,null,'30000000-0000-4000-8000-000000000011','30000000-0000-4000-8000-000000000012',1);
grant select,insert,update on route_context to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
update route_context set trip_id=public.create_trip('Route test','Delhi','Udaipur',current_date,current_date+5,'INR','Asia/Kolkata');
update route_context set origin_id=(select id from public.trip_stops where trip_id=route_context.trip_id and stop_type='origin'),destination_id=(select id from public.trip_stops where trip_id=route_context.trip_id and stop_type='destination');
reset role;
insert into public.trip_members(trip_id,user_id,role) select trip_id,outsider_id,'member' from route_context;

select is((select count(*)::integer from public.trip_stops where trip_id=(select trip_id from route_context)),2,'trip begins with origin and destination');
select is((select count(*)::integer from public.route_segments where trip_id=(select trip_id from route_context)),1,'endpoints have one stored segment');

set local role authenticated;
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
select lives_ok(format('select public.add_trip_stop(%L::uuid,1,%L::uuid,%L::uuid,%L,null,%L::timestamp,%L::timestamp,90,%L,jsonb_build_object(%L,%L,%L,%L))',
 (select trip_id from route_context),(select stop_a from route_context),(select origin_id from route_context),'Jaipur',
 (current_date+1)::text||' 09:30',(current_date+1)::text||' 11:00','Morning stop',
 (select origin_id::text||':'||stop_a::text from route_context),'car_cab',(select stop_a::text||':'||destination_id::text from route_context),'train'),
 'add stop stores the two new journey modes');
update route_context set version=2;
select lives_ok(format('select public.add_trip_stop(%L::uuid,2,%L::uuid,%L::uuid,%L,null,null,null,null,%L,jsonb_build_object(%L,%L,%L,%L))',
 (select trip_id from route_context),(select stop_b from route_context),(select stop_a from route_context),'Jodhpur','Second stop notes',
 (select stop_a::text||':'||stop_b::text from route_context),'bus',(select stop_b::text||':'||destination_id::text from route_context),'flight'),
 'insert stop between existing stops');
update route_context set version=3;
reset role;

select is((select array_agg(stop_type order by sort_order)::text from public.trip_stops where trip_id=(select trip_id from route_context)),'{origin,intermediate,intermediate,destination}','endpoint order remains fixed');
select is((select travel_mode from public.route_segments where trip_id=(select trip_id from route_context) and from_stop_id=(select origin_id from route_context) and to_stop_id=(select stop_a from route_context)),'car_cab','unchanged adjacency preserves its mode');
select is((select travel_mode from public.route_segments where trip_id=(select trip_id from route_context) and from_stop_id=(select stop_a from route_context) and to_stop_id=(select stop_b from route_context)),'bus','new adjacency stores its selected mode');
select is((select planned_arrival at time zone 'UTC' from public.trip_stops where id=(select stop_a from route_context)),((current_date+1)::timestamp+'04:00'::interval),'arrival uses the trip timezone');
select is((select planned_departure at time zone 'UTC' from public.trip_stops where id=(select stop_a from route_context)),((current_date+1)::timestamp+'05:30'::interval),'departure uses the trip timezone');
select is((select notes from public.trip_stops where id=(select stop_b from route_context)),'Second stop notes','notes persist');

set local role authenticated;
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
select lives_ok(format('select public.reorder_trip_stops(%L::uuid,3,array[%L::uuid,%L::uuid,%L::uuid,%L::uuid],jsonb_build_object(%L,%L,%L,%L,%L,%L))',
 (select trip_id from route_context),(select origin_id from route_context),(select stop_b from route_context),(select stop_a from route_context),(select destination_id from route_context),
 (select origin_id::text||':'||stop_b::text from route_context),'walking',(select stop_b::text||':'||stop_a::text from route_context),'bike',(select stop_a::text||':'||destination_id::text from route_context),'bus'),
 'reorder changes adjacent pairs and sets each new mode');
update route_context set version=4;
select is((select travel_mode from public.route_segments where trip_id=(select trip_id from route_context) and from_stop_id=(select stop_b from route_context) and to_stop_id=(select stop_a from route_context)),'bike','reordered segment receives its selected mode');
select lives_ok(format('select public.update_trip_stop(%L::uuid,%L::uuid,4,%L,null,%L::timestamp,%L::timestamp,120,%L)',
 (select trip_id from route_context),(select stop_a from route_context),'Jaipur City',(current_date+1)::text||' 09:30',(current_date+1)::text||' 12:30','Updated itinerary note'),
 'edit stop details with the expected route version');
update route_context set version=5;
select is((select notes from public.trip_stops where id=(select stop_a from route_context)),'Updated itinerary note','edited stop notes persist');
select throws_ok(format('select public.reorder_trip_stops(%L::uuid,3,array[%L::uuid,%L::uuid,%L::uuid,%L::uuid],''{}''::jsonb)',(select trip_id from route_context),(select origin_id from route_context),(select stop_b from route_context),(select stop_a from route_context),(select destination_id from route_context)),'40001','The route changed elsewhere. Reload the latest route before saving.','stale edit is rejected');
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000003',true);
select throws_ok(format('select public.add_trip_stop(%L::uuid,5,%L::uuid,%L::uuid,''Unauthorized'',null,null,null,null,null,''{}''::jsonb)',(select trip_id from route_context),'30000000-0000-4000-8000-000000000013',(select origin_id from route_context)),'42501','Active trip membership required','non-member cannot edit a route');
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
select lives_ok(format('select public.delete_trip_stop(%L::uuid,%L::uuid,5,jsonb_build_object(%L,%L,%L,%L))',
 (select trip_id from route_context),(select stop_b from route_context),(select origin_id::text||':'||stop_a::text from route_context),'walking',(select stop_a::text||':'||destination_id::text from route_context),'car_cab'),
 'delete stop creates the requested replacement journey');
update route_context set version=6;
reset role;

select is((select count(*)::integer from public.trip_stops where trip_id=(select trip_id from route_context)),3,'delete keeps the fixed endpoints');
select is((select travel_mode from public.route_segments where trip_id=(select trip_id from route_context) and from_stop_id=(select origin_id from route_context) and to_stop_id=(select stop_a from route_context)),'walking','deleted stop replacement has its selected mode');
select is((select travel_mode from public.route_segments where trip_id=(select trip_id from route_context) and from_stop_id=(select stop_a from route_context) and to_stop_id=(select destination_id from route_context)),'bus','unchanged pair keeps its existing mode after deletion');

set local role authenticated;
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000002',true);
select lives_ok(format('select public.update_trip_stop(%L::uuid,%L::uuid,6,''Jaipur revised'',null,null,null,null,null)',(select trip_id from route_context),(select stop_a from route_context)),'active trip members can edit shared route details');
update route_context set version=7;
select throws_ok(format('select public.update_trip_stop(%L::uuid,%L::uuid,7,''Delhi renamed'',null,null,null,null,null)',(select trip_id from route_context),(select origin_id from route_context)),'42501','Only a trip Admin can rename the origin or destination','members cannot change trip endpoint settings');
reset role;

select * from finish();
rollback;
