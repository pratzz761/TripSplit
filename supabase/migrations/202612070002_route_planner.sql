begin;

alter table public.trips
  add column route_version integer not null default 1 check (route_version > 0);

alter table public.trip_stops
  drop constraint trip_stops_unique_type,
  drop constraint trip_stops_unique_order,
  drop constraint trip_stops_endpoint_order,
  drop constraint trip_stops_stop_type_check,
  drop constraint trip_stops_sort_order_check,
  alter column sort_order type integer using sort_order::integer,
  add column address text,
  add column planned_arrival timestamptz,
  add column planned_departure timestamptz,
  add column stay_duration_minutes integer,
  add column notes text,
  add constraint trip_stops_stop_type_check check (stop_type in ('origin','intermediate','destination')),
  add constraint trip_stops_sort_order_check check (sort_order >= 0),
  add constraint trip_stops_endpoint_order check (
    (stop_type = 'origin' and sort_order = 0) or
    (stop_type in ('intermediate','destination') and sort_order > 0)
  ),
  add constraint trip_stops_details_check check (
    char_length(trim(name)) between 1 and 120 and
    (address is null or char_length(address) <= 240) and
    (notes is null or char_length(notes) <= 2000) and
    (stay_duration_minutes is null or stay_duration_minutes between 0 and 43200) and
    (planned_arrival is null or planned_departure is null or planned_arrival <= planned_departure)
  ),
  add constraint trip_stops_unique_order unique (trip_id,sort_order) deferrable initially deferred,
  add constraint trip_stops_trip_id_id_unique unique (trip_id,id);

create unique index trip_stops_one_origin_idx on public.trip_stops(trip_id) where stop_type='origin';
create unique index trip_stops_one_destination_idx on public.trip_stops(trip_id) where stop_type='destination';

set constraints trip_stops_unique_order deferred;
with ranked as (
  select id, (row_number() over (partition by trip_id order by sort_order,id)-1)::integer as new_order
  from public.trip_stops
)
update public.trip_stops s set sort_order=r.new_order from ranked r where r.id=s.id;

