-- Harden server-trusted upload confirmation, admin mutations, and storage cleanup.

alter table public.upload_intents
  add column cleanup_last_succeeded_at timestamptz;

create table public.storage_cleanup_queue (
  storage_path text primary key,
  reason text not null,
  created_at timestamptz not null default now(),
  last_successful_cleanup_at timestamptz
);

alter table public.storage_cleanup_queue enable row level security;
revoke all on public.storage_cleanup_queue from public, anon, authenticated;
grant select, insert, update, delete on public.storage_cleanup_queue to service_role;

create or replace function public.has_recent_admin_reauth()
returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_claims jsonb := coalesce(auth.jwt(), '{}'::jsonb);
  v_latest bigint := 0;
  v_earliest bigint := 9223372036854775807;
  v_entry jsonb;
  v_timestamp bigint;
  v_now bigint := extract(epoch from now())::bigint;
begin
  if coalesce(v_claims ->> 'aal', '') <> 'aal2'
     or coalesce(jsonb_typeof(v_claims -> 'amr'), '') <> 'array' then
    return false;
  end if;

  for v_entry in
    select entry.value
    from jsonb_array_elements(v_claims -> 'amr') as entry(value)
  loop
    if coalesce(v_entry ->> 'timestamp', '') ~ '^[0-9]+$' then
      v_timestamp := (v_entry ->> 'timestamp')::bigint;
      v_latest := greatest(v_latest, v_timestamp);
      v_earliest := least(v_earliest, v_timestamp);
    end if;
  end loop;

  return v_latest >= v_now - 600 and v_earliest >= v_now - 28800;
end $$;

revoke all on function public.has_recent_admin_reauth() from public, anon;
grant execute on function public.has_recent_admin_reauth() to authenticated, service_role;

create or replace function public.grant_admin(
  p_target_user_id uuid,
  p_role public.admin_role
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_old public.admin_role;
  v_super_count int;
begin
  if not public.is_super_admin() or not public.has_recent_admin_reauth() then
    raise exception 'forbidden or recent MFA re-authentication required' using errcode = '42501';
  end if;
  lock table public.admin_users in exclusive mode;
  if not public.is_super_admin() or not public.has_recent_admin_reauth() then
    raise exception 'forbidden or recent MFA re-authentication required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from auth.users
    where id = p_target_user_id and email_confirmed_at is not null
  ) then
    raise exception 'target user not found or unverified' using errcode = 'P0002';
  end if;

  select role into v_old
  from public.admin_users
  where user_id = p_target_user_id;

  if v_old = 'super_admin' and p_role <> 'super_admin' then
    select count(*) into v_super_count
    from public.admin_users
    where role = 'super_admin';
    if v_super_count <= 2 then
      raise exception 'at least two super admins must remain' using errcode = '42501';
    end if;
  end if;

  insert into public.admin_users(user_id, role, granted_by)
  values (p_target_user_id, p_role, v_uid)
  on conflict (user_id) do update
  set role = excluded.role,
      granted_by = excluded.granted_by;

  perform public.write_audit(
    'security',
    'admin.grant',
    'admin_user',
    p_target_user_id::text,
    case when v_old is not null then jsonb_build_object('role', v_old) else null end,
    jsonb_build_object('role', p_role)
  );
end $$;

revoke all on function public.grant_admin(uuid, public.admin_role) from public, anon;
grant execute on function public.grant_admin(uuid, public.admin_role) to authenticated;

create or replace function public.revoke_admin(p_target_user_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.admin_role;
  v_super_count int;
begin
  if not public.is_super_admin() or not public.has_recent_admin_reauth() then
    raise exception 'forbidden or recent MFA re-authentication required' using errcode = '42501';
  end if;
  lock table public.admin_users in exclusive mode;
  if not public.is_super_admin() or not public.has_recent_admin_reauth() then
    raise exception 'forbidden or recent MFA re-authentication required' using errcode = '42501';
  end if;

  select role into v_old
  from public.admin_users
  where user_id = p_target_user_id
  for update;
  if not found then
    raise exception 'not found' using errcode = 'P0002';
  end if;

  if v_old = 'super_admin' then
    select count(*) into v_super_count
    from public.admin_users
    where role = 'super_admin';
    if v_super_count <= 2 then
      raise exception 'at least two super admins must remain' using errcode = '42501';
    end if;
  end if;

  delete from public.admin_users where user_id = p_target_user_id;

  perform public.write_audit(
    'security',
    'admin.revoke',
    'admin_user',
    p_target_user_id::text,
    jsonb_build_object('role', v_old),
    null
  );
end $$;

revoke all on function public.revoke_admin(uuid) from public, anon;
grant execute on function public.revoke_admin(uuid) to authenticated;

create or replace function public.change_problem_statement(
  p_team_id uuid,
  p_ps_id uuid,
  p_reason text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.teams;
begin
  if not public.is_super_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_reason is null or char_length(trim(p_reason)) not between 10 and 500 then
    raise exception 'reason must be 10 to 500 characters' using errcode = '22023';
  end if;

  select * into t from public.teams where id = p_team_id for update;
  if not found then
    raise exception 'not found' using errcode = 'P0002';
  end if;

  perform 1 from public.submissions where team_id = p_team_id for update;
  if found then
    raise exception 'problem statement cannot change after a submission exists' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.problem_statements ps
    join public.domains d on d.id = ps.domain_id
    where ps.id = p_ps_id and ps.status = 'published' and d.status = 'published'
  ) then
    raise exception 'problem statement not available' using errcode = '22023';
  end if;

  update public.teams
  set selected_ps_id = p_ps_id,
      ps_selected_at = now(),
      updated_at = now()
  where id = p_team_id;

  perform public.write_audit(
    'registration',
    'team.change_ps',
    'team',
    p_team_id::text,
    jsonb_build_object('ps_id', t.selected_ps_id),
    jsonb_build_object('ps_id', p_ps_id, 'reason', trim(p_reason))
  );
end $$;

create or replace function public.confirm_submission_trusted(
  p_user_id uuid,
  p_intent uuid,
  p_size bigint,
  p_sha256 text,
  p_type text,
  p_filename text,
  p_scan_status text
)
returns table (
  confirmation_code text,
  version_number int,
  submitted_at timestamptz
)
language plpgsql security definer set search_path = '' as $$
begin
  if auth.role() <> 'service_role' or p_user_id is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  perform set_config('request.jwt.claim.sub', p_user_id::text, true);
  perform set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', p_user_id, 'role', 'authenticated', 'aal', 'aal1')::text,
    true
  );
  return query
    select *
    from public.confirm_submission(
      p_intent,
      p_size,
      p_sha256,
      p_type,
      p_filename,
      p_scan_status
    );
