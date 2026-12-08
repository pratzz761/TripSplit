-- Run 2: transactional AI-assisted trip creation and server-gated mutations.
-- Rollback must restore the Run 1 disclosure/save RPC definitions and version 2
-- constraint, then drop create_trip_with_ai/trip_ai_mutations_enabled and these
-- private tables. Existing consent timestamps cannot be restored; users must
-- accept the restored disclosure again. Created trips are normal user data and
-- must not be deleted by a rollback. Keep the additive trip planning metadata
-- columns if populated; removing them would discard user-entered trip details.
begin;

alter table public.ai_conversations drop constraint ai_conversations_disclosure_version_check;
alter table public.ai_conversations alter column disclosure_version set default 3;
update public.ai_conversations set disclosure_accepted_at=null, disclosure_version=3;
alter table public.ai_conversations add constraint ai_conversations_disclosure_version_check check (disclosure_version=3);

alter table public.trips
  add column planned_group_size smallint check (planned_group_size is null or planned_group_size between 1 and 100),
  add column travel_preferences text check (travel_preferences is null or pg_catalog.char_length(travel_preferences)<=400),
  add column estimated_budget jsonb check (estimated_budget is null or (pg_catalog.jsonb_typeof(estimated_budget)='object' and pg_catalog.pg_column_size(estimated_budget)<=65536));

create or replace function public.accept_trip_ai_disclosure(p_conversation_id uuid)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  accepted_at timestamptz;
begin
  if uid is null then raise exception using errcode='42501', message='Authentication required'; end if;
  update public.ai_conversations
    set disclosure_accepted_at=case when disclosure_version=3 then coalesce(disclosure_accepted_at,pg_catalog.now()) else pg_catalog.now() end,
        disclosure_version=3
    where id=p_conversation_id and owner_id=uid
    returning disclosure_accepted_at into accepted_at;
  if not found then raise exception using errcode='42501', message='Conversation not found or access denied'; end if;
  return accepted_at;
end;
$$;
revoke all on function public.accept_trip_ai_disclosure(uuid) from public,anon;
grant execute on function public.accept_trip_ai_disclosure(uuid) to authenticated;

create or replace function public.save_trip_ai_draft(p_message_id uuid, p_artifact jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception using errcode='42501', message='Authentication required'; end if;
  if p_artifact is null or pg_catalog.jsonb_typeof(p_artifact)<>'object' or pg_catalog.pg_column_size(p_artifact)>65536 then
    raise exception using errcode='22023', message='Draft format is invalid';
  end if;
  update public.ai_messages m set artifact=p_artifact
  from public.ai_conversations c
  where m.id=p_message_id and m.conversation_id=c.id and m.owner_id=uid and c.owner_id=uid
    and c.disclosure_accepted_at is not null and c.disclosure_version=3
    and m.role='assistant' and m.intent in ('itinerary','budget','transport','trip_creation');
  if not found then raise exception using errcode='42501', message='Draft not found or access denied'; end if;
end;
$$;
revoke all on function public.save_trip_ai_draft(uuid,jsonb) from public,anon;
grant execute on function public.save_trip_ai_draft(uuid,jsonb) to authenticated;

create table private.trip_ai_mutation_settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
insert into private.trip_ai_mutation_settings(singleton, enabled) values (true, false);
revoke all on private.trip_ai_mutation_settings from public, anon, authenticated;

create table private.trip_ai_create_requests (
  owner_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  trip_id uuid references public.trips(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key(owner_id, request_id)
);
revoke all on private.trip_ai_create_requests from public, anon, authenticated;

create or replace function public.trip_ai_mutations_enabled()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select s.enabled from private.trip_ai_mutation_settings s where s.singleton), false)
$$;
revoke all on function public.trip_ai_mutations_enabled() from public, anon;
grant execute on function public.trip_ai_mutations_enabled() to authenticated;