create table public.route_segments (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  from_stop_id uuid not null,
  to_stop_id uuid not null,
  travel_mode text check (travel_mode is null or travel_mode in ('car_cab','bus','train','flight','bike','walking')),
  segment_order integer not null check (segment_order >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint route_segments_distinct_stops check (from_stop_id <> to_stop_id),
  constraint route_segments_from_stop_fk foreign key (trip_id,from_stop_id) references public.trip_stops(trip_id,id) on delete cascade,
  constraint route_segments_to_stop_fk foreign key (trip_id,to_stop_id) references public.trip_stops(trip_id,id) on delete cascade,
  constraint route_segments_unique_pair unique (trip_id,from_stop_id,to_stop_id),
  constraint route_segments_unique_order unique (trip_id,segment_order) deferrable initially deferred
);
create index route_segments_trip_order_idx on public.route_segments(trip_id,segment_order);
create trigger route_segments_touch_updated before update on public.route_segments for each row execute function private.touch_updated_at();

create or replace function private.bump_route_version_on_timezone_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.timezone is distinct from old.timezone then
    new.route_version := old.route_version + 1;
  end if;
  return new;
end;
$$;
create trigger trips_timezone_route_version before update of timezone on public.trips
for each row execute function private.bump_route_version_on_timezone_change();
revoke all on function private.bump_route_version_on_timezone_change() from public,anon,authenticated;

with ordered as (
  select trip_id,id,lead(id) over (partition by trip_id order by sort_order) as next_id,
         (row_number() over (partition by trip_id order by sort_order)-1)::integer as segment_order
  from public.trip_stops
)
insert into public.route_segments(trip_id,from_stop_id,to_stop_id,travel_mode,segment_order)
select trip_id,id,next_id,null,segment_order from ordered where next_id is not null;

alter table public.route_segments enable row level security;
create policy route_segments_read_member on public.route_segments for select to authenticated using (private.is_trip_member(trip_id));
revoke all on public.route_segments from public,anon,authenticated;
grant select on public.route_segments to authenticated;

create or replace function public.create_trip(
  p_name text, p_origin text, p_destination text, p_start_date date, p_end_date date,
  p_base_currency text default 'INR', p_timezone text default 'Asia/Kolkata'
) returns uuid language plpgsql security definer set search_path = '' as $$
declare new_trip_id uuid; uid uuid := auth.uid(); origin_id uuid; destination_id uuid;
begin
  if uid is null then raise exception using errcode = '42501', message = 'Authentication required'; end if;
  if p_name is null or pg_catalog.char_length(pg_catalog.btrim(p_name)) not between 2 and 100 then raise exception 'Trip name must be 2–100 characters'; end if;
  if p_origin is null or pg_catalog.char_length(pg_catalog.btrim(p_origin)) not between 1 and 120 or p_destination is null or pg_catalog.char_length(pg_catalog.btrim(p_destination)) not between 1 and 120 then raise exception 'Origin and destination are required'; end if;
  if p_start_date is null or p_end_date is null or p_end_date < p_start_date then raise exception 'Trip dates are invalid'; end if;
  if p_base_currency !~ '^[A-Z]{3}$' then raise exception 'Currency must be a three-letter uppercase code'; end if;
  if not exists(select 1 from pg_catalog.pg_timezone_names tz where tz.name = p_timezone) then raise exception 'Trip timezone is invalid'; end if;
  insert into public.trips(name,start_date,end_date,base_currency,timezone,created_by)
    values(pg_catalog.btrim(p_name),p_start_date,p_end_date,p_base_currency,p_timezone,uid) returning id into new_trip_id;
  insert into public.trip_members(trip_id,user_id,role) values(new_trip_id,uid,'admin');
  insert into public.trip_stops(trip_id,stop_type,sort_order,name,created_by) values
    (new_trip_id,'origin',0,pg_catalog.btrim(p_origin),uid),
    (new_trip_id,'destination',1,pg_catalog.btrim(p_destination),uid);
  select id into origin_id from public.trip_stops where trip_id=new_trip_id and stop_type='origin';
  select id into destination_id from public.trip_stops where trip_id=new_trip_id and stop_type='destination';
  insert into public.route_segments(trip_id,from_stop_id,to_stop_id,travel_mode,segment_order)
    values(new_trip_id,origin_id,destination_id,null,0);
  return new_trip_id;
end;
$$;

create or replace function private.lock_trip_route(p_trip_id uuid,p_expected_version integer)
returns text language plpgsql security definer set search_path = '' as $$
declare current_version integer; current_timezone text; current_status text;
begin
  if auth.uid() is null or not private.is_active_trip_member(p_trip_id) then
    raise exception using errcode='42501', message='Active trip membership required';
  end if;
  select t.route_version,t.timezone,t.status into current_version,current_timezone,current_status
  from public.trips t where t.id=p_trip_id for update;
  if not found then raise exception 'Trip not found'; end if;
  if current_status='closed' then raise exception using errcode='55000', message='Closed trips are read-only'; end if;
  if current_version <> p_expected_version then
    raise exception using errcode='40001', message='The route changed elsewhere. Reload the latest route before saving.';
  end if;
  return current_timezone;
end;
$$;

create or replace function private.validate_stop_details(
  p_name text,p_address text,p_arrival timestamp,p_departure timestamp,p_stay integer,p_notes text
) returns void language plpgsql set search_path = '' as $$
begin
  if p_name is null or pg_catalog.char_length(pg_catalog.btrim(p_name)) not between 1 and 120 then raise exception 'Stop name must be 1–120 characters'; end if;
  if p_address is not null and pg_catalog.char_length(p_address)>240 then raise exception 'Address must be 240 characters or fewer'; end if;
  if p_notes is not null and pg_catalog.char_length(p_notes)>2000 then raise exception 'Notes must be 2000 characters or fewer'; end if;
  if p_stay is not null and p_stay not between 0 and 43200 then raise exception 'Duration must be between 0 and 43200 minutes'; end if;
  if p_arrival is not null and p_departure is not null and p_arrival>p_departure then raise exception 'Departure must be after arrival'; end if;
end;
$$;

create or replace function private.apply_trip_route(
  p_trip_id uuid,p_expected_version integer,p_stop_ids uuid[],p_new_modes jsonb
) returns integer language plpgsql security definer set search_path = '' as $$
declare route_timezone text; stop_total integer; matched_total integer; distinct_total integer;
        idx integer; segment_uuid uuid; segment_key text; selected_mode text; new_version integer;
begin
  route_timezone := private.lock_trip_route(p_trip_id,p_expected_version);
  if p_stop_ids is null or pg_catalog.cardinality(p_stop_ids)<2 then raise exception 'A route needs an origin and destination'; end if;
  if p_new_modes is null or pg_catalog.jsonb_typeof(p_new_modes)<>'object' then raise exception 'New segment modes must be supplied as an object'; end if;
  select pg_catalog.count(*) into stop_total from public.trip_stops s where s.trip_id=p_trip_id;
  select pg_catalog.count(*),pg_catalog.count(distinct x.stop_id) into matched_total,distinct_total
  from pg_catalog.unnest(p_stop_ids) as x(stop_id)
  join public.trip_stops s on s.id=x.stop_id and s.trip_id=p_trip_id;
  if matched_total<>pg_catalog.cardinality(p_stop_ids) or distinct_total<>matched_total or stop_total<>matched_total then
    raise exception 'Route must contain each trip stop exactly once';
  end if;
  if not exists(select 1 from public.trip_stops s where s.id=p_stop_ids[1] and s.trip_id=p_trip_id and s.stop_type='origin') or
     not exists(select 1 from public.trip_stops s where s.id=p_stop_ids[pg_catalog.cardinality(p_stop_ids)] and s.trip_id=p_trip_id and s.stop_type='destination') then
    raise exception 'The origin and destination must remain at the route endpoints';
  end if;
  if exists(
    select 1 from pg_catalog.unnest(p_stop_ids) with ordinality as x(stop_id,position)
    join public.trip_stops s on s.id=x.stop_id and s.trip_id=p_trip_id
    where (x.position=1 and s.stop_type<>'origin') or
          (x.position=pg_catalog.cardinality(p_stop_ids) and s.stop_type<>'destination') or
          (x.position>1 and x.position<pg_catalog.cardinality(p_stop_ids) and s.stop_type<>'intermediate')
  ) then raise exception 'Intermediate stops must remain between the route endpoints'; end if;

  delete from public.route_segments r where r.trip_id=p_trip_id and not exists(
    select 1 from pg_catalog.generate_series(1,pg_catalog.cardinality(p_stop_ids)-1) as n(position)
    where p_stop_ids[n.position]=r.from_stop_id and p_stop_ids[n.position+1]=r.to_stop_id
  );
  update public.trip_stops s set sort_order=(x.position-1)::integer
  from pg_catalog.unnest(p_stop_ids) with ordinality as x(stop_id,position)
  where s.trip_id=p_trip_id and s.id=x.stop_id;

  for idx in 1..(pg_catalog.cardinality(p_stop_ids)-1) loop
    segment_uuid := null;
    select r.id into segment_uuid from public.route_segments r
    where r.trip_id=p_trip_id and r.from_stop_id=p_stop_ids[idx] and r.to_stop_id=p_stop_ids[idx+1];
    if segment_uuid is not null then
      update public.route_segments set segment_order=idx-1 where id=segment_uuid;
    else
      segment_key := p_stop_ids[idx]::text || ':' || p_stop_ids[idx+1]::text;
      selected_mode := p_new_modes ->> segment_key;
      if selected_mode is null or selected_mode not in ('car_cab','bus','train','flight','bike','walking') then
        raise exception 'Choose a transport mode for each new route segment';
      end if;
      insert into public.route_segments(trip_id,from_stop_id,to_stop_id,travel_mode,segment_order)
      values(p_trip_id,p_stop_ids[idx],p_stop_ids[idx+1],selected_mode,idx-1);
    end if;
  end loop;
  update public.trips set route_version=route_version+1,updated_at=pg_catalog.now()
  where id=p_trip_id returning route_version into new_version;
  return new_version;
end;
$$;

create or replace function public.reorder_trip_stops(
  p_trip_id uuid,p_expected_version integer,p_stop_ids uuid[],p_new_segment_modes jsonb default '{}'::jsonb
) returns integer language plpgsql security definer set search_path = '' as $$
begin
  perform private.lock_trip_route(p_trip_id,p_expected_version);
  return private.apply_trip_route(p_trip_id,p_expected_version,p_stop_ids,p_new_segment_modes);
end;
$$;

create or replace function public.add_trip_stop(
  p_trip_id uuid,p_expected_version integer,p_stop_id uuid,p_after_stop_id uuid,p_name text,
  p_address text,p_planned_arrival timestamp,p_planned_departure timestamp,
  p_stay_duration_minutes integer,p_notes text,p_new_segment_modes jsonb
) returns integer language plpgsql security definer set search_path = '' as $$
declare route_timezone text; old_ids uuid[]; new_ids uuid[] := array[]::uuid[]; stop_count integer;
        idx integer; after_type text;
begin
  route_timezone := private.lock_trip_route(p_trip_id,p_expected_version);
  perform private.validate_stop_details(p_name,p_address,p_planned_arrival,p_planned_departure,p_stay_duration_minutes,p_notes);
  select pg_catalog.array_agg(s.id order by s.sort_order),pg_catalog.count(*)::integer into old_ids,stop_count
  from public.trip_stops s where s.trip_id=p_trip_id;
  select s.stop_type into after_type from public.trip_stops s where s.trip_id=p_trip_id and s.id=p_after_stop_id;
  if after_type is null or after_type='destination' then raise exception 'Choose an existing stop before the destination'; end if;
  if exists(select 1 from public.trip_stops where id=p_stop_id) then raise exception 'Stop identifier already exists'; end if;
  insert into public.trip_stops(trip_id,id,stop_type,sort_order,name,address,planned_arrival,planned_departure,stay_duration_minutes,notes,created_by)
  values(p_trip_id,p_stop_id,'intermediate',stop_count,pg_catalog.btrim(p_name),nullif(pg_catalog.btrim(p_address),''),
    case when p_planned_arrival is null then null else p_planned_arrival at time zone route_timezone end,
    case when p_planned_departure is null then null else p_planned_departure at time zone route_timezone end,
    p_stay_duration_minutes,nullif(p_notes,''),auth.uid());
  for idx in 1..pg_catalog.cardinality(old_ids) loop
    new_ids := pg_catalog.array_append(new_ids,old_ids[idx]);
    if old_ids[idx]=p_after_stop_id then new_ids := pg_catalog.array_append(new_ids,p_stop_id); end if;
  end loop;
  return private.apply_trip_route(p_trip_id,p_expected_version,new_ids,p_new_segment_modes);
end;
$$;

create or replace function public.update_trip_stop(
  p_trip_id uuid,p_stop_id uuid,p_expected_version integer,p_name text,p_address text,
  p_planned_arrival timestamp,p_planned_departure timestamp,p_stay_duration_minutes integer,p_notes text
) returns integer language plpgsql security definer set search_path = '' as $$
declare route_timezone text; new_version integer; old_name text; old_type text;
begin
  route_timezone := private.lock_trip_route(p_trip_id,p_expected_version);
  perform private.validate_stop_details(p_name,p_address,p_planned_arrival,p_planned_departure,p_stay_duration_minutes,p_notes);
  select stop_type,name into old_type,old_name from public.trip_stops where id=p_stop_id and trip_id=p_trip_id;
  if not found then raise exception 'Stop not found in this trip'; end if;
  if old_type in ('origin','destination') and old_name is distinct from pg_catalog.btrim(p_name)
     and not private.is_trip_admin(p_trip_id) then
    raise exception using errcode='42501', message='Only a trip Admin can rename the origin or destination';
  end if;
  update public.trip_stops set name=pg_catalog.btrim(p_name),address=nullif(pg_catalog.btrim(p_address),''),
    planned_arrival=case when p_planned_arrival is null then null else p_planned_arrival at time zone route_timezone end,
    planned_departure=case when p_planned_departure is null then null else p_planned_departure at time zone route_timezone end,
    stay_duration_minutes=p_stay_duration_minutes,notes=nullif(p_notes,'')
  where id=p_stop_id and trip_id=p_trip_id;
  update public.trips set route_version=route_version+1,updated_at=pg_catalog.now()
  where id=p_trip_id returning route_version into new_version;
  return new_version;
end;
$$;

create or replace function public.delete_trip_stop(
  p_trip_id uuid,p_stop_id uuid,p_expected_version integer,p_new_segment_modes jsonb default '{}'::jsonb
) returns integer language plpgsql security definer set search_path = '' as $$
declare old_ids uuid[]; new_ids uuid[] := array[]::uuid[]; idx integer; target_type text;
begin
  perform private.lock_trip_route(p_trip_id,p_expected_version);
  select s.stop_type into target_type from public.trip_stops s where s.trip_id=p_trip_id and s.id=p_stop_id;
  if target_type is null then raise exception 'Stop not found in this trip'; end if;
  if target_type<>'intermediate' then raise exception 'Origin and destination cannot be deleted'; end if;
  select pg_catalog.array_agg(s.id order by s.sort_order) into old_ids from public.trip_stops s where s.trip_id=p_trip_id;
  for idx in 1..pg_catalog.cardinality(old_ids) loop
    if old_ids[idx]<>p_stop_id then new_ids:=pg_catalog.array_append(new_ids,old_ids[idx]); end if;
  end loop;
  delete from public.trip_stops where id=p_stop_id and trip_id=p_trip_id;
  return private.apply_trip_route(p_trip_id,p_expected_version,new_ids,p_new_segment_modes);
end;
$$;

create or replace function public.set_route_segment_mode(
  p_trip_id uuid,p_segment_id uuid,p_expected_version integer,p_travel_mode text
) returns integer language plpgsql security definer set search_path = '' as $$
declare new_version integer;
begin
  perform private.lock_trip_route(p_trip_id,p_expected_version);
  if p_travel_mode not in ('car_cab','bus','train','flight','bike','walking') then raise exception 'Choose a supported transport mode'; end if;
  update public.route_segments set travel_mode=p_travel_mode where id=p_segment_id and trip_id=p_trip_id;
  if not found then raise exception 'Segment not found in this trip'; end if;
  update public.trips set route_version=route_version+1,updated_at=pg_catalog.now()
  where id=p_trip_id returning route_version into new_version;
  return new_version;
end;
$$;

revoke all on function private.lock_trip_route(uuid,integer), private.validate_stop_details(text,text,timestamp,timestamp,integer,text), private.apply_trip_route(uuid,integer,uuid[],jsonb) from public,anon,authenticated;
revoke all on function public.reorder_trip_stops(uuid,integer,uuid[],jsonb), public.add_trip_stop(uuid,integer,uuid,uuid,text,text,timestamp,timestamp,integer,text,jsonb), public.update_trip_stop(uuid,uuid,integer,text,text,timestamp,timestamp,integer,text), public.delete_trip_stop(uuid,uuid,integer,jsonb), public.set_route_segment_mode(uuid,uuid,integer,text) from public,anon;
revoke all on function public.create_trip(text,text,text,date,date,text,text) from public,anon;
grant execute on function public.reorder_trip_stops(uuid,integer,uuid[],jsonb), public.add_trip_stop(uuid,integer,uuid,uuid,text,text,timestamp,timestamp,integer,text,jsonb), public.update_trip_stop(uuid,uuid,integer,text,text,timestamp,timestamp,integer,text), public.delete_trip_stop(uuid,uuid,integer,jsonb), public.set_route_segment_mode(uuid,uuid,integer,text), public.create_trip(text,text,text,date,date,text,text) to authenticated;

commit;
