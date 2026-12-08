begin;
create extension if not exists pgtap with schema extensions;
select plan(46);

select ok(not has_table_privilege('anon','public.ai_conversations','SELECT'),'anonymous users cannot read AI conversations');
select ok(not has_table_privilege('anon','public.ai_messages','SELECT'),'anonymous users cannot read AI messages');
select ok(not has_table_privilege('anon','public.ai_conversations','INSERT'),'anonymous users cannot create AI conversations');
select ok(not has_table_privilege('authenticated','public.ai_messages','DELETE'),'clients cannot delete stored messages directly');
select ok(not has_function_privilege('anon','public.accept_trip_ai_disclosure(uuid)','EXECUTE'),'anonymous users cannot accept an AI disclosure');
select ok(not has_function_privilege('anon','public.consume_trip_ai_rate_limit()','EXECUTE'),'anonymous users cannot consume AI rate limits');
select ok(not has_function_privilege('anon','public.save_trip_ai_draft(uuid,jsonb)','EXECUTE'),'anonymous users cannot save AI drafts');
select ok(not has_function_privilege('anon','public.create_trip_with_ai(uuid,uuid,uuid,text,text,text,date,date,text,text,smallint,text,jsonb,jsonb,text[])','EXECUTE'),'anonymous users cannot create an AI trip');
select ok(not has_function_privilege('anon','public.trip_ai_mutations_enabled()','EXECUTE'),'anonymous users cannot inspect the AI mutation switch');
select ok(has_function_privilege('authenticated','public.accept_trip_ai_disclosure(uuid)','EXECUTE'),'authenticated users can accept their own disclosure');
select ok(has_function_privilege('authenticated','public.consume_trip_ai_rate_limit()','EXECUTE'),'authenticated users can consume their own rate limit');
select ok(has_function_privilege('authenticated','public.create_trip_with_ai(uuid,uuid,uuid,text,text,text,date,date,text,text,smallint,text,jsonb,jsonb,text[])','EXECUTE'),'authenticated callers can use the owner-checked trip creation RPC');
select ok(not public.trip_ai_mutations_enabled(),'AI trip mutations are disabled by default in the database');

insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('90000000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','trip-ai-owner@example.test','',now(),'{}','{"display_name":"AI Owner"}',now(),now()),
 ('90000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','trip-ai-other@example.test','',now(),'{}','{"display_name":"Other Owner"}',now(),now());

set local role authenticated;
select set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000001',true);
insert into public.ai_conversations(id) values ('90000000-0000-4000-8000-000000000011');
insert into public.ai_messages(id,conversation_id,role,content) values
 ('90000000-0000-4000-8000-000000000021','90000000-0000-4000-8000-000000000011','user','Plan a short trip to Jaipur');
insert into public.ai_messages(id,conversation_id,role,content,intent,artifact) values
 ('90000000-0000-4000-8000-000000000022','90000000-0000-4000-8000-000000000011','assistant','Draft','itinerary','{"type":"itinerary","destination":"Jaipur","days":[]}'::jsonb);
select is((select count(*)::integer from public.ai_conversations),1,'an owner can read their conversation');
select is((select count(*)::integer from public.ai_messages),2,'an owner can read their messages');
select ok((select disclosure_accepted_at is null from public.ai_conversations where id='90000000-0000-4000-8000-000000000011'),'new conversation has no consent before explicit acceptance');
select ok(public.accept_trip_ai_disclosure('90000000-0000-4000-8000-000000000011') is not null,'owner can accept disclosure for their conversation');
select is((select disclosure_version from public.ai_conversations where id='90000000-0000-4000-8000-000000000011'),3::smallint,'consent records the active disclosure version');
select is(public.accept_trip_ai_disclosure('90000000-0000-4000-8000-000000000011'),(select disclosure_accepted_at from public.ai_conversations where id='90000000-0000-4000-8000-000000000011'),'repeated consent acceptance is idempotent');
select is((select count(*)::integer from generate_series(1,11) where public.consume_trip_ai_rate_limit()),10,'rate limiter allows ten requests in one minute');
select is(public.consume_trip_ai_rate_limit(),false,'rate limiter rejects the eleventh request');
select is(public.consume_trip_ai_rate_limit(),false,'rate limiter continues rejecting requests over the limit');
select lives_ok($$select public.save_trip_ai_draft('90000000-0000-4000-8000-000000000022','{"type":"itinerary","destination":"Udaipur","days":[]}'::jsonb)$$,'owner can save an editable draft to their assistant message');
select is((select artifact->>'destination' from public.ai_messages where id='90000000-0000-4000-8000-000000000022'),'Udaipur','saved draft content is persisted');
reset role;
select is((select request_count from private.trip_ai_rate_limits where user_id='90000000-0000-4000-8000-000000000001'),11,'denied requests cannot grow the rate counter beyond the cap');

