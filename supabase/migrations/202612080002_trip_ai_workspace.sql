-- Trip AI workspace: versioned research disclosure, grounded source records,
-- and owner-scoped editable planning drafts. No trip/expense tables are changed.
-- Rollback before this migration's new fields are populated:
-- alter table public.ai_messages drop column artifact;
-- alter table public.ai_messages drop constraint ai_messages_sources_check;
-- alter table public.ai_messages add constraint ai_messages_sources_check
--   check (jsonb_typeof(sources) = 'array' and jsonb_array_length(sources) = 0);
-- alter table public.ai_conversations drop column disclosure_version;
-- drop function public.save_trip_ai_draft(uuid,jsonb);
-- If populated, first clear artifact and sources and obtain fresh disclosure consent.

begin;

alter table public.ai_conversations
  add column disclosure_version smallint not null default 2 check (disclosure_version = 2);
-- Previously accepted consent covered a different data-processing description.
update public.ai_conversations set disclosure_accepted_at = null, disclosure_version = 2;

alter table public.ai_messages
  drop constraint ai_messages_sources_check,
  add constraint ai_messages_sources_check check (
    jsonb_typeof(sources) = 'array' and jsonb_array_length(sources) <= 20
  ),
  add column artifact jsonb check (
    artifact is null or (jsonb_typeof(artifact) = 'object' and pg_catalog.pg_column_size(artifact) <= 65536)
  );

create or replace function public.accept_trip_ai_disclosure(p_conversation_id uuid)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  accepted_at timestamptz;
begin
  if uid is null then raise exception using errcode = '42501', message = 'Authentication required'; end if;
  update public.ai_conversations
    set disclosure_accepted_at = case when disclosure_version = 2 then coalesce(disclosure_accepted_at, pg_catalog.now()) else pg_catalog.now() end,
        disclosure_version = 2
    where id = p_conversation_id and owner_id = uid
    returning disclosure_accepted_at into accepted_at;
  if not found then raise exception using errcode = '42501', message = 'Conversation not found or access denied'; end if;
  return accepted_at;
end;
$$;
revoke all on function public.accept_trip_ai_disclosure(uuid) from public, anon;
grant execute on function public.accept_trip_ai_disclosure(uuid) to authenticated;

create or replace function public.save_trip_ai_draft(p_message_id uuid, p_artifact jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception using errcode = '42501', message = 'Authentication required'; end if;
  if p_artifact is null or pg_catalog.jsonb_typeof(p_artifact) <> 'object'
     or pg_catalog.pg_column_size(p_artifact) > 65536 then
    raise exception using errcode = '22023', message = 'Draft format is invalid';
  end if;
  update public.ai_messages m
    set artifact = p_artifact
    from public.ai_conversations c
    where m.id = p_message_id
      and m.conversation_id = c.id
      and m.owner_id = uid
      and c.owner_id = uid
      and c.disclosure_accepted_at is not null
      and c.disclosure_version = 2
      and m.role = 'assistant'
      and m.intent in ('itinerary', 'budget');
  if not found then raise exception using errcode = '42501', message = 'Draft not found or access denied'; end if;
end;
$$;
revoke all on function public.save_trip_ai_draft(uuid,jsonb) from public, anon;
grant execute on function public.save_trip_ai_draft(uuid,jsonb) to authenticated;

commit;
