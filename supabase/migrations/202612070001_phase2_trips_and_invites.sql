begin;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 60),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 100),
  start_date date not null,
  end_date date not null,
  base_currency text not null default 'INR' check (base_currency ~ '^[A-Z]{3}$'),
  timezone text not null default 'Asia/Kolkata',
  status text not null default 'planning' check (status in ('planning','active','closed')),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz,
  constraint trips_dates_ordered check (end_date >= start_date),
  constraint trips_closed_timestamp check ((status = 'closed') = (closed_at is not null))
);

create table public.trip_members (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete restrict,
  role text not null default 'member' check (role in ('admin','member')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  status text not null default 'active' check (status in ('active','left')),
  created_at timestamptz not null default now(),
  constraint trip_members_unique_user unique (trip_id,user_id),
  constraint trip_members_left_consistent check ((status = 'left') = (left_at is not null)),
  constraint trip_members_time_order check (left_at is null or left_at >= joined_at)
);
create index trip_members_user_idx on public.trip_members(user_id, status);
create index trip_members_trip_idx on public.trip_members(trip_id, status);

create table public.trip_stops (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  stop_type text not null check (stop_type in ('origin','destination')),
  sort_order smallint not null check (sort_order in (0,32767)),
  name text not null check (char_length(trim(name)) between 1 and 120),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trip_stops_unique_type unique (trip_id,stop_type),
  constraint trip_stops_unique_order unique (trip_id,sort_order),
  constraint trip_stops_endpoint_order check ((stop_type = 'origin' and sort_order = 0) or (stop_type = 'destination' and sort_order = 32767))
);
create index trip_stops_trip_order_idx on public.trip_stops(trip_id, sort_order);

create table public.trip_invites (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid not null references public.profiles(id),
  expires_at timestamptz not null,
  max_uses integer check (max_uses is null or max_uses > 0),
  used_count integer not null default 0 check (used_count >= 0),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint trip_invites_expiration_after_creation check (expires_at > created_at),
  constraint trip_invites_usage_limit check (max_uses is null or used_count <= max_uses)
);
create index trip_invites_trip_created_idx on public.trip_invites(trip_id, created_at desc);

create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := pg_catalog.now(); return new; end;
$$;
create trigger profiles_touch_updated before update on public.profiles for each row execute function private.touch_updated_at();
create trigger trips_touch_updated before update on public.trips for each row execute function private.touch_updated_at();
create trigger trip_stops_touch_updated before update on public.trip_stops for each row execute function private.touch_updated_at();

create or replace function private.sync_profile_from_auth()
returns trigger language plpgsql security definer set search_path = '' as $$
declare profile_name text;
begin
  profile_name := nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'display_name'), '');
  if profile_name is null then profile_name := pg_catalog.split_part(coalesce(new.email, 'Traveler'), '@', 1); end if;
  insert into public.profiles(id, display_name) values (new.id, pg_catalog.left(profile_name, 60))
  on conflict (id) do update set display_name = excluded.display_name;
  return new;
end;
$$;
create trigger on_auth_user_created_profile after insert on auth.users for each row execute function private.sync_profile_from_auth();
insert into public.profiles(id, display_name)
select u.id,
  pg_catalog.left(coalesce(nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'display_name'), ''), pg_catalog.split_part(coalesce(u.email, 'Traveler'), '@', 1)), 60)
from auth.users u
on conflict (id) do nothing;

create or replace function private.is_trip_member(target_trip uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.trip_members m where m.trip_id = target_trip and m.user_id = auth.uid());
$$;
create or replace function private.is_active_trip_member(target_trip uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.trip_members m where m.trip_id = target_trip and m.user_id = auth.uid() and m.status = 'active');
$$;
create or replace function private.is_trip_admin(target_trip uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.trip_members m where m.trip_id = target_trip and m.user_id = auth.uid() and m.status = 'active' and m.role = 'admin');
$$;
revoke all on function private.is_trip_member(uuid), private.is_active_trip_member(uuid), private.is_trip_admin(uuid) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_trip_member(uuid), private.is_active_trip_member(uuid), private.is_trip_admin(uuid) to authenticated;

alter table public.profiles enable row level security;
alter table public.trips enable row level security;
alter table public.trip_members enable row level security;
alter table public.trip_stops enable row level security;
alter table public.trip_invites enable row level security;

create policy profiles_read_self_or_tripmate on public.profiles for select to authenticated using (
  id = auth.uid() or exists (
    select 1 from public.trip_members mine join public.trip_members theirs on theirs.trip_id = mine.trip_id
    where mine.user_id = auth.uid() and theirs.user_id = profiles.id
  )
);
create policy profiles_update_self on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy trips_read_member on public.trips for select to authenticated using (private.is_trip_member(id));
create policy trip_members_read_member on public.trip_members for select to authenticated using (private.is_trip_member(trip_id));
create policy trip_stops_read_member on public.trip_stops for select to authenticated using (private.is_trip_member(trip_id));
create policy trip_invites_read_admin on public.trip_invites for select to authenticated using (private.is_trip_admin(trip_id));