create or replace function public.create_trip_with_ai(
  p_request_id uuid,
  p_conversation_id uuid,
  p_message_id uuid,
  p_name text,
  p_origin text,
  p_destination text,
  p_start_date date,
  p_end_date date,
  p_base_currency text,
  p_timezone text,
  p_group_size smallint,
  p_travel_preferences text,
  p_estimated_budget jsonb,
  p_stops jsonb,
  p_travel_modes text[]
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  existing_trip uuid;
  new_trip uuid;
  route_ids uuid[];
  origin_id uuid;
  destination_id uuid;
  item jsonb;
  item_id uuid;
  stop_order integer := 1;
  enabled boolean;
  idx integer;
  mode_map jsonb := '{}'::jsonb;
begin
  if uid is null then raise exception using errcode='42501', message='Authentication required'; end if;
  if p_request_id is null then raise exception using errcode='22023', message='Creation request identifier is required'; end if;
  if not exists(
    select 1 from public.ai_conversations c join public.ai_messages m on m.conversation_id=c.id
    where c.id=p_conversation_id and c.owner_id=uid and c.disclosure_accepted_at is not null and c.disclosure_version=3
      and m.id=p_message_id and m.owner_id=uid and m.role='assistant' and m.intent='itinerary' and m.artifact->>'type'='itinerary'
  ) then raise exception using errcode='42501', message='Accepted owner itinerary required'; end if;

  insert into private.trip_ai_create_requests(owner_id, request_id)
  values(uid, p_request_id) on conflict(owner_id, request_id) do nothing;
  select r.trip_id into existing_trip from private.trip_ai_create_requests r
    where r.owner_id=uid and r.request_id=p_request_id for update;
  if existing_trip is not null then return existing_trip; end if;

  select s.enabled into enabled from private.trip_ai_mutation_settings s where s.singleton;
  if coalesce(enabled, false) is not true then
    raise exception using errcode='55000', message='AI trip creation is temporarily disabled';
  end if;
  if p_stops is null or pg_catalog.jsonb_typeof(p_stops)<>'array' or pg_catalog.jsonb_array_length(p_stops)>48 then
    raise exception using errcode='22023', message='Trip stops are invalid';
  end if;
  if p_group_size is not null and p_group_size not between 1 and 100 then raise exception using errcode='22023', message='Planned group size must be from 1 to 100'; end if;
  if p_travel_preferences is not null and pg_catalog.char_length(p_travel_preferences)>400 then raise exception using errcode='22023', message='Travel preferences are too long'; end if;
  if p_estimated_budget is not null and (pg_catalog.jsonb_typeof(p_estimated_budget)<>'object' or pg_catalog.pg_column_size(p_estimated_budget)>65536) then
    raise exception using errcode='22023', message='Budget estimate is invalid';
  end if;
  if p_travel_modes is null or pg_catalog.cardinality(p_travel_modes)<>pg_catalog.jsonb_array_length(p_stops)+1 then
    raise exception using errcode='22023', message='Choose a transport mode for each route segment';
  end if;
  if exists(select 1 from pg_catalog.unnest(p_travel_modes) as m(mode)
    where m.mode not in ('car_cab','bus','train','flight','bike','walking')) then
    raise exception using errcode='22023', message='A route transport mode is invalid';
  end if;

  new_trip := public.create_trip(p_name,p_origin,p_destination,p_start_date,p_end_date,p_base_currency,p_timezone);
  update public.trips set planned_group_size=p_group_size, travel_preferences=nullif(pg_catalog.btrim(p_travel_preferences),''), estimated_budget=p_estimated_budget
    where id=new_trip;
  for item in select value from pg_catalog.jsonb_array_elements(p_stops) loop
    item_id := (item->>'id')::uuid;
    perform private.validate_stop_details(
      item->>'name', nullif(item->>'address',''), nullif(item->>'arrival','')::timestamp,
      nullif(item->>'departure','')::timestamp, (item->>'stayMinutes')::integer,
      nullif(item->>'notes','')
    );
    insert into public.trip_stops(trip_id,id,stop_type,sort_order,name,address,planned_arrival,planned_departure,stay_duration_minutes,notes,created_by)
    values(new_trip,item_id,'intermediate',stop_order+1,pg_catalog.btrim(item->>'name'),nullif(pg_catalog.btrim(item->>'address'),''),
      case when nullif(item->>'arrival','') is null then null else (item->>'arrival')::timestamp at time zone p_timezone end,
      case when nullif(item->>'departure','') is null then null else (item->>'departure')::timestamp at time zone p_timezone end,
      (item->>'stayMinutes')::integer,nullif(pg_catalog.btrim(item->>'notes'),''),uid);
    stop_order := stop_order + 1;
  end loop;

  select s.id into origin_id from public.trip_stops s where s.trip_id=new_trip and s.stop_type='origin';
  select s.id into destination_id from public.trip_stops s where s.trip_id=new_trip and s.stop_type='destination';
  select array[origin_id] || coalesce(pg_catalog.array_agg(s.id order by s.sort_order),array[]::uuid[]) || array[destination_id]
    into route_ids from public.trip_stops s where s.trip_id=new_trip and s.stop_type='intermediate';
  for idx in 1..(pg_catalog.cardinality(route_ids)-1) loop
    mode_map := mode_map || pg_catalog.jsonb_build_object(route_ids[idx]::text || ':' || route_ids[idx+1]::text, p_travel_modes[idx]);
  end loop;
  perform private.apply_trip_route(new_trip,1,route_ids,mode_map);
  update public.route_segments r set travel_mode=p_travel_modes[r.segment_order+1]
    where r.trip_id=new_trip;
  update private.trip_ai_create_requests r set trip_id=new_trip
    where r.owner_id=uid and r.request_id=p_request_id;
  return new_trip;
end;
$$;
revoke all on function public.create_trip_with_ai(uuid,uuid,uuid,text,text,text,date,date,text,text,smallint,text,jsonb,jsonb,text[]) from public, anon;
grant execute on function public.create_trip_with_ai(uuid,uuid,uuid,text,text,text,date,date,text,text,smallint,text,jsonb,jsonb,text[]) to authenticated;

commit;
