begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('91000000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','map-owner@example.test','',now(),'{}','{}',now(),now()),
 ('91000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','map-other@example.test','',now(),'{}','{}',now(),now());

set local role authenticated;
select set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000001',true);
create temporary table map_test_trip as select public.create_trip('Map test','Origin','Destination','2027-01-01','2027-01-02','INR','Asia/Kolkata') as id;
select lives_ok($$select public.set_trip_stop_coordinates((select id from map_test_trip),(select id from public.trip_stops where trip_id=(select id from map_test_trip) and stop_type='origin'),1,28.6139,77.2090)$$,'active trip member can save a valid map pin');
select is((select latitude from public.trip_stops where trip_id=(select id from map_test_trip) and stop_type='origin'),28.6139::double precision,'saved coordinates persist on the selected stop');
select throws_ok($$select public.set_trip_stop_coordinates((select id from map_test_trip),(select id from public.trip_stops where trip_id=(select id from map_test_trip) and stop_type='destination'),2,91,0)$$,'22023','Map coordinates are outside valid ranges','invalid latitude is rejected');

select * from finish();
rollback;
