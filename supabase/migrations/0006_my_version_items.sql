create function public.my_version_items()
returns table (
  version_id uuid,
  version_number int,
  original_filename text,
  uploaded_at timestamptz,
  size_bytes bigint
)
language sql stable security definer set search_path = '' as $$
  select
    v.id,
    v.version_number,
    v.original_filename,
    v.uploaded_at,
    v.size_bytes
  from public.submission_versions v
  join public.submissions s on s.id = v.submission_id
  join public.teams t on t.id = s.team_id
  where t.leader_user_id = (select auth.uid())
  order by v.version_number desc;
$$;

grant execute on function public.my_version_items() to authenticated;
