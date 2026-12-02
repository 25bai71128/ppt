-- Migration 0003: Overrides, Submissions, Versions, Intents, Reviews, Core RPCs & Storage
-- Specification v1.1 §5, §7.4, §7.5, §7.6, §8, §9

create table public.submission_overrides (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete restrict,
  reason text not null check (char_length(reason) between 10 and 500),
  granted_by uuid not null references auth.users(id),
  expires_at timestamptz not null check (expires_at <= now() + interval '24 hours'),
  created_at timestamptz not null default now()
);

create index idx_overrides_team_expires on public.submission_overrides(team_id, expires_at desc);

alter table public.submission_overrides enable row level security;
grant select on public.submission_overrides to authenticated;
create policy overrides_admin on public.submission_overrides
  for select to authenticated using (public.is_admin());

create function public.has_override(p_team uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.submission_overrides
    where team_id = p_team and expires_at > now()
  );
$$;

create function public.grant_override(p_team_id uuid, p_hours int, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
  v_exp timestamptz;
begin
  if not public.is_super_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_hours is null or p_hours not between 1 and 24 then
    raise exception 'override hours must be 1 to 24' using errcode = '22023';
  end if;
  if p_reason is null or char_length(trim(p_reason)) not between 10 and 500 then
    raise exception 'reason must be 10 to 500 characters' using errcode = '22023';
  end if;
  if not exists (select 1 from public.teams where id = p_team_id) then
    raise exception 'not found' using errcode = 'P0002';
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
    jsonb_build_object('override_id', v_id, 'hours', p_hours, 'expires_at', v_exp, 'reason', trim(p_reason))
  );

  return v_id;
end $$;

grant execute on function public.grant_override(uuid, int, text) to authenticated;

create type public.submission_status as enum ('submitted', 'under_review', 'selected', 'rejected');

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null unique references public.teams(id) on delete restrict,
  status public.submission_status not null default 'submitted',
  current_version_id uuid,
  confirmation_code text not null unique default upper(encode(extensions.gen_random_bytes(5), 'hex')),
  submitted_at timestamptz,
  reviewed_at timestamptz,
  row_version int not null default 1
);

create table public.submission_versions (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions(id) on delete restrict,
  version_number int not null,
  storage_path text not null unique,
  original_filename text not null check (char_length(original_filename) <= 150),
  detected_type text not null check (detected_type in ('pdf', 'pptx')),
  size_bytes bigint not null check (size_bytes > 0),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  scan_status text not null default 'pending' check (scan_status in ('pending', 'clean', 'flagged', 'skipped')),
  uploaded_by uuid not null references auth.users(id),
  uploaded_at timestamptz not null default now(),
  unique (submission_id, version_number)
);

alter table public.submissions add constraint fk_current_version
  foreign key (current_version_id) references public.submission_versions(id);

create index idx_submissions_status on public.submissions(status);
create index idx_submissions_submitted_at on public.submissions(submitted_at desc);

create function public.versions_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_setting('app.retention_delete', true) = 'on' then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'versions are immutable';
  end if;
  if (to_jsonb(new) - 'scan_status') is distinct from (to_jsonb(old) - 'scan_status') then
    raise exception 'versions are immutable';
  end if;
  return new;
end $$;

create trigger versions_no_change
  before update or delete on public.submission_versions
  for each row execute function public.versions_immutable();

create table public.upload_intents (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete restrict,
  storage_path text not null unique,
  declared_size bigint not null,
  declared_ext text not null check (declared_ext in ('pdf', 'pptx')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 minutes',
  consumed_at timestamptz
);

create index idx_upload_intents_team_open on public.upload_intents(team_id, expires_at) where consumed_at is null;

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions(id) on delete restrict,
  reviewer_id uuid not null references auth.users(id),
  decision text not null check (decision in ('selected', 'rejected')),
  internal_note text check (char_length(internal_note) <= 2000),
  created_at timestamptz not null default now(),
  superseded_at timestamptz
);

create unique index one_active_review on public.reviews(submission_id) where superseded_at is null;

