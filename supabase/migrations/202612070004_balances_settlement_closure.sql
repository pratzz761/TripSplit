begin;

create table public.settlement_payments (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  from_member_id uuid not null,
  to_member_id uuid not null,
  amount_paise bigint not null check (amount_paise > 0),
  paid_at timestamptz not null default now(),
  recorded_by uuid not null references public.profiles(id),
  idempotency_key uuid not null,
  constraint settlement_payments_distinct_members check (from_member_id <> to_member_id),
  constraint settlement_payments_trip_id_id_unique unique (trip_id,id),
  constraint settlement_payments_from_same_trip_fk foreign key (trip_id,from_member_id) references public.trip_members(trip_id,id) on delete restrict,
  constraint settlement_payments_to_same_trip_fk foreign key (trip_id,to_member_id) references public.trip_members(trip_id,id) on delete restrict,
  constraint settlement_payments_idempotency_unique unique (trip_id,recorded_by,idempotency_key)
);
create index settlement_payments_trip_paid_idx on public.settlement_payments(trip_id,paid_at,id);
create index settlement_payments_trip_sender_idx on public.settlement_payments(trip_id,from_member_id);
create index settlement_payments_trip_recipient_idx on public.settlement_payments(trip_id,to_member_id);
alter table public.settlement_payments enable row level security;
create policy settlement_payments_read_trip_member on public.settlement_payments for select to authenticated using (private.is_trip_member(trip_id));
revoke all on public.settlement_payments from public,anon,authenticated;
grant select on public.settlement_payments to authenticated;

create or replace function private.trip_member_net_balance(p_trip_id uuid,p_member_id uuid)
returns numeric language sql stable security definer set search_path = '' as $$
  select
    coalesce((select pg_catalog.sum(e.amount_paise)::numeric from public.expenses e where e.trip_id=p_trip_id and e.paid_by_member_id=p_member_id),0)
    - coalesce((select pg_catalog.sum(s.share_paise)::numeric from public.expense_shares s where s.trip_id=p_trip_id and s.member_id=p_member_id),0)
    + coalesce((select pg_catalog.sum(p.amount_paise)::numeric from public.settlement_payments p where p.trip_id=p_trip_id and p.from_member_id=p_member_id),0)
    - coalesce((select pg_catalog.sum(p.amount_paise)::numeric from public.settlement_payments p where p.trip_id=p_trip_id and p.to_member_id=p_member_id),0)
$$;
revoke all on function private.trip_member_net_balance(uuid,uuid) from public,anon,authenticated;

create or replace function public.record_settlement_payment(
  p_trip_id uuid,p_from_member_id uuid,p_to_member_id uuid,p_amount_paise bigint,p_idempotency_key uuid
) returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); v_id uuid; v_existing public.settlement_payments%rowtype; v_sender_user uuid; v_sender_balance numeric; v_recipient_balance numeric;
begin
  if uid is null or not private.is_trip_member(p_trip_id) then
    raise exception using errcode='42501',message='Trip membership required';
  end if;
  if p_amount_paise is null or p_amount_paise<=0 or p_idempotency_key is null then raise exception 'Payment amount and request key are required'; end if;
  if p_from_member_id=p_to_member_id then raise exception 'A member cannot pay themselves'; end if;
  perform 1 from public.trips t where t.id=p_trip_id for update;
  if not found then raise exception 'Trip not found'; end if;
  select m.user_id into v_sender_user from public.trip_members m where m.id=p_from_member_id and m.trip_id=p_trip_id;
  if not found or not exists(select 1 from public.trip_members m where m.id=p_to_member_id and m.trip_id=p_trip_id) then raise exception 'Both people must belong to this trip'; end if;
  if uid<>v_sender_user and not private.is_trip_admin(p_trip_id) then raise exception using errcode='42501',message='Members may record only their own payments'; end if;
  select p.* into v_existing from public.settlement_payments p where p.trip_id=p_trip_id and p.recorded_by=uid and p.idempotency_key=p_idempotency_key;
  if found then
    if v_existing.from_member_id<>p_from_member_id or v_existing.to_member_id<>p_to_member_id or v_existing.amount_paise<>p_amount_paise then raise exception 'Request key was already used for a different payment'; end if;
    return v_existing.id;
  end if;
  -- Settlement remains available after closure so outstanding final balances can be cleared.
  v_sender_balance := private.trip_member_net_balance(p_trip_id,p_from_member_id);
  v_recipient_balance := private.trip_member_net_balance(p_trip_id,p_to_member_id);
  if v_sender_balance>=0 or v_recipient_balance<=0 or p_amount_paise::numeric > -v_sender_balance or p_amount_paise::numeric > v_recipient_balance then
    raise exception 'Payment exceeds the current suggested settlement';
  end if;
  insert into public.settlement_payments(trip_id,from_member_id,to_member_id,amount_paise,recorded_by,idempotency_key)
    values(p_trip_id,p_from_member_id,p_to_member_id,p_amount_paise,uid,p_idempotency_key) returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.record_settlement_payment(uuid,uuid,uuid,bigint,uuid) from public,anon;
grant execute on function public.record_settlement_payment(uuid,uuid,uuid,bigint,uuid) to authenticated;

create or replace function public.close_trip(p_trip_id uuid) returns timestamptz language plpgsql security definer set search_path = '' as $$
declare v_closed_at timestamptz;
begin
  if auth.uid() is null or not private.is_trip_admin(p_trip_id) then raise exception using errcode='42501',message='Trip admin access required'; end if;
  select t.closed_at into v_closed_at from public.trips t where t.id=p_trip_id for update;
  if not found then raise exception 'Trip not found'; end if;
  if not private.is_trip_admin(p_trip_id) then raise exception using errcode='42501',message='Trip admin access required'; end if;
  if v_closed_at is not null then return v_closed_at; end if;
  update public.trips set status='closed',closed_at=pg_catalog.now() where id=p_trip_id returning closed_at into v_closed_at;
  return v_closed_at;
end;
$$;
revoke all on function public.close_trip(uuid) from public,anon;
grant execute on function public.close_trip(uuid) to authenticated;

create or replace function private.guard_closed_trip_rows()
returns trigger language plpgsql security definer set search_path = '' as $$
declare target_trip uuid; target_status text;
begin
  target_trip := case when tg_op='DELETE' then old.trip_id else new.trip_id end;
  select t.status into target_status from public.trips t where t.id=target_trip for update;
  if target_status='closed' then
    raise exception using errcode='55000',message='Closed trips do not allow membership or invite changes';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.guard_closed_trip_rows() from public,anon,authenticated;
create trigger trip_members_reject_closed_mutations before insert or update or delete on public.trip_members for each row execute function private.guard_closed_trip_rows();
create trigger trip_invites_reject_closed_mutations before insert or update or delete on public.trip_invites for each row execute function private.guard_closed_trip_rows();

commit;