end $$;

revoke all on function public.confirm_submission(uuid, bigint, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.confirm_submission(uuid, bigint, text, text, text, text)
  to service_role;
revoke all on function public.confirm_submission_trusted(uuid, uuid, bigint, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.confirm_submission_trusted(uuid, uuid, bigint, text, text, text, text)
  to service_role;

create or replace function public.erase_team(p_team_id uuid, p_reason text)
returns table (storage_path text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_paths text[];
begin
  if auth.role() <> 'service_role'
     and (not public.is_super_admin() or not public.has_recent_admin_reauth()) then
    raise exception 'forbidden or recent MFA re-authentication required' using errcode = '42501';
  end if;
  if p_reason is null or char_length(trim(p_reason)) not between 10 and 500 then
    raise exception 'reason must be 10 to 500 characters' using errcode = '22023';
  end if;
  if not exists (select 1 from public.teams where id = p_team_id for update) then
    raise exception 'not found' using errcode = 'P0002';
  end if;

  select array_agg(paths.storage_path) into v_paths
  from (
    select sv.storage_path
    from public.submission_versions sv
    join public.submissions s on s.id = sv.submission_id
    where s.team_id = p_team_id
    union
    select ui.storage_path
    from public.upload_intents ui
    where ui.team_id = p_team_id
  ) paths;

  if v_paths is not null then
    insert into public.storage_cleanup_queue(storage_path, reason)
    select unnest(v_paths), 'team_erasure'
    on conflict (storage_path) do nothing;
  end if;

  perform set_config('app.retention_delete', 'on', true);
  delete from public.reviews r
  using public.submissions s
  where r.submission_id = s.id and s.team_id = p_team_id;

  update public.submissions set current_version_id = null where team_id = p_team_id;
  delete from public.submission_versions sv
  using public.submissions s
  where sv.submission_id = s.id and s.team_id = p_team_id;
  delete from public.submissions where team_id = p_team_id;
  delete from public.upload_intents where team_id = p_team_id;
  delete from public.submission_overrides where team_id = p_team_id;
  delete from public.teams where id = p_team_id;

  perform public.write_audit(
    'security',
    'team.erase',
    'team',
    p_team_id::text,
    null,
    jsonb_build_object('reason', trim(p_reason), 'erased_files', coalesce(array_length(v_paths, 1), 0))
  );

  if v_paths is not null then
    return query select unnest(v_paths);
  end if;
end $$;

revoke all on function public.erase_team(uuid, text) from public, anon;
grant execute on function public.erase_team(uuid, text) to authenticated, service_role;

create or replace function public.admin_search_submissions(
  p_query text,
  p_status text,
  p_page int,
  p_page_size int
)
returns table (
  id uuid,
  status text,
  confirmation_code text,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  team_name text,
  ps_number int,
  ps_title text,
  total_count bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_page int := greatest(1, least(coalesce(p_page, 1), 100000));
  v_size int := greatest(1, least(coalesce(p_page_size, 50), 50));
  v_query text := coalesce(trim(p_query), '');
  v_status text := coalesce(p_status, 'all');
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_status not in ('all', 'submitted', 'under_review', 'selected', 'rejected') then
    raise exception 'invalid status filter' using errcode = '22023';
  end if;
  if char_length(v_query) > 200 then
    raise exception 'search query too long' using errcode = '22023';
  end if;

  return query
  with filtered as (
    select
      s.id,
      s.status::text as status,
      s.confirmation_code,
      s.submitted_at,
      s.reviewed_at,
      t.team_name::text as team_name,
      ps.ps_number,
      ps.title as ps_title
    from public.submissions s
    join public.teams t on t.id = s.team_id
    left join public.problem_statements ps on ps.id = t.selected_ps_id
    where (v_status = 'all' or s.status::text = v_status)
      and (
        v_query = ''
        or s.confirmation_code ilike '%' || v_query || '%'
        or t.team_name::text ilike '%' || v_query || '%'
      )
  ),
  counted as (
    select count(*)::bigint as total_count from filtered
  ),
  page_rows as (
    select *
    from filtered
    order by submitted_at desc nulls last, id desc
    offset (v_page - 1) * v_size
    limit v_size
  )
  select page_rows.*, counted.total_count
  from page_rows cross join counted;
end $$;

revoke all on function public.admin_search_submissions(text, text, int, int)
  from public, anon;
grant execute on function public.admin_search_submissions(text, text, int, int)
  to authenticated;