alter table public.submissions enable row level security;
alter table public.submission_versions enable row level security;
alter table public.upload_intents enable row level security;
alter table public.reviews enable row level security;

grant select on public.submissions, public.submission_versions, public.reviews to authenticated;

create policy sub_admin on public.submissions for select to authenticated using (public.is_admin());
create policy ver_admin on public.submission_versions for select to authenticated using (public.is_admin());
create policy rev_admin on public.reviews for select to authenticated using (public.is_admin());

create function public.change_problem_statement(p_team_id uuid, p_ps_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.teams;
  s public.submissions;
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

  select * into s from public.submissions where team_id = p_team_id;
  if found and s.status in ('selected', 'rejected') and not public.has_override(p_team_id) then
    raise exception 'cannot change problem statement after final decision without override' using errcode = '42501';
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

grant execute on function public.change_problem_statement(uuid, uuid, text) to authenticated;

create function public.my_submission()
returns table (
  status text,
  confirmation_code text,
  submitted_at timestamptz,
  version_number int,
  original_filename text
)
language sql stable security definer set search_path = '' as $$
  select
    case
      when s.status in ('selected', 'rejected')
        and not coalesce((select (value #>> '{}')::boolean from public.site_settings where key = 'results_visible'), true)
      then 'under_review'
      else s.status::text
    end,
    s.confirmation_code,
    s.submitted_at,
    v.version_number,
    v.original_filename
  from public.submissions s
  join public.teams t on t.id = s.team_id
  join public.submission_versions v on v.id = s.current_version_id
  where t.leader_user_id = (select auth.uid());
$$;

create function public.my_versions()
returns table (
  version_number int,
  original_filename text,
  uploaded_at timestamptz,
  size_bytes bigint
)
language sql stable security definer set search_path = '' as $$
  select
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

grant execute on function public.my_submission(), public.my_versions() to authenticated;

create function public.request_upload_intent(p_size bigint, p_ext text)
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

  if not exists (select 1 from auth.users where id = v_uid and email_confirmed_at is not null) then
    raise exception 'verify your email first' using errcode = '42501';
  end if;

  select * into t from public.teams where leader_user_id = v_uid;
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

  select (value #>> '{}')::bigint into v_max from public.site_settings where key = 'max_file_bytes';
  if p_size is null or p_size <= 0 or p_size > coalesce(v_max, 26214400) then
    raise exception 'file too large' using errcode = '22023';
  end if;

  select count(*) into v_open_count
  from public.upload_intents
  where team_id = t.id and consumed_at is null and upload_intents.expires_at > now();

  if v_open_count >= 3 then
    raise exception 'too many open upload intents' using errcode = '42901';
  end if;

  v_sub_folder := coalesce(s.id, gen_random_uuid());
  v_path := t.id::text || '/' || v_sub_folder::text || '/' || gen_random_uuid()::text || '.' || p_ext;

  insert into public.upload_intents(team_id, storage_path, declared_size, declared_ext, created_by)
  values (t.id, v_path, p_size, p_ext, v_uid)
  returning id, upload_intents.expires_at into v_id, v_exp;

  return query select v_id, v_path, v_exp;
end $$;

grant execute on function public.request_upload_intent(bigint, text) to authenticated;

create function public.confirm_submission(
  p_intent uuid,
  p_size bigint,
  p_sha256 text,
  p_type text,
  p_filename text,
  p_scan_status text default 'skipped'
)
returns table (
  confirmation_code text,
  version_number int,
  submitted_at timestamptz
)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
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

  select * into i from public.upload_intents where id = p_intent for update;
  if not found then
    raise exception 'not found' using errcode = 'P0002';
  end if;

  select * into t from public.teams where id = i.team_id and leader_user_id = v_uid;
  if not found then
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

  select (value #>> '{}')::bigint into v_max from public.site_settings where key = 'max_file_bytes';
  if p_size > coalesce(v_max, 26214400) or p_size <= 0 then
    raise exception 'file too large' using errcode = '22023';
  end if;

  if p_type <> i.declared_ext then
    raise exception 'file type mismatch' using errcode = '22023';
  end if;

  insert into public.submissions(team_id) values (t.id) on conflict (team_id) do nothing;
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

  update public.upload_intents
  set consumed_at = now()
  where id = i.id;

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

grant execute on function public.confirm_submission(uuid, bigint, text, text, text, text) to authenticated;

create function public.review_submission(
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
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if p_decision not in ('under_review', 'selected', 'rejected') then
    raise exception 'invalid decision' using errcode = '22023';
  end if;

  select * into s from public.submissions where id = p_submission for update;
  if not found then
    raise exception 'not found' using errcode = 'P0002';
  end if;

  if s.row_version <> p_expected_version then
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

grant execute on function public.review_submission(uuid, text, text, int) to authenticated;

create function public.export_decisions(p_decision text)
returns table (
  team_name text,
  leader_email text,
  decision text
)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_count int;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_decision not in ('selected', 'rejected', 'both') then
    raise exception 'invalid export filter' using errcode = '22023';
  end if;

  return query
    select
      t.team_name::text,
      m.email::text,
      s.status::text
    from public.submissions s
    join public.teams t on t.id = s.team_id
    join public.team_members m on m.team_id = t.id and m.is_leader = true
    where (p_decision = 'both' and s.status in ('selected', 'rejected'))
       or (p_decision <> 'both' and s.status::text = p_decision)
    order by t.team_name asc;

  get diagnostics v_count = row_count;

  perform public.write_audit(
    'export',
    'submissions.export',
    'submission',
    null,
    null,
    jsonb_build_object('filter', p_decision, 'row_count', v_count)
  );
end $$;

grant execute on function public.export_decisions(text) to authenticated;

create function public.resolve_download_target(p_version_id uuid)
returns table (
  storage_path text,
  original_filename text,
  detected_type text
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
    t.leader_user_id
  into v_row
  from public.submission_versions v
  join public.submissions s on s.id = v.submission_id
  join public.teams t on t.id = s.team_id
  where v.id = p_version_id;

  if not found then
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
  elsif v_row.leader_user_id <> v_uid then
    raise exception 'not found' using errcode = 'P0002';
  end if;

  return query select v_row.storage_path, v_row.original_filename, v_row.detected_type;
end $$;

grant execute on function public.resolve_download_target(uuid) to authenticated;

create function public.grant_admin(p_target_user_id uuid, p_role public.admin_role) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_old public.admin_role;
begin
  if not public.is_super_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.users where id = p_target_user_id and email_confirmed_at is not null) then
    raise exception 'target user not found or unverified' using errcode = 'P0002';
  end if;

  select role into v_old from public.admin_users where user_id = p_target_user_id;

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

grant execute on function public.grant_admin(uuid, public.admin_role) to authenticated;

create table public.rate_limit_buckets (
  bucket_key text primary key,
  count int not null default 0,
  reset_at timestamptz not null
);

alter table public.rate_limit_buckets enable row level security;

create function public.rate_limit_consume(p_key text, p_limit int, p_window_seconds int)
returns table (allowed boolean, remaining int, retry_after_seconds int)
language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamptz := now();
  v_row public.rate_limit_buckets;
begin
  insert into public.rate_limit_buckets(bucket_key, count, reset_at)
  values (p_key, 1, v_now + make_interval(secs => p_window_seconds))
  on conflict (bucket_key) do update
    set count = case
          when public.rate_limit_buckets.reset_at <= v_now then 1
          else public.rate_limit_buckets.count + 1
        end,
        reset_at = case
          when public.rate_limit_buckets.reset_at <= v_now then v_now + make_interval(secs => p_window_seconds)
          else public.rate_limit_buckets.reset_at
        end
  returning * into v_row;

  if v_row.count > p_limit then
    return query select false, 0, greatest(1, ceil(extract(epoch from (v_row.reset_at - v_now)))::int);
  else
    return query select true, greatest(0, p_limit - v_row.count), 0;
  end if;
end $$;

revoke all on function public.rate_limit_consume(text, int, int) from public, anon, authenticated;
grant execute on function public.rate_limit_consume(text, int, int) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'submissions',
  'submissions',
  false,
  26214400,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = 26214400,
    allowed_mime_types = array[
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    ];
