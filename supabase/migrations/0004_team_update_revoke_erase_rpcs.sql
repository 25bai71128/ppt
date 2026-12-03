-- Migration 0004: Roster Update, Revoke Admin, and Team Erasure RPCs
-- Specification v1.1 §5, §7.3, §11
-- Note: Run this migration in the Supabase Dashboard SQL Editor if MCP elicitation cancels DDL containing DELETE statements.

create or replace function public.update_team_members(p_team_id uuid, p_members jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_mem uuid;
  m jsonb;
begin
  if v_uid is null then
    raise exception 'unauthenticated' using errcode = '28000';
  end if;

  select lower(email) into v_email
  from auth.users
  where id = v_uid and email_confirmed_at is not null;

  if v_email is null then
    raise exception 'verify your email first' using errcode = '42501';
  end if;

  if not public.window_open('registration') then
    raise exception 'registration is closed' using errcode = '42501';
  end if;

  perform 1 from public.teams where id = p_team_id and leader_user_id = v_uid for update;
  if not found then
    raise exception 'not found' using errcode = 'P0002';
  end if;

  if exists (select 1 from public.submissions where team_id = p_team_id) then
    raise exception 'roster is locked after first submission' using errcode = '42501';
  end if;

  if jsonb_typeof(p_members) <> 'array' or jsonb_array_length(p_members) not between 2 and 4 then
    raise exception 'team size must be 2 to 4' using errcode = '23514';
  end if;

  delete from public.team_members where team_id = p_team_id;

  for m in select value from jsonb_array_elements(p_members) loop
    insert into public.team_members(team_id, full_name, email, is_leader, affiliation)
    values (
      p_team_id,
      trim(m->>'full_name'),
      lower(trim(m->>'email'))::extensions.citext,
      coalesce((m->>'is_leader')::boolean, false),
      nullif(trim(m->>'affiliation'), '')
    )
    returning id into v_mem;

    insert into public.team_member_eligibility(member_id, team_id, declares_girl)
    values (v_mem, p_team_id, coalesce((m->>'declares_girl')::boolean, false));
  end loop;

  if not exists (
    select 1 from public.team_members
    where team_id = p_team_id and is_leader and lower(email::text) = v_email
  ) then
    raise exception 'leader entry must use your verified email' using errcode = '23514';
  end if;

  perform public.assert_team_valid(p_team_id);

  perform public.write_audit(
    'registration',
    'team.members_update',
    'team',
    p_team_id::text,
    null,
    jsonb_build_object('member_count', jsonb_array_length(p_members))
  );
end $$;

grant execute on function public.update_team_members(uuid, jsonb) to authenticated;

create or replace function public.revoke_admin(p_target_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.admin_role;
  v_super_count int;
begin
  if not public.is_super_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select role into v_old from public.admin_users where user_id = p_target_user_id for update;
  if not found then
    raise exception 'not found' using errcode = 'P0002';
  end if;

  if v_old = 'super_admin' then
    select count(*) into v_super_count from public.admin_users where role = 'super_admin';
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

grant execute on function public.revoke_admin(uuid) to authenticated;

create or replace function public.erase_team(p_team_id uuid, p_reason text)
returns table (storage_path text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_paths text[];
begin
  if not public.is_super_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_reason is null or char_length(trim(p_reason)) not between 10 and 500 then
    raise exception 'reason must be 10 to 500 characters' using errcode = '22023';
  end if;
  if not exists (select 1 from public.teams where id = p_team_id) then
    raise exception 'not found' using errcode = 'P0002';
  end if;

  select array_agg(sv.storage_path) into v_paths
  from public.submission_versions sv
  join public.submissions s on s.id = sv.submission_id
  where s.team_id = p_team_id;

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

grant execute on function public.erase_team(uuid, text) to authenticated;
