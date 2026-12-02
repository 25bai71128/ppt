-- Migration 0005: Narrow user-scoped RPC for server confirm route to resolve intent path securely
create function public.get_my_upload_intent(p_intent uuid)
returns table (
  intent_id uuid,
  storage_path text,
  declared_ext text,
  declared_size bigint,
  expires_at timestamptz,
  consumed_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select
    i.id,
    i.storage_path,
    i.declared_ext,
    i.declared_size,
    i.expires_at,
    i.consumed_at
  from public.upload_intents i
  join public.teams t on t.id = i.team_id
  where i.id = p_intent
    and t.leader_user_id = (select auth.uid());
$$;

grant execute on function public.get_my_upload_intent(uuid) to authenticated;