set local role authenticated;
select set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000001',true);
select throws_ok($$select public.create_trip_with_ai('90000000-0000-4000-8000-000000000098','90000000-0000-4000-8000-000000000011','90000000-0000-4000-8000-000000000022','AI Route Trip','Delhi','Jaipur','2027-01-01','2027-01-02','INR','Asia/Kolkata',null,'',null,'[]'::jsonb,array['train'])$$,'55000','AI trip creation is temporarily disabled','database flag blocks AI trip writes by default');
reset role;
update private.trip_ai_mutation_settings set enabled=true where singleton;
set local role authenticated;
select set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000001',true);
select is(public.create_trip_with_ai('90000000-0000-4000-8000-000000000099','90000000-0000-4000-8000-000000000011','90000000-0000-4000-8000-000000000022','AI Route Trip','Delhi','Jaipur','2027-01-01','2027-01-02','INR','Asia/Kolkata',3::smallint,'Relaxed pace','{"type":"budget","totalEstimate":{"lowPaise":100,"highPaise":200}}'::jsonb,'[{"id":"90000000-0000-4000-8000-000000000031","name":"Udaipur","address":"Old City","arrival":"","departure":"","stayMinutes":null,"notes":"Day 1 · Visit City Palace"}]'::jsonb,array['train','bus']),public.create_trip_with_ai('90000000-0000-4000-8000-000000000099','90000000-0000-4000-8000-000000000011','90000000-0000-4000-8000-000000000022','AI Route Trip','Delhi','Jaipur','2027-01-01','2027-01-02','INR','Asia/Kolkata',3::smallint,'Relaxed pace','{"type":"budget","totalEstimate":{"lowPaise":100,"highPaise":200}}'::jsonb,'[{"id":"90000000-0000-4000-8000-000000000031","name":"Udaipur","address":"Old City","arrival":"","departure":"","stayMinutes":null,"notes":"Day 1 · Visit City Palace"}]'::jsonb,array['train','bus']),'retries with the same key return the one created trip');
select is((select count(*)::integer from public.trips where name='AI Route Trip'),1,'a retry does not create a duplicate trip');
select is((select count(*)::integer from public.trip_members m join public.trips t on t.id=m.trip_id where t.name='AI Route Trip' and m.role='admin' and m.user_id='90000000-0000-4000-8000-000000000001'),1,'the authenticated creator is the sole initial Admin');
select is((select r.travel_mode from public.route_segments r join public.trips t on t.id=r.trip_id where t.name='AI Route Trip' and r.segment_order=0),'train','the selected origin-to-stop mode is saved');
select is((select r.travel_mode from public.route_segments r join public.trips t on t.id=r.trip_id where t.name='AI Route Trip' and r.segment_order=1),'bus','the selected stop-to-destination mode is saved');
select is((select count(*)::integer from public.trip_stops s join public.trips t on t.id=s.trip_id where t.name='AI Route Trip'),3,'the itinerary stop was created between the endpoints');
select is((select s.notes from public.trip_stops s join public.trips t on t.id=s.trip_id where t.name='AI Route Trip' and s.name='Udaipur'),'Day 1 · Visit City Palace','day activity notes are shared on the route stop');
select is((select t.planned_group_size from public.trips t where t.name='AI Route Trip'),3::smallint,'planned group size is stored as planning metadata');
select is((select t.estimated_budget->'totalEstimate'->>'lowPaise' from public.trips t where t.name='AI Route Trip'),'100','the estimate remains structured on the trip');
select is((select t.travel_preferences from public.trips t where t.name='AI Route Trip'),'Relaxed pace','travel preferences are structured on the trip');
select is((select count(*)::integer from public.expenses e join public.trips t on t.id=e.trip_id where t.name='AI Route Trip'),0,'trip planning does not create actual expenses');
select throws_ok($$select public.reorder_trip_stops((select id from public.trips where name='AI Route Trip'),1,array[(select id from public.trip_stops where name='Delhi' and trip_id=(select id from public.trips where name='AI Route Trip')),(select id from public.trip_stops where name='Jaipur' and trip_id=(select id from public.trips where name='AI Route Trip'))],'{}'::jsonb)$$,'40001','The route changed elsewhere. Reload the latest route before saving.','stale route proposal is rejected');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000002',true);
select throws_ok($$select public.create_trip_with_ai('90000000-0000-4000-8000-000000000097','90000000-0000-4000-8000-000000000011','90000000-0000-4000-8000-000000000022','Other Trip','Delhi','Jaipur','2027-01-01','2027-01-02','INR','Asia/Kolkata',null,'',null,'[]'::jsonb,array['train'])$$,'42501','Accepted owner itinerary required','another user cannot create a trip from the owner itinerary');
select is((select count(*)::integer from public.ai_conversations),0,'another authenticated user cannot read the owner conversation');
select is((select count(*)::integer from public.ai_messages),0,'another authenticated user cannot read the owner messages');
select throws_ok($$insert into public.ai_messages(conversation_id,role,content) values ('90000000-0000-4000-8000-000000000011','user','cross-owner message')$$,'42501',null,'another user cannot attach messages to that conversation');
select throws_ok($$select public.accept_trip_ai_disclosure('90000000-0000-4000-8000-000000000011')$$,'42501','Conversation not found or access denied','another user cannot accept the owner consent');
select throws_ok($$select public.save_trip_ai_draft('90000000-0000-4000-8000-000000000022','{"type":"itinerary","destination":"Other","days":[]}'::jsonb)$$,'42501','Draft not found or access denied','another user cannot edit the owner draft');
select throws_ok($$select * from private.trip_ai_rate_limits$$,'42501',null,'authenticated users cannot inspect private rate-limit rows');
select throws_ok($$select public.reorder_trip_stops((select id from public.trips where name='AI Route Trip'),2,array[(select id from public.trip_stops where name='Delhi' and trip_id=(select id from public.trips where name='AI Route Trip')),(select id from public.trip_stops where name='Jaipur' and trip_id=(select id from public.trips where name='AI Route Trip'))],'{}'::jsonb)$$,'42501','Active trip membership required','another user cannot apply a route proposal');
reset role;

select * from finish();
rollback;
