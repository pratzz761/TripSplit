-- Stage 1A additive AI foundation. Rollback requires deleting private AI history:
-- drop trigger ai_messages_touch_conversation on public.ai_messages;
-- drop function public.accept_trip_ai_disclosure(uuid), public.consume_trip_ai_rate_limit();
-- drop function private.touch_ai_conversation_updated_at();
-- drop table public.ai_messages, public.ai_conversations, private.trip_ai_rate_limits;
begin;

create table public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  trip_id uuid references public.trips(id) on delete set null,
  disclosure_accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ai_conversations_id_owner_unique unique (id, owner_id)
);
create index ai_conversations_owner_updated_idx on public.ai_conversations(owner_id, updated_at desc);
create index ai_conversations_trip_idx on public.ai_conversations(trip_id) where trip_id is not null;

create table public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  owner_id uuid not null default auth.uid(),
  role text not null check (role in ('user','assistant')),
  content text not null check (char_length(btrim(content)) between 1 and 5000),
  intent text check (intent is null or intent in ('destination_search','travel_research','itinerary','budget','transport','trip_creation','out_of_scope','clarification')),
  sources jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array' and jsonb_array_length(sources) = 0),
  created_at timestamptz not null default now(),
  constraint ai_messages_user_content_length check (role <> 'user' or char_length(content) <= 4000),
  constraint ai_messages_conversation_owner_fk foreign key (conversation_id, owner_id)
    references public.ai_conversations(id, owner_id) on delete cascade
);
create index ai_messages_conversation_created_idx on public.ai_messages(conversation_id, created_at, id);

alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;

create policy ai_conversations_read_owner on public.ai_conversations
  for select to authenticated using (owner_id = auth.uid());
create policy ai_conversations_create_owner on public.ai_conversations
  for insert to authenticated with check (
    owner_id = auth.uid() and (trip_id is null or private.is_trip_member(trip_id))
  );
create policy ai_conversations_delete_owner on public.ai_conversations
  for delete to authenticated using (owner_id = auth.uid());
create policy ai_messages_read_owner on public.ai_messages
  for select to authenticated using (owner_id = auth.uid());
create policy ai_messages_create_owner on public.ai_messages
  for insert to authenticated with check (
    owner_id = auth.uid() and exists (
      select 1 from public.ai_conversations c where c.id = conversation_id and c.owner_id = auth.uid()
    )
  );

revoke all on public.ai_conversations, public.ai_messages from public, anon, authenticated;
grant select, insert, delete on public.ai_conversations to authenticated;
grant select, insert on public.ai_messages to authenticated;

create or replace function private.touch_ai_conversation_updated_at()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.ai_conversations set updated_at = pg_catalog.now() where id = new.conversation_id and owner_id = new.owner_id;
  return new;
end;
$$;
revoke all on function private.touch_ai_conversation_updated_at() from public, anon, authenticated;
create trigger ai_messages_touch_conversation after insert on public.ai_messages
  for each row execute function private.touch_ai_conversation_updated_at();

create table private.trip_ai_rate_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0)
);
revoke all on private.trip_ai_rate_limits from public, anon, authenticated;

create or replace function public.consume_trip_ai_rate_limit()
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  request_time timestamptz := pg_catalog.clock_timestamp();
  new_count integer;
begin
  if uid is null then raise exception using errcode = '42501', message = 'Authentication required'; end if;
  insert into private.trip_ai_rate_limits as current_limit(user_id, window_started_at, request_count)
    values(uid, request_time, 1)
  on conflict (user_id) do update set
    window_started_at = case
      when request_time >= current_limit.window_started_at + interval '1 minute' then request_time
      else current_limit.window_started_at end,
    request_count = case
      when request_time >= current_limit.window_started_at + interval '1 minute' then 1
      else case when current_limit.request_count < 11 then current_limit.request_count + 1 else 11 end end
  returning request_count into new_count;
  return new_count <= 10;
end;
$$;
revoke all on function public.consume_trip_ai_rate_limit() from public, anon;
grant execute on function public.consume_trip_ai_rate_limit() to authenticated;

create or replace function public.accept_trip_ai_disclosure(p_conversation_id uuid)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  accepted_at timestamptz;
begin
  if uid is null then raise exception using errcode = '42501', message = 'Authentication required'; end if;
  update public.ai_conversations
    set disclosure_accepted_at = coalesce(disclosure_accepted_at, pg_catalog.now())
    where id = p_conversation_id and owner_id = uid
    returning disclosure_accepted_at into accepted_at;
  if not found then raise exception using errcode = '42501', message = 'Conversation not found or access denied'; end if;
  return accepted_at;
end;
$$;
revoke all on function public.accept_trip_ai_disclosure(uuid) from public, anon;
grant execute on function public.accept_trip_ai_disclosure(uuid) to authenticated;

commit;
