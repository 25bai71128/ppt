-- Close database-boundary gaps found during the security review.

create or replace function public.has_recent_admin_reauth()
returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_claims jsonb := coalesce(auth.jwt(), '{}'::jsonb);
  v_latest_totp bigint := 0;
  v_earliest_auth bigint := 9223372036854775807;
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
    if coalesce(v_entry ->> 'timestamp', '') ~ '^[0-9]{1,12}$' then
      v_timestamp := (v_entry ->> 'timestamp')::bigint;
      if v_timestamp <= v_now then
        v_earliest_auth := least(v_earliest_auth, v_timestamp);
        if v_entry ->> 'method' = 'totp' then
          v_latest_totp := greatest(v_latest_totp, v_timestamp);
        end if;
      end if;
    end if;
  end loop;

  return v_earliest_auth <> 9223372036854775807
     and v_earliest_auth >= v_now - 28800
     and v_latest_totp >= v_now - 600
     and v_latest_totp <= v_now;
end $$;

revoke all on function public.has_recent_admin_reauth() from public, anon;
grant execute on function public.has_recent_admin_reauth() to authenticated, service_role;

create or replace function public.has_valid_admin_session()
returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_claims jsonb := coalesce(auth.jwt(), '{}'::jsonb);
  v_earliest_auth bigint := 9223372036854775807;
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
    if coalesce(v_entry ->> 'timestamp', '') ~ '^[0-9]{1,12}$' then
      v_timestamp := (v_entry ->> 'timestamp')::bigint;
      if v_timestamp <= v_now then
        v_earliest_auth := least(v_earliest_auth, v_timestamp);
      end if;
    end if;
  end loop;

  return v_earliest_auth <> 9223372036854775807
     and v_earliest_auth >= v_now - 28800;
end $$;

revoke all on function public.has_valid_admin_session() from public, anon;
grant execute on function public.has_valid_admin_session() to authenticated, service_role;

create or replace function public.trg_set_content_updated_at()
returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_table_name = 'problem_statements' then
    if new.status = 'published' and new.published_at is null then
      new.published_at := now();
    end if;
  end if;
  return new;
end $$;

create or replace function public.request_upload_intent(p_size bigint, p_ext text)
returns table (
  intent_id uuid,
  storage_path text,
  expires_at timestamptz
)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  t public.teams;
  s public.submissions;
  v_max bigint;
  v_open_count int;
  v_sub_folder uuid;
  v_path text;
  v_id uuid;
  v_exp timestamptz;
