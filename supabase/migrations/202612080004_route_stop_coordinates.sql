-- Optional map pins for route stops. Existing routes remain valid and unpinned.
begin;

alter table public.trip_stops
  add column latitude double precision,
  add column longitude double precision,
  add constraint trip_stops_coordinates_pair check ((latitude is null) = (longitude is null)),
  add constraint trip_stops_latitude_range check (latitude is null or latitude between -90 and 90),
  add constraint trip_stops_longitude_range check (longitude is null or longitude between -180 and 180);

create or replace function public.set_trip_stop_coordinates(
  p_trip_id uuid,
  p_stop_id uuid,
  p_expected_version integer,
  p_latitude double precision,
  p_longitude double precision
) returns integer language plpgsql security definer set search_path = '' as $$
declare new_version integer;
begin
  perform private.lock_trip_route(p_trip_id,p_expected_version);
  if (p_latitude is null) <> (p_longitude is null) then
    raise exception using errcode='22023', message='Both map coordinates must be provided together';
  end if;
  if p_latitude is not null and (p_latitude < -90 or p_latitude > 90 or p_longitude < -180 or p_longitude > 180) then
    raise exception using errcode='22023', message='Map coordinates are outside valid ranges';
  end if;
  update public.trip_stops set latitude=p_latitude, longitude=p_longitude
  where trip_id=p_trip_id and id=p_stop_id;
  if not found then raise exception using errcode='22023', message='Stop not found in this trip'; end if;
  update public.trips set route_version=route_version+1,updated_at=pg_catalog.now()
  where id=p_trip_id returning route_version into new_version;
  return new_version;
end;
$$;

revoke all on function public.set_trip_stop_coordinates(uuid,uuid,integer,double precision,double precision) from public,anon;
grant execute on function public.set_trip_stop_coordinates(uuid,uuid,integer,double precision,double precision) to authenticated;

commit;
