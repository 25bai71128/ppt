-- Migration 0001: Hygiene, Roles, Audit Log, Site Settings & Time Windows
-- Specification v1.1 §7.1, §7.2, §7.7

-- 0. Hygiene
create extension if not exists citext with schema extensions;
create extension if not exists pgcrypto with schema extensions;

alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;
alter default privileges for role postgres revoke execute on functions from public;

-- 1. Roles live ONLY here: never in profiles, never in user_metadata
create type public.admin_role as enum ('admin', 'super_admin');

create table public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role public.admin_role not null,
  granted_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

alter table public.admin_users enable row level security; -- no policies, no grants

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admin_users a
    where a.user_id = (select auth.uid())
  )
  and coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2';
$$;

create function public.is_super_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admin_users a
    where a.user_id = (select auth.uid())
      and a.role = 'super_admin'
  )
  and coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2';
$$;

-- Narrow helper so an admin at AAL1 can be routed to /admin/mfa without exposing admin_users
create function public.has_admin_account() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admin_users a
    where a.user_id = (select auth.uid())
  );
$$;

grant execute on function public.is_admin(), public.is_super_admin(), public.has_admin_account() to authenticated;

-- 7. Audit log: append-only at the database, written inside the same transaction as the action
create table public.audit_logs (
  id bigint generated always as identity primary key,
  category text not null check (category in ('registration', 'content', 'review', 'export', 'settings', 'security')),
  actor_id uuid,
  action text not null,
  entity_type text not null,
  entity_id text,
  before_data jsonb,
  after_data jsonb,
  request_id text,
  created_at timestamptz not null default now()
);

create index idx_audit_logs_created_at on public.audit_logs(created_at desc);
create index idx_audit_logs_category on public.audit_logs(category);

alter table public.audit_logs enable row level security;
grant select on public.audit_logs to authenticated;

create policy audit_read on public.audit_logs for select to authenticated
  using (public.is_super_admin() or (public.is_admin() and category <> 'security'));

create function public.audit_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'audit_logs is append-only';
end $$;

create trigger audit_no_change
  before update or delete on public.audit_logs
  for each row execute function public.audit_immutable();

create trigger audit_no_truncate
  before truncate on public.audit_logs
  for each statement execute function public.audit_immutable();

create function public.write_audit(
  p_category text,
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_before jsonb,
  p_after jsonb
) returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_logs(category, actor_id, action, entity_type, entity_id, before_data, after_data)
  values (p_category, (select auth.uid()), p_action, p_entity_type, p_entity_id, p_before, p_after);
$$; -- no grant to client roles; only other SECURITY DEFINER functions call it

-- 2. Settings and time windows (DB clock is the only authority)
create table public.site_settings (
  key text primary key,
  value jsonb not null,
  is_public boolean not null default false,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

alter table public.site_settings enable row level security;
grant select on public.site_settings to anon, authenticated;

create policy settings_public on public.site_settings
  for select using (is_public);

create policy settings_admin on public.site_settings
  for select to authenticated using (public.is_admin());

create function public.trg_audit_site_settings() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.write_audit(
    'settings',
    case when tg_op = 'INSERT' then 'setting.create' else 'setting.update' end,
    'site_settings',
    new.key,
    case when tg_op = 'UPDATE' then jsonb_build_object('value', old.value, 'is_public', old.is_public) else null end,
    jsonb_build_object('value', new.value, 'is_public', new.is_public)
  );
  return new;
end $$;

create trigger audit_site_settings
  after insert or update on public.site_settings
  for each row execute function public.trg_audit_site_settings();

create function public.window_open(p_kind text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(case p_kind
    when 'registration' then
      now() >= (select (value #>> '{}')::timestamptz from public.site_settings where key = 'registration_opens_at')
      and now() < (select (value #>> '{}')::timestamptz from public.site_settings where key = 'registration_closes_at')
    when 'submission' then
      now() < (select (value #>> '{}')::timestamptz from public.site_settings where key = 'submission_closes_at')
  end, false);
$$;

grant execute on function public.window_open(text) to anon, authenticated;

create function public.set_setting(p_key text, p_value jsonb) returns void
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
  if v_super_only and not public.is_super_admin() then
    raise exception 'super admin required' using errcode = '42501';
  end if;

  if p_key in ('registration_opens_at', 'registration_closes_at', 'submission_closes_at') then
    v_ts := (p_value #>> '{}')::timestamptz;
    if v_ts is null then
      raise exception 'invalid timestamp' using errcode = '22023';
    end if;
  elsif p_key = 'max_file_bytes' then
    v_bytes := (p_value #>> '{}')::bigint;
    if v_bytes is null or v_bytes < 1048576 or v_bytes > 26214400 then
      raise exception 'max_file_bytes must be between 1MB and 25MB' using errcode = '22023';
    end if;
  elsif p_key = 'results_visible' then
    v_bool := (p_value #>> '{}')::boolean;
    if v_bool is null then
      raise exception 'results_visible must be boolean' using errcode = '22023';
    end if;
  elsif jsonb_typeof(p_value) <> 'string' or char_length(trim(p_value #>> '{}')) < 2 then
    raise exception 'invalid text setting' using errcode = '22023';
  end if;

  update public.site_settings
  set value = p_value,
      updated_by = v_uid,
      updated_at = now()
  where key = p_key;

  if not found then
    raise exception 'setting not found' using errcode = 'P0002';
  end if;
end $$;

grant execute on function public.set_setting(text, jsonb) to authenticated;

-- Seed default settings (§3 defaults; audit trigger records initial seed with actor_id = null)
insert into public.site_settings (key, value, is_public) values
  ('event_name', '"CU × IDC Innovation Hackathon"'::jsonb, true),
  ('event_timezone', '"Asia/Kolkata"'::jsonb, true),
  ('event_tagline', '"Register your 2–4 member team, choose a problem statement, and submit your solution deck."'::jsonb, true),
  ('registration_opens_at', '"2026-12-01T00:00:00Z"'::jsonb, true),
  ('registration_closes_at', '"2026-12-20T18:29:59Z"'::jsonb, true),
  ('submission_closes_at', '"2026-12-25T18:29:59Z"'::jsonb, true),
  ('max_file_bytes', '26214400'::jsonb, true),
  ('results_visible', 'true'::jsonb, false)
on conflict (key) do nothing;