begin
  if v_uid is null then
    raise exception 'unauthenticated' using errcode = '28000';
  end if;
  if not exists (
    select 1 from auth.users
    where id = v_uid and email_confirmed_at is not null
  ) then
    raise exception 'verify your email first' using errcode = '42501';
  end if;

  select * into t
  from public.teams
  where leader_user_id = v_uid
  for update;
  if not found then
    raise exception 'team not found' using errcode = 'P0002';
  end if;
  if t.selected_ps_id is null then
    raise exception 'select a problem statement first' using errcode = '42501';
  end if;
  if not (public.window_open('submission') or public.has_override(t.id)) then
    raise exception 'submissions are closed' using errcode = '42501';
  end if;

  select * into s from public.submissions where team_id = t.id;
  if found and s.status in ('selected', 'rejected') and not public.has_override(t.id) then
    raise exception 'decision is final' using errcode = '42501';
  end if;
  if p_ext not in ('pdf', 'pptx') then
    raise exception 'unsupported extension' using errcode = '22023';
  end if;

  select (value #>> '{}')::bigint into v_max
  from public.site_settings where key = 'max_file_bytes';
  if p_size is null or p_size <= 0 or p_size > coalesce(v_max, 26214400) then
    raise exception 'file too large' using errcode = '22023';
  end if;

  select count(*) into v_open_count
  from public.upload_intents
  where team_id = t.id
    and consumed_at is null
    and upload_intents.expires_at > now();
  if v_open_count >= 3 then
    raise exception 'too many open upload intents' using errcode = '42901';
  end if;

  v_sub_folder := coalesce(s.id, gen_random_uuid());
  v_path := t.id::text || '/' || v_sub_folder::text || '/' ||
    gen_random_uuid()::text || '.' || p_ext;

  insert into public.upload_intents(team_id, storage_path, declared_size, declared_ext, created_by)
  values (t.id, v_path, p_size, p_ext, v_uid)
  returning id, upload_intents.expires_at into v_id, v_exp;

  return query select v_id, v_path, v_exp;
end $$;

revoke all on function public.request_upload_intent(bigint, text) from public, anon;
grant execute on function public.request_upload_intent(bigint, text) to authenticated;

create or replace function public.assert_team_member_payload(p_members jsonb)
returns void
language plpgsql immutable security definer set search_path = '' as $$
declare
  v_member jsonb;
  v_name text;
  v_email text;
  v_affiliation text;
begin
  if jsonb_typeof(p_members) is distinct from 'array' then
    raise exception 'team members must be an array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_members) not between 2 and 4 then
    raise exception 'team size must be 2 to 4' using errcode = '23514';
  end if;

  for v_member in select value from jsonb_array_elements(p_members)
  loop
    if jsonb_typeof(v_member) is distinct from 'object' then
      raise exception 'invalid team member data' using errcode = '22023';
    end if;
    if not (v_member ?& array['full_name', 'email', 'is_leader', 'declares_girl'])
       or exists (
         select 1
         from jsonb_object_keys(v_member) as member_key(key)
         where member_key.key not in ('full_name', 'email', 'is_leader', 'declares_girl', 'affiliation')
       ) then
      raise exception 'invalid team member data' using errcode = '22023';
    end if;

    if jsonb_typeof(v_member -> 'full_name') is distinct from 'string'
       or jsonb_typeof(v_member -> 'email') is distinct from 'string'
       or jsonb_typeof(v_member -> 'is_leader') is distinct from 'boolean'
       or jsonb_typeof(v_member -> 'declares_girl') is distinct from 'boolean' then
      raise exception 'invalid team member data' using errcode = '22023';
    end if;

    v_name := trim(v_member ->> 'full_name');
    v_email := lower(trim(v_member ->> 'email'));
    if char_length(v_name) not between 2 and 100
       or char_length(v_email) > 254
       or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
      raise exception 'invalid team member name or email' using errcode = '22023';
    end if;

    if v_member ? 'affiliation' then
      if jsonb_typeof(v_member -> 'affiliation') is distinct from 'string' then
        raise exception 'invalid team member affiliation' using errcode = '22023';
      end if;
      v_affiliation := trim(v_member ->> 'affiliation');
      if char_length(v_affiliation) > 100 then
        raise exception 'team member affiliation is too long' using errcode = '22023';
      end if;
    end if;
  end loop;
end $$;

revoke all on function public.assert_team_member_payload(jsonb)
  from public, anon, authenticated;

create or replace function public.create_team(p_team_name text, p_members jsonb)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_team uuid;
  v_mem uuid;
  v_rate_allowed boolean;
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
  if p_team_name is null or char_length(trim(p_team_name)) not between 2 and 60 then
    raise exception 'team name must be 2 to 60 characters' using errcode = '22023';
  end if;
  perform public.assert_team_member_payload(p_members);

  select allowed into v_rate_allowed
  from public.rate_limit_consume('team_write_db:' || v_uid::text, 10, 3600);
  if not coalesce(v_rate_allowed, false) then
    raise exception 'team write rate limit exceeded' using errcode = '42901';
  end if;

  insert into public.teams(team_name, leader_user_id)
  values (trim(p_team_name)::extensions.citext, v_uid)
  returning id into v_team;

  for m in select value from jsonb_array_elements(p_members)
  loop
    insert into public.team_members(team_id, full_name, email, is_leader, affiliation)
    values (
      v_team,
      trim(m ->> 'full_name'),
      lower(trim(m ->> 'email'))::extensions.citext,
      (m ->> 'is_leader')::boolean,
      nullif(trim(m ->> 'affiliation'), '')
    )
    returning id into v_mem;

    insert into public.team_member_eligibility(member_id, team_id, declares_girl)
    values (v_mem, v_team, (m ->> 'declares_girl')::boolean);
  end loop;

  if not exists (
    select 1 from public.team_members
    where team_id = v_team and is_leader and lower(email::text) = v_email
  ) then
    raise exception 'leader entry must use your verified email' using errcode = '23514';
  end if;

  perform public.assert_team_valid(v_team);
  perform public.write_audit(
    'registration',
    'team.create',
    'team',
    v_team::text,
    null,
    jsonb_build_object('team_name', trim(p_team_name), 'member_count', jsonb_array_length(p_members))
  );
  return v_team;
end $$;

revoke all on function public.create_team(text, jsonb) from public, anon;
grant execute on function public.create_team(text, jsonb) to authenticated;

create or replace function public.update_team_members(p_team_id uuid, p_members jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_mem uuid;
  v_rate_allowed boolean;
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

  perform 1 from public.teams
  where id = p_team_id and leader_user_id = v_uid
  for update;
  if not found then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.submissions where team_id = p_team_id) then
    raise exception 'roster is locked after first submission' using errcode = '42501';
  end if;
  perform public.assert_team_member_payload(p_members);

  select allowed into v_rate_allowed
  from public.rate_limit_consume('team_write_db:' || v_uid::text, 10, 3600);
  if not coalesce(v_rate_allowed, false) then
    raise exception 'team write rate limit exceeded' using errcode = '42901';
  end if;

  delete from public.team_members where team_id = p_team_id;
  for m in select value from jsonb_array_elements(p_members)
  loop
    insert into public.team_members(team_id, full_name, email, is_leader, affiliation)
    values (
      p_team_id,
      trim(m ->> 'full_name'),
      lower(trim(m ->> 'email'))::extensions.citext,
      (m ->> 'is_leader')::boolean,
      nullif(trim(m ->> 'affiliation'), '')
    )
    returning id into v_mem;

    insert into public.team_member_eligibility(member_id, team_id, declares_girl)
    values (v_mem, p_team_id, (m ->> 'declares_girl')::boolean);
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

revoke all on function public.update_team_members(uuid, jsonb) from public, anon;
grant execute on function public.update_team_members(uuid, jsonb) to authenticated;

create or replace function public.grant_override(
  p_team_id uuid,
  p_hours int,
  p_reason text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
  v_exp timestamptz;
begin
  if not public.is_super_admin() or not public.has_recent_admin_reauth() then
    raise exception 'forbidden or recent MFA re-authentication required' using errcode = '42501';
  end if;
  if p_hours is null or p_hours not between 1 and 24 then
    raise exception 'override hours must be 1 to 24' using errcode = '22023';
  end if;
  if p_reason is null or char_length(trim(p_reason)) not between 10 and 500 then
    raise exception 'reason must be 10 to 500 characters' using errcode = '22023';
  end if;
  perform 1 from public.teams where id = p_team_id for update;
  if not found then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  if exists (
    select 1
    from public.submission_overrides
    where team_id = p_team_id and expires_at > now()
  ) then
    raise exception 'an active override already exists' using errcode = '23505';
  end if;

  v_exp := now() + make_interval(hours => p_hours);
  insert into public.submission_overrides(team_id, reason, granted_by, expires_at)
  values (p_team_id, trim(p_reason), v_uid, v_exp)
  returning id into v_id;

  perform public.write_audit(
    'settings',
    'override.grant',
    'team',
    p_team_id::text,
    null,
    jsonb_build_object(
      'override_id', v_id,
      'hours', p_hours,
      'expires_at', v_exp,
      'reason', trim(p_reason)
    )
  );
  return v_id;
end $$;

revoke all on function public.grant_override(uuid, int, text) from public, anon;
grant execute on function public.grant_override(uuid, int, text) to authenticated;

create or replace function public.change_problem_statement(
  p_team_id uuid,
  p_ps_id uuid,
  p_reason text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.teams;
begin
  if not public.is_super_admin() or not public.has_recent_admin_reauth() then
    raise exception 'forbidden or recent MFA re-authentication required' using errcode = '42501';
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
    select 1
    from public.problem_statements ps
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

revoke all on function public.change_problem_statement(uuid, uuid, text) from public, anon;
grant execute on function public.change_problem_statement(uuid, uuid, text) to authenticated;

create or replace function public.admin_correct_eligibility(
  p_member_id uuid,
  p_declares_girl boolean,
  p_reason text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_team uuid;
begin
  if not public.is_super_admin() or not public.has_recent_admin_reauth() then
    raise exception 'forbidden or recent MFA re-authentication required' using errcode = '42501';
  end if;
  if p_reason is null or char_length(trim(p_reason)) not between 10 and 500 then
    raise exception 'reason must be 10 to 500 characters' using errcode = '22023';
  end if;

  select team_id into v_team
  from public.team_members
  where id = p_member_id
  for update;
  if not found then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  update public.team_member_eligibility
  set declares_girl = p_declares_girl,
      declared_at = now()
  where member_id = p_member_id;
  perform public.assert_team_valid(v_team);
  perform public.write_audit(
    'registration',
    'eligibility.correct',
    'team',
    v_team::text,
    null,
    jsonb_build_object('reason', trim(p_reason))
  );
end $$;

revoke all on function public.admin_correct_eligibility(uuid, boolean, text)
  from public, anon;
grant execute on function public.admin_correct_eligibility(uuid, boolean, text)
  to authenticated;

create or replace function public.set_setting(p_key text, p_value jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_super_only boolean := p_key in (
    'registration_opens_at',
    'registration_closes_at',
    'submission_closes_at',
    'max_file_bytes',
    'results_visible'
  );
  v_allowed boolean := v_super_only or p_key in ('event_name', 'event_timezone', 'event_tagline');
  v_ts timestamptz;
  v_bytes bigint;
  v_bool boolean;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not v_allowed then
    raise exception 'unknown setting key' using errcode = '22023';
  end if;
  if v_super_only and (
    not public.is_super_admin() or not public.has_recent_admin_reauth()
  ) then
    raise exception 'super admin and recent MFA re-authentication required'
      using errcode = '42501';
  end if;

  if p_key in ('registration_opens_at', 'registration_closes_at', 'submission_closes_at') then
    if jsonb_typeof(p_value) is distinct from 'string' then
      raise exception 'invalid timestamp' using errcode = '22023';
    end if;
    v_ts := (p_value #>> '{}')::timestamptz;
    if v_ts is null then
      raise exception 'invalid timestamp' using errcode = '22023';
    end if;
  elsif p_key = 'max_file_bytes' then
    if jsonb_typeof(p_value) is distinct from 'number' then
      raise exception 'invalid max_file_bytes' using errcode = '22023';
    end if;
    v_bytes := (p_value #>> '{}')::bigint;
    if v_bytes is null or v_bytes < 1048576 or v_bytes > 26214400 then
      raise exception 'max_file_bytes must be between 1MB and 25MB' using errcode = '22023';
    end if;
  elsif p_key = 'results_visible' then
    if jsonb_typeof(p_value) is distinct from 'boolean' then
      raise exception 'results_visible must be boolean' using errcode = '22023';
    end if;
    v_bool := (p_value #>> '{}')::boolean;
  elsif p_key = 'event_timezone' then
    if jsonb_typeof(p_value) is distinct from 'string'
       or not exists (
         select 1
         from pg_catalog.pg_timezone_names
         where name = p_value #>> '{}'
       ) then
      raise exception 'invalid event timezone' using errcode = '22023';
    end if;
  elsif jsonb_typeof(p_value) is distinct from 'string'
     or char_length(trim(p_value #>> '{}')) < 2 then
    raise exception 'invalid text setting' using errcode = '22023';
  end if;

  update public.site_settings
  set value = case
        when p_key in ('registration_opens_at', 'registration_closes_at', 'submission_closes_at')
          then to_jsonb(v_ts)
        else p_value
      end,
      updated_by = v_uid,
      updated_at = now()
  where key = p_key;
  if not found then
    raise exception 'setting not found' using errcode = 'P0002';
  end if;
end $$;

revoke all on function public.set_setting(text, jsonb) from public, anon;
grant execute on function public.set_setting(text, jsonb) to authenticated;

create or replace function public.review_submission(
  p_submission uuid,
  p_decision text,
  p_note text,
  p_expected_version int
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.submissions;
  v_new public.submission_status;
begin
  if not public.is_admin() or not public.has_valid_admin_session() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('under_review', 'selected', 'rejected') then
    raise exception 'invalid decision' using errcode = '22023';
  end if;

  select * into s from public.submissions where id = p_submission for update;
  if not found then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  if s.row_version is distinct from p_expected_version then
    raise exception 'changed by someone else' using errcode = '40001';
  end if;

  v_new := p_decision::public.submission_status;
  if s.status in ('selected', 'rejected') and not public.is_super_admin() then
    raise exception 'final decision: Super Admin only' using errcode = '42501';
  end if;
  if s.status = v_new then
    raise exception 'no change' using errcode = '22023';
  end if;

  update public.reviews
  set superseded_at = now()
  where submission_id = s.id and superseded_at is null;
  if p_decision in ('selected', 'rejected') then
    insert into public.reviews(submission_id, reviewer_id, decision, internal_note)
    values (s.id, (select auth.uid()), p_decision, nullif(left(trim(coalesce(p_note, '')), 2000), ''));
  end if;
  update public.submissions
  set status = v_new,
      row_version = row_version + 1,
      reviewed_at = case when p_decision in ('selected', 'rejected') then now() else null end
  where id = s.id;

  perform public.write_audit(
    'review',
    'review.' || p_decision,
    'submission',
    s.id::text,
    jsonb_build_object('status', s.status),
    jsonb_build_object('status', v_new)
  );
end $$;

revoke all on function public.review_submission(uuid, text, text, int) from public, anon;
grant execute on function public.review_submission(uuid, text, text, int) to authenticated;

create or replace function public.export_decisions(p_decision text)
returns table (team_name text, leader_email text, decision text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_count bigint;
  v_rate_allowed boolean;
begin
  if not public.is_admin() or not public.has_recent_admin_reauth() then
    raise exception 'forbidden or recent MFA re-authentication required' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('selected', 'rejected', 'both') then
    raise exception 'invalid export filter' using errcode = '22023';
  end if;

  select allowed into v_rate_allowed
  from public.rate_limit_consume(
    'admin_export_db:' || auth.uid()::text,
    5,
    3600
  );
  if not coalesce(v_rate_allowed, false) then
    raise exception 'export rate limit exceeded' using errcode = '42901';
  end if;

  select count(*) into v_count
  from public.submissions s
  join public.teams t on t.id = s.team_id
  join public.team_members m on m.team_id = t.id and m.is_leader = true
  where (p_decision = 'both' and s.status in ('selected', 'rejected'))
     or (p_decision <> 'both' and s.status::text = p_decision);
  if v_count > 900 then
    raise exception 'export exceeds the supported 900-row limit' using errcode = '54000';
  end if;

  return query
    select t.team_name::text, m.email::text, s.status::text
    from public.submissions s
    join public.teams t on t.id = s.team_id
    join public.team_members m on m.team_id = t.id and m.is_leader = true
    where (p_decision = 'both' and s.status in ('selected', 'rejected'))
       or (p_decision <> 'both' and s.status::text = p_decision)
    order by t.team_name asc;

  perform public.write_audit(
    'export',
    'submissions.export',
    'submission',
    null,
    null,
    jsonb_build_object('filter', p_decision, 'row_count', v_count)
  );
end $$;

revoke all on function public.export_decisions(text) from public, anon;
grant execute on function public.export_decisions(text) to authenticated;

drop function public.resolve_download_target(uuid);
create function public.resolve_download_target(p_version_id uuid)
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
  if v_row.scan_status <> 'clean' then
    raise exception 'not found' using errcode = 'P0002';
  end if;

  if public.is_admin() then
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

create or replace function public.confirm_submission(
  p_intent uuid,
  p_size bigint,
  p_sha256 text,
  p_type text,
  p_filename text,
  p_scan_status text default 'skipped'
)
returns table (confirmation_code text, version_number int, submitted_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_team_id uuid;
  i public.upload_intents;
  t public.teams;
  s public.submissions;
  v_next int;
  v_ver uuid;
  v_max bigint;
begin
  if p_scan_status not in ('pending', 'clean', 'flagged', 'skipped') then
    raise exception 'invalid scan status' using errcode = '22023';
  end if;

  select team_id into v_team_id
  from public.upload_intents
  where id = p_intent;
  if not found then
    raise exception 'not found' using errcode = 'P0002';
  end if;

  select * into t
  from public.teams
  where id = v_team_id and leader_user_id = v_uid
  for update;
  if not found then
    raise exception 'not found' using errcode = 'P0002';
  end if;

  select * into i from public.upload_intents where id = p_intent for update;
  if not found or i.team_id <> t.id then
    raise exception 'not found' using errcode = 'P0002';
  end if;

  if i.consumed_at is not null then
    return query
      select s2.confirmation_code, v.version_number, v.uploaded_at
      from public.submission_versions v
      join public.submissions s2 on s2.id = v.submission_id
      where v.storage_path = i.storage_path;
    return;
  end if;
  if i.expires_at < now() then
    raise exception 'upload intent expired' using errcode = '42501';
  end if;
  if not (public.window_open('submission') or public.has_override(t.id)) then
    raise exception 'submissions are closed' using errcode = '42501';
  end if;
  if t.selected_ps_id is null then
    raise exception 'select a problem statement first' using errcode = '42501';
  end if;

  select (value #>> '{}')::bigint into v_max
  from public.site_settings where key = 'max_file_bytes';
  if p_size > coalesce(v_max, 26214400) or p_size <= 0 then
    raise exception 'file too large' using errcode = '22023';
  end if;
  if p_type <> i.declared_ext then
    raise exception 'file type mismatch' using errcode = '22023';
  end if;

  insert into public.submissions(team_id)
  values (t.id)
  on conflict (team_id) do nothing;
  select * into s from public.submissions where team_id = t.id for update;
  if s.status in ('selected', 'rejected') and not public.has_override(t.id) then
    raise exception 'decision is final' using errcode = '42501';
  end if;

  select coalesce(max(x.version_number), 0) + 1 into v_next
  from public.submission_versions x
  where x.submission_id = s.id;
  insert into public.submission_versions(
    submission_id, version_number, storage_path, original_filename,
    detected_type, size_bytes, sha256, scan_status, uploaded_by
  )
  values (
    s.id, v_next, i.storage_path, left(p_filename, 150),
    p_type, p_size, p_sha256, p_scan_status, v_uid
  )
  returning id into v_ver;

  update public.reviews
  set superseded_at = now()
  where submission_id = s.id and superseded_at is null;
  update public.submissions
  set current_version_id = v_ver,
      status = 'submitted',
      submitted_at = now(),
      reviewed_at = null,
      row_version = row_version + 1
  where id = s.id;
  update public.upload_intents set consumed_at = now() where id = i.id;

  perform public.write_audit(
    'registration',
    'submission.version',
    'submission',
    s.id::text,
    null,
    jsonb_build_object('version', v_next, 'type', p_type, 'size', p_size)
  );
  return query select s.confirmation_code, v_next, now();
end $$;

revoke all on function public.write_audit(text, text, text, text, jsonb, jsonb)
  from public, anon, authenticated;
