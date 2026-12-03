-- Draft only: allow MFA-verified admins with a valid session to download unscanned uploads.
-- Do not apply until the organiser has signed off on the accepted risk.

create or replace function public.resolve_download_target(p_version_id uuid)
returns table (
  storage_path text,
  original_filename text,
  detected_type text,
  scan_status text
)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_row record;
begin
  if v_uid is null then
    raise exception 'unauthenticated' using errcode = '28000';
  end if;

  select
    v.id,
    v.submission_id,
    v.storage_path,
    v.original_filename,
    v.detected_type,
    v.scan_status,
    t.leader_user_id
  into v_row
  from public.submission_versions v
  join public.submissions s on s.id = v.submission_id
  join public.teams t on t.id = s.team_id
  where v.id = p_version_id;
  if not found then
    raise exception 'not found' using errcode = 'P0002';
  end if;

  if not public.is_admin() and v_row.leader_user_id is distinct from v_uid then
    raise exception 'not found' using errcode = 'P0002';
  end if;

  if v_row.scan_status = 'skipped' then
    if not public.is_admin() or not public.has_valid_admin_session() then
      raise exception 'not found' using errcode = 'P0002';
    end if;
  elsif v_row.scan_status <> 'clean' then
    raise exception 'not found' using errcode = 'P0002';
  end if;

  if v_row.scan_status = 'skipped' then
    perform public.write_audit(
      'security',
      'admin.download_unscanned',
      'submission_version',
      v_row.id::text,
      null,
      jsonb_build_object('scan_status', 'skipped')
    );
  elsif public.is_admin() then
    perform public.write_audit(
      'review',
      'submission.download',
      'submission_version',
      v_row.id::text,
      null,
      jsonb_build_object('submission_id', v_row.submission_id)
    );
  end if;

  return query
    select v_row.storage_path, v_row.original_filename, v_row.detected_type, v_row.scan_status;
end $$;

revoke all on function public.resolve_download_target(uuid) from public, anon;
grant execute on function public.resolve_download_target(uuid) to authenticated;

drop function public.my_version_items();

create function public.my_version_items()
returns table (
  version_id uuid,
  version_number int,
  original_filename text,
  uploaded_at timestamptz,
  size_bytes bigint,
  scan_status text
)
language sql stable security definer set search_path = '' as $$
  select
    v.id,
    v.version_number,
    v.original_filename,
    v.uploaded_at,
    v.size_bytes,
    v.scan_status
  from public.submission_versions v
  join public.submissions s on s.id = v.submission_id
  join public.teams t on t.id = s.team_id
  where t.leader_user_id = (select auth.uid())
  order by v.version_number desc;
$$;

revoke all on function public.my_version_items() from public, anon;
grant execute on function public.my_version_items() to authenticated;