revoke all on public.profiles, public.trips, public.trip_members, public.trip_stops, public.trip_invites from anon, authenticated;
grant select on public.profiles to authenticated;
grant update(display_name, avatar_url) on public.profiles to authenticated;
grant select on public.trips, public.trip_members, public.trip_stops, public.trip_invites to authenticated;

create or replace function public.create_trip(
  p_name text, p_origin text, p_destination text, p_start_date date, p_end_date date,
  p_base_currency text default 'INR', p_timezone text default 'Asia/Kolkata'
) returns uuid language plpgsql security definer set search_path = '' as $$
declare new_trip_id uuid; uid uuid := auth.uid();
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
    (new_trip_id,'destination',32767,pg_catalog.btrim(p_destination),uid);
  return new_trip_id;
end;
$$;

create or replace function public.update_trip(
  p_trip_id uuid, p_name text, p_origin text, p_destination text, p_start_date date,
  p_end_date date, p_base_currency text, p_timezone text
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.is_trip_admin(p_trip_id) then raise exception using errcode='42501', message='Trip admin access required'; end if;
  if p_name is null or pg_catalog.char_length(pg_catalog.btrim(p_name)) not between 2 and 100 or p_origin is null or pg_catalog.char_length(pg_catalog.btrim(p_origin)) not between 1 and 120 or p_destination is null or pg_catalog.char_length(pg_catalog.btrim(p_destination)) not between 1 and 120 then raise exception 'Trip details are invalid'; end if;
  if p_start_date is null or p_end_date is null or p_end_date < p_start_date or p_base_currency !~ '^[A-Z]{3}$' or not exists(select 1 from pg_catalog.pg_timezone_names tz where tz.name=p_timezone) then raise exception 'Trip dates, currency, or timezone are invalid'; end if;
  update public.trips set name=pg_catalog.btrim(p_name), start_date=p_start_date, end_date=p_end_date, base_currency=p_base_currency, timezone=p_timezone where id=p_trip_id and status <> 'closed';
  if not found then raise exception 'Trip does not exist or is closed'; end if;
  update public.trip_stops set name=pg_catalog.btrim(p_origin) where trip_id=p_trip_id and stop_type='origin';
  update public.trip_stops set name=pg_catalog.btrim(p_destination) where trip_id=p_trip_id and stop_type='destination';
end;
$$;

create or replace function public.create_trip_invite(p_trip_id uuid, p_expires_at timestamptz, p_max_uses integer default null)
returns text language plpgsql security definer set search_path = '' as $$
declare raw_code text; now_at timestamptz := pg_catalog.now();
begin
  if auth.uid() is null or not private.is_trip_admin(p_trip_id) then raise exception using errcode='42501', message='Trip admin access required'; end if;
  if p_expires_at is null or p_expires_at <= now_at or p_expires_at > now_at + interval '90 days' then raise exception 'Expiry must be within the next 90 days'; end if;
  if p_max_uses is not null and p_max_uses not between 1 and 500 then raise exception 'Maximum uses must be from 1 to 500'; end if;
  if not exists(select 1 from public.trips t where t.id=p_trip_id and t.status <> 'closed') then raise exception 'Trip is closed or does not exist'; end if;
  raw_code := pg_catalog.encode(extensions.gen_random_bytes(32),'hex');
  insert into public.trip_invites(trip_id,code_hash,created_by,expires_at,max_uses)
    values(p_trip_id,pg_catalog.encode(extensions.digest(pg_catalog.convert_to(raw_code,'UTF8'),'sha256'),'hex'),auth.uid(),p_expires_at,p_max_uses);
  return raw_code;
end;
$$;

create or replace function public.revoke_trip_invite(p_invite_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.trip_invites i set revoked_at=pg_catalog.now()
  where i.id=p_invite_id and i.revoked_at is null and private.is_trip_admin(i.trip_id) and auth.uid() is not null;
  if not found then raise exception using errcode='42501', message='Invite not found or admin access required'; end if;
end;
$$;

create or replace function public.validate_trip_invite(p_code text) returns text language plpgsql stable security definer set search_path = '' as $$
declare inv public.trip_invites%rowtype; trip_status text;
begin
  if p_code is null or pg_catalog.length(p_code) <> 64 or p_code !~ '^[0-9a-f]{64}$' then return 'invalid'; end if;
  select i.* into inv from public.trip_invites i where i.code_hash=pg_catalog.encode(extensions.digest(pg_catalog.convert_to(p_code,'UTF8'),'sha256'),'hex');
  if not found then return 'invalid'; end if;
  if inv.revoked_at is not null then return 'revoked'; end if;
  if inv.expires_at <= pg_catalog.now() then return 'expired'; end if;
  if inv.max_uses is not null and inv.used_count >= inv.max_uses then return 'exhausted'; end if;
  select t.status into trip_status from public.trips t where t.id=inv.trip_id;
  if trip_status is distinct from 'planning' and trip_status is distinct from 'active' then return 'closed'; end if;
  return 'valid';
end;
$$;

create or replace function public.accept_trip_invite(p_code text) returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); inv public.trip_invites%rowtype; member_id uuid;
begin
  if uid is null then raise exception using errcode='42501', message='Authentication required'; end if;
  if p_code is null or pg_catalog.length(p_code) <> 64 or p_code !~ '^[0-9a-f]{64}$' then raise exception 'Invite is invalid'; end if;
  select i.* into inv from public.trip_invites i where i.code_hash=pg_catalog.encode(extensions.digest(pg_catalog.convert_to(p_code,'UTF8'),'sha256'),'hex') for update;
  if not found then raise exception 'Invite is invalid'; end if;
  select m.id into member_id from public.trip_members m where m.trip_id=inv.trip_id and m.user_id=uid;
  if found then
    if exists(select 1 from public.trip_members m where m.id=member_id and m.status='active') then return inv.trip_id; end if;
    raise exception 'This account has already been a member of the trip';
  end if;
  if inv.revoked_at is not null or inv.expires_at <= pg_catalog.now() or (inv.max_uses is not null and inv.used_count >= inv.max_uses) then raise exception 'Invite is expired, revoked, or fully used'; end if;
  if not exists(select 1 from public.trips t where t.id=inv.trip_id and t.status in ('planning','active')) then raise exception 'Trip is closed'; end if;
  insert into public.trip_members(trip_id,user_id,role) values(inv.trip_id,uid,'member');
  update public.trip_invites set used_count=used_count+1 where id=inv.id;
  return inv.trip_id;
end;
$$;

create or replace function public.leave_trip(p_trip_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); leaving public.trip_members%rowtype;
begin
  if uid is null then raise exception using errcode='42501', message='Authentication required'; end if;
  if not exists(select 1 from public.trip_members m where m.trip_id=p_trip_id and m.user_id=uid and m.status='active') then raise exception 'Active membership not found'; end if;
  perform 1 from public.trips t where t.id=p_trip_id for update;
  if not found then raise exception 'Trip not found'; end if;
  select m.* into leaving from public.trip_members m where m.trip_id=p_trip_id and m.user_id=uid and m.status='active' for update;
  if not found then raise exception 'Active membership not found'; end if;
  if leaving.role='admin' and not exists(select 1 from public.trip_members m where m.trip_id=p_trip_id and m.status='active' and m.role='admin' and m.id<>leaving.id) then raise exception 'The last active admin cannot leave'; end if;
  update public.trip_members set status='left',left_at=pg_catalog.now() where id=leaving.id;
end;
$$;

create or replace function public.mark_trip_member_left(p_member_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare target public.trip_members%rowtype; target_trip uuid;
begin
  select m.trip_id into target_trip from public.trip_members m where m.id=p_member_id;
  if not found or auth.uid() is null or not private.is_trip_admin(target_trip) then raise exception using errcode='42501', message='Trip admin access required'; end if;
  perform 1 from public.trips t where t.id=target_trip for update;
  if not found then raise exception 'Trip not found'; end if;
  select m.* into target from public.trip_members m where m.id=p_member_id for update;
  if not found or not private.is_trip_admin(target_trip) then raise exception using errcode='42501', message='Trip admin access required'; end if;
  if target.status <> 'active' then raise exception 'Membership is already inactive'; end if;
  if target.role='admin' and not exists(select 1 from public.trip_members m where m.trip_id=target.trip_id and m.status='active' and m.role='admin' and m.id<>target.id) then raise exception 'The last active admin cannot be removed'; end if;
  update public.trip_members set status='left',left_at=pg_catalog.now() where id=target.id;
end;
$$;

revoke all on function public.create_trip(text,text,text,date,date,text,text), public.update_trip(uuid,text,text,text,date,date,text,text), public.create_trip_invite(uuid,timestamptz,integer), public.revoke_trip_invite(uuid), public.validate_trip_invite(text), public.accept_trip_invite(text), public.leave_trip(uuid), public.mark_trip_member_left(uuid) from public, anon;
grant execute on function public.create_trip(text,text,text,date,date,text,text), public.update_trip(uuid,text,text,text,date,date,text,text), public.create_trip_invite(uuid,timestamptz,integer), public.revoke_trip_invite(uuid), public.accept_trip_invite(text), public.leave_trip(uuid), public.mark_trip_member_left(uuid) to authenticated;
grant execute on function public.validate_trip_invite(text) to anon, authenticated;

commit;
