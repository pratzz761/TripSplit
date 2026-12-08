begin;

alter table public.trip_members add constraint trip_members_trip_id_id_unique unique (trip_id,id);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  amount_paise bigint not null check (amount_paise > 0),
  category text not null check (category in ('stay','food','transport','activities','shopping','other')),
  expense_at timestamptz not null,
  paid_by_member_id uuid not null,
  split_type text not null check (split_type in ('equal','exact')),
  is_fixed_cost boolean not null default false,
  notes text check (notes is null or char_length(notes) <= 2000),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint expenses_trip_id_id_unique unique (trip_id,id),
  constraint expenses_payer_same_trip_fk foreign key (trip_id,paid_by_member_id) references public.trip_members(trip_id,id) on delete restrict
);
create index expenses_trip_date_idx on public.expenses(trip_id,expense_at desc,created_at desc);
create index expenses_payer_idx on public.expenses(trip_id,paid_by_member_id);
create trigger expenses_touch_updated before update on public.expenses for each row execute function private.touch_updated_at();

create table public.expense_shares (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null,
  expense_id uuid not null,
  member_id uuid not null,
  share_paise bigint not null check (share_paise >= 0),
  admin_override boolean not null default false,
  participation_reason text not null check (participation_reason in ('eligible','admin_override')),
  override_reason text,
  created_at timestamptz not null default now(),
  constraint expense_shares_reason_consistent check (
    (admin_override and participation_reason='admin_override' and override_reason is not null and char_length(trim(override_reason)) between 3 and 200) or
    (not admin_override and participation_reason='eligible' and override_reason is null)
  ),
  constraint expense_shares_expense_same_trip_fk foreign key (trip_id,expense_id) references public.expenses(trip_id,id) on delete cascade,
  constraint expense_shares_member_same_trip_fk foreign key (trip_id,member_id) references public.trip_members(trip_id,id) on delete restrict,
  constraint expense_shares_unique_member unique (expense_id,member_id)
);
create index expense_shares_trip_member_idx on public.expense_shares(trip_id,member_id,expense_id);
create index expense_shares_expense_idx on public.expense_shares(expense_id);

alter table public.expenses enable row level security;
alter table public.expense_shares enable row level security;
create policy expenses_read_trip_member on public.expenses for select to authenticated using (private.is_trip_member(trip_id));
create policy expense_shares_read_trip_member on public.expense_shares for select to authenticated using (private.is_trip_member(trip_id));
revoke all on public.expenses,public.expense_shares from public,anon,authenticated;
grant select on public.expenses,public.expense_shares to authenticated;

create or replace function private.store_expense_shares(
  p_expense_id uuid,p_trip_id uuid,p_expense_at timestamptz,p_amount_paise bigint,p_split_type text,p_is_fixed_cost boolean,p_shares jsonb
) returns void language plpgsql security definer set search_path = '' as $$
declare v_admin boolean := private.is_trip_admin(p_trip_id); v_total numeric := 0; v_item jsonb;
        v_member_id uuid; v_share numeric; v_override boolean; v_reason text; v_joined_at timestamptz; v_left_at timestamptz; v_eligible boolean;
begin
  if p_shares is null or pg_catalog.jsonb_typeof(p_shares)<>'array' or pg_catalog.jsonb_array_length(p_shares)=0 then
    raise exception 'Select at least one participant';
  end if;
  if p_is_fixed_cost and not v_admin then raise exception using errcode='42501',message='Only a trip Admin can create a fixed expense'; end if;

  for v_item in select value from pg_catalog.jsonb_array_elements(p_shares) loop
    if pg_catalog.jsonb_typeof(v_item)<>'object' or pg_catalog.jsonb_typeof(v_item->'member_id')<>'string'
       or (v_item->>'member_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or pg_catalog.jsonb_typeof(v_item->'share_paise')<>'string'
       or (v_item->>'share_paise') !~ '^(0|[1-9][0-9]*)$'
       or pg_catalog.jsonb_typeof(v_item->'admin_override') is distinct from 'boolean' then
      raise exception 'Participant share data is invalid';
    end if;
    v_member_id := (v_item->>'member_id')::uuid;
    v_share := (v_item->>'share_paise')::numeric;
    if v_share > 9223372036854775807 then raise exception 'Participant share exceeds the supported limit'; end if;
    v_override := (v_item->>'admin_override')::boolean;
    v_reason := nullif(pg_catalog.btrim(v_item->>'override_reason'),'');
    if v_override and not v_admin then raise exception using errcode='42501',message='Only a trip Admin can override expense eligibility'; end if;
    if v_override and (v_reason is null or pg_catalog.char_length(v_reason) not between 3 and 200) then raise exception 'Admin override requires a reason of 3 to 200 characters'; end if;
    if not v_override and v_reason is not null then raise exception 'An override reason requires an Admin override'; end if;

    select m.joined_at,m.left_at into v_joined_at,v_left_at from public.trip_members m where m.id=v_member_id and m.trip_id=p_trip_id;
    if not found then raise exception 'Every participant must belong to this trip'; end if;
    v_eligible := v_joined_at <= p_expense_at and (v_left_at is null or p_expense_at < v_left_at);
    if not v_eligible and not v_override then raise exception 'A participant outside their membership dates needs an Admin override'; end if;
    v_total := v_total + v_share;
  end loop;

  if (select pg_catalog.count(*) from pg_catalog.jsonb_array_elements(p_shares)) <>
     (select pg_catalog.count(distinct (value->>'member_id')::uuid) from pg_catalog.jsonb_array_elements(p_shares)) then
    raise exception 'A participant can only be included once';
  end if;
  if v_total<>p_amount_paise then raise exception 'Participant shares must add up exactly to the expense amount'; end if;
  if p_split_type='equal' and exists(
    select 1 from (
      select (value->>'member_id')::uuid as member_id,(value->>'share_paise')::bigint as share_paise,
        pg_catalog.row_number() over(order by (value->>'member_id')::uuid) as position,
        pg_catalog.count(*) over() as participant_count
      from pg_catalog.jsonb_array_elements(p_shares)
    ) allocated
    where share_paise <> (p_amount_paise / participant_count) + case when position <= (p_amount_paise % participant_count) then 1 else 0 end
  ) then raise exception 'Equal split shares do not match deterministic paise allocation'; end if;

  delete from public.expense_shares where expense_id=p_expense_id;
  insert into public.expense_shares(trip_id,expense_id,member_id,share_paise,admin_override,participation_reason,override_reason)
  select p_trip_id,p_expense_id,(item->>'member_id')::uuid,(item->>'share_paise')::bigint,
         (item->>'admin_override')::boolean,
         case when (item->>'admin_override')::boolean then 'admin_override' else 'eligible' end,
         case when (item->>'admin_override')::boolean then pg_catalog.btrim(item->>'override_reason') else null end
  from pg_catalog.jsonb_array_elements(p_shares) as share(item);
end;
$$;

create or replace function public.create_trip_expense(
  p_trip_id uuid,p_title text,p_amount_paise bigint,p_category text,p_expense_at timestamp,
  p_paid_by_member_id uuid,p_split_type text,p_is_fixed_cost boolean,p_notes text,p_shares jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_timezone text; v_status text; v_expense_at timestamptz; v_id uuid;
begin
  if auth.uid() is null or not private.is_active_trip_member(p_trip_id) then raise exception using errcode='42501',message='Active trip membership required'; end if;
  select t.timezone,t.status into v_timezone,v_status from public.trips t where t.id=p_trip_id for update;
  if not found then raise exception 'Trip not found'; end if;
  if v_status='closed' then raise exception using errcode='55000',message='Closed trips are read-only'; end if;
  if p_title is null or pg_catalog.char_length(pg_catalog.btrim(p_title)) not between 1 and 120 then raise exception 'Expense title must be 1 to 120 characters'; end if;
  if p_amount_paise is null or p_amount_paise<=0 then raise exception 'Expense amount must be greater than zero'; end if;
  if p_category not in ('stay','food','transport','activities','shopping','other') then raise exception 'Choose a supported expense category'; end if;
  if p_split_type not in ('equal','exact') then raise exception 'Choose equal or exact split'; end if;
  if p_expense_at is null then raise exception 'Expense date and time are required'; end if;
  if p_notes is not null and pg_catalog.char_length(p_notes)>2000 then raise exception 'Notes must be 2000 characters or fewer'; end if;
  if not exists(select 1 from public.trip_members m where m.id=p_paid_by_member_id and m.trip_id=p_trip_id) then raise exception 'Payer must belong to this trip'; end if;
  if p_is_fixed_cost and not private.is_trip_admin(p_trip_id) then raise exception using errcode='42501',message='Only a trip Admin can create a fixed expense'; end if;
  v_expense_at := p_expense_at at time zone v_timezone;
  insert into public.expenses(trip_id,title,amount_paise,category,expense_at,paid_by_member_id,split_type,is_fixed_cost,notes,created_by)
  values(p_trip_id,pg_catalog.btrim(p_title),p_amount_paise,p_category,v_expense_at,p_paid_by_member_id,p_split_type,p_is_fixed_cost,nullif(p_notes,''),auth.uid()) returning id into v_id;
  perform private.store_expense_shares(v_id,p_trip_id,v_expense_at,p_amount_paise,p_split_type,p_is_fixed_cost,p_shares);
  return v_id;
end;
$$;

create or replace function public.update_trip_expense(
  p_expense_id uuid,p_expected_updated_at timestamptz,p_title text,p_amount_paise bigint,p_category text,p_expense_at timestamp,
  p_paid_by_member_id uuid,p_split_type text,p_is_fixed_cost boolean,p_notes text,p_shares jsonb
) returns timestamptz language plpgsql security definer set search_path = '' as $$
declare v_trip_id uuid; v_timezone text; v_status text; v_expense_at timestamptz; v_expense public.expenses%rowtype;
begin
  select e.trip_id into v_trip_id from public.expenses e where e.id=p_expense_id;
  if not found then raise exception 'Expense not found'; end if;
  if auth.uid() is null or not private.is_active_trip_member(v_trip_id) then raise exception using errcode='42501',message='Active trip membership required'; end if;
  select t.timezone,t.status into v_timezone,v_status from public.trips t where t.id=v_trip_id for update;
  if not found or v_status='closed' then raise exception using errcode='55000',message='Trip is closed or unavailable'; end if;
  select e.* into v_expense from public.expenses e where e.id=p_expense_id and e.trip_id=v_trip_id for update;
  if not found then raise exception 'Expense not found'; end if;
  if v_expense.updated_at is distinct from p_expected_updated_at then raise exception using errcode='40001',message='This expense changed. Reload it before saving again.'; end if;
  if v_expense.created_by<>auth.uid() and not private.is_trip_admin(v_trip_id) then raise exception using errcode='42501',message='Only the expense creator or a trip Admin can edit it'; end if;
  if p_title is null or pg_catalog.char_length(pg_catalog.btrim(p_title)) not between 1 and 120 then raise exception 'Expense title must be 1 to 120 characters'; end if;
  if p_amount_paise is null or p_amount_paise<=0 then raise exception 'Expense amount must be greater than zero'; end if;
  if p_category not in ('stay','food','transport','activities','shopping','other') or p_split_type not in ('equal','exact') then raise exception 'Expense category or split type is invalid'; end if;
  if p_expense_at is null then raise exception 'Expense date and time are required'; end if;
  if p_notes is not null and pg_catalog.char_length(p_notes)>2000 then raise exception 'Notes must be 2000 characters or fewer'; end if;
  if not exists(select 1 from public.trip_members m where m.id=p_paid_by_member_id and m.trip_id=v_trip_id) then raise exception 'Payer must belong to this trip'; end if;
  if p_is_fixed_cost and not private.is_trip_admin(v_trip_id) then raise exception using errcode='42501',message='Only a trip Admin can create a fixed expense'; end if;
  v_expense_at := p_expense_at at time zone v_timezone;
  update public.expenses set title=pg_catalog.btrim(p_title),amount_paise=p_amount_paise,category=p_category,expense_at=v_expense_at,
    paid_by_member_id=p_paid_by_member_id,split_type=p_split_type,is_fixed_cost=p_is_fixed_cost,notes=nullif(p_notes,'')
  where id=p_expense_id;
  perform private.store_expense_shares(p_expense_id,v_trip_id,v_expense_at,p_amount_paise,p_split_type,p_is_fixed_cost,p_shares);
  return (select updated_at from public.expenses where id=p_expense_id);
end;
$$;

create or replace function public.delete_trip_expense(p_expense_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v_trip_id uuid; v_status text; v_creator uuid;
begin
  select e.trip_id,e.created_by into v_trip_id,v_creator from public.expenses e where e.id=p_expense_id;
  if not found then raise exception 'Expense not found'; end if;
  if auth.uid() is null or not private.is_active_trip_member(v_trip_id) then raise exception using errcode='42501',message='Active trip membership required'; end if;
  select t.status into v_status from public.trips t where t.id=v_trip_id for update;
  if v_status='closed' then raise exception using errcode='55000',message='Closed trips are read-only'; end if;
  if v_creator<>auth.uid() and not private.is_trip_admin(v_trip_id) then raise exception using errcode='42501',message='Only the expense creator or a trip Admin can delete it'; end if;
  delete from public.expenses where id=p_expense_id and trip_id=v_trip_id;
end;
$$;

revoke all on function private.store_expense_shares(uuid,uuid,timestamptz,bigint,text,boolean,jsonb) from public,anon,authenticated;
revoke all on function public.create_trip_expense(uuid,text,bigint,text,timestamp,uuid,text,boolean,text,jsonb), public.update_trip_expense(uuid,timestamptz,text,bigint,text,timestamp,uuid,text,boolean,text,jsonb), public.delete_trip_expense(uuid) from public,anon;
grant execute on function public.create_trip_expense(uuid,text,bigint,text,timestamp,uuid,text,boolean,text,jsonb), public.update_trip_expense(uuid,timestamptz,text,bigint,text,timestamp,uuid,text,boolean,text,jsonb), public.delete_trip_expense(uuid) to authenticated;

commit;
