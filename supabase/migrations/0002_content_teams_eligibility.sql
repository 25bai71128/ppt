-- Migration 0002: Domains, Problem Statements, Teams, Eligibility & Selection RPCs
-- Specification v1.1 §7.3, §7.4, §7.7

-- 3. Content (public read = published only)
create type public.content_status as enum ('draft', 'published', 'archived');

create table public.domains (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 100),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,60}$'),
  description text,
  display_order int not null default 0,
  status public.content_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.problem_statements (
  id uuid primary key default gen_random_uuid(),
  domain_id uuid not null references public.domains(id) on delete restrict,
  ps_number int not null check (ps_number > 0),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,80}$'),
  title text not null check (char_length(trim(title)) between 3 and 200),
  short_description text,
  body_markdown text, -- Markdown only; raw HTML never stored or rendered
  status public.content_status not null default 'draft',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (domain_id, ps_number)
);

create index idx_domains_status_order on public.domains(status, display_order);
create index idx_ps_domain_status on public.problem_statements(domain_id, status);

alter table public.domains enable row level security;
alter table public.problem_statements enable row level security;

grant select on public.domains, public.problem_statements to anon, authenticated;
grant insert, update on public.domains, public.problem_statements to authenticated; -- RLS limits to admin; no DELETE grant

create policy dom_public on public.domains
  for select using (status = 'published');

create policy ps_public on public.problem_statements
  for select using (
    status = 'published'
    and exists (select 1 from public.domains d where d.id = domain_id and d.status = 'published')
  );

create policy dom_admin on public.domains
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy ps_admin on public.problem_statements
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create function public.trg_content_timestamps_and_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'domains' then
    perform public.write_audit(
      'content',
      case when tg_op = 'INSERT' then 'domain.create' else 'domain.update' end,
      'domain',
      new.id::text,
      case when tg_op = 'UPDATE' then jsonb_build_object('slug', old.slug, 'status', old.status, 'display_order', old.display_order) else null end,
      jsonb_build_object('slug', new.slug, 'status', new.status, 'display_order', new.display_order)
    );
  elsif tg_table_name = 'problem_statements' then
    perform public.write_audit(
      'content',
      case when tg_op = 'INSERT' then 'ps.create' else 'ps.update' end,
      'problem_statement',
      new.id::text,
      case when tg_op = 'UPDATE' then jsonb_build_object('slug', old.slug, 'status', old.status, 'ps_number', old.ps_number) else null end,
      jsonb_build_object('slug', new.slug, 'status', new.status, 'ps_number', new.ps_number)
    );
  end if;
  return new;
end $$;

create function public.trg_set_content_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_table_name = 'problem_statements' and new.status = 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end $$;

create trigger domains_set_updated_at
  before update on public.domains
  for each row execute function public.trg_set_content_updated_at();

create trigger ps_set_updated_at
  before insert or update on public.problem_statements
  for each row execute function public.trg_set_content_updated_at();

create trigger audit_domains
  after insert or update on public.domains
  for each row execute function public.trg_content_timestamps_and_audit();

create trigger audit_problem_statements
  after insert or update on public.problem_statements
  for each row execute function public.trg_content_timestamps_and_audit();

-- 4. Teams. Participants may only READ; every write is an RPC
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  team_name extensions.citext not null unique check (char_length(team_name) between 2 and 60),
  leader_user_id uuid not null unique references auth.users(id) on delete restrict,
  selected_ps_id uuid references public.problem_statements(id) on delete restrict,
  ps_selected_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.team_members (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  full_name text not null check (char_length(full_name) between 2 and 100),
  email extensions.citext not null check (email::text ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  is_leader boolean not null default false,
  affiliation text check (char_length(affiliation) <= 100), -- informational only
  unique (team_id, email)
);

create unique index one_leader_per_team on public.team_members(team_id) where is_leader;
create unique index one_team_per_email on public.team_members(email); -- default rule (§3)
create index idx_team_members_team_id on public.team_members(team_id);
create index idx_teams_selected_ps on public.teams(selected_ps_id);

create table public.team_member_eligibility (
  member_id uuid primary key references public.team_members(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  declares_girl boolean not null,
  declared_at timestamptz not null default now()
);

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.team_member_eligibility enable row level security; -- no policy, no grant, ever

grant select on public.teams, public.team_members to authenticated;

create policy teams_read on public.teams for select to authenticated
  using (leader_user_id = (select auth.uid()) or public.is_admin());

create policy members_read on public.team_members for select to authenticated
  using (exists (
    select 1 from public.teams t
    where t.id = team_id
      and (t.leader_user_id = (select auth.uid()) or public.is_admin())
  ));

-- Defence in depth: validates at COMMIT
create function public.assert_team_valid(p_team uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  n int;
  g int;
  l int;
begin
  if not exists (select 1 from public.teams where id = p_team) then
    return;
  end if;
  select
    count(*),
    count(*) filter (where e.declares_girl),
    count(*) filter (where m.is_leader)
  into n, g, l
  from public.team_members m
  left join public.team_member_eligibility e on e.member_id = m.id
  where m.team_id = p_team;

  if n not between 2 and 4 then
    raise exception 'team size must be 2 to 4' using errcode = '23514';
  end if;
  if g <> 1 then
    raise exception 'exactly one girl member is required' using errcode = '23514';
  end if;
  if l <> 1 then
    raise exception 'exactly one leader is required' using errcode = '23514';
  end if;
end $$;

create function public.trg_team_valid() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_team_valid(coalesce(new.team_id, old.team_id));
  return null;
end $$;

create constraint trigger team_members_valid
  after insert or update or delete on public.team_members
  deferrable initially deferred for each row
  execute function public.trg_team_valid();

create constraint trigger eligibility_valid
  after insert or update or delete on public.team_member_eligibility
  deferrable initially deferred for each row
  execute function public.trg_team_valid();

-- Registration RPC
create function public.create_team(p_team_name text, p_members jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_team uuid;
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

  if jsonb_typeof(p_members) <> 'array' or jsonb_array_length(p_members) not between 2 and 4 then
    raise exception 'team size must be 2 to 4' using errcode = '23514';
  end if;

  insert into public.teams(team_name, leader_user_id)
  values (trim(p_team_name)::extensions.citext, v_uid)
  returning id into v_team;

  for m in select value from jsonb_array_elements(p_members) loop
    insert into public.team_members(team_id, full_name, email, is_leader, affiliation)
    values (
      v_team,
      trim(m->>'full_name'),
      lower(trim(m->>'email'))::extensions.citext,
      coalesce((m->>'is_leader')::boolean, false),
      nullif(trim(m->>'affiliation'), '')
    )
    returning id into v_mem;

    insert into public.team_member_eligibility(member_id, team_id, declares_girl)
    values (v_mem, v_team, coalesce((m->>'declares_girl')::boolean, false));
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

grant execute on function public.create_team(text, jsonb) to authenticated;

-- Super Admin eligibility correction (audited WITHOUT boolean value)
create function public.admin_correct_eligibility(
  p_member_id uuid,
  p_declares_girl boolean,
  p_reason text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_team uuid;
begin
  if not public.is_super_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_reason is null or char_length(trim(p_reason)) not between 10 and 500 then
    raise exception 'reason must be 10 to 500 characters' using errcode = '22023';
  end if;

  select team_id into v_team from public.team_members where id = p_member_id for update;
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

grant execute on function public.admin_correct_eligibility(uuid, boolean, text) to authenticated;

-- Problem statement selection (one-time per team)
create function public.select_problem_statement(p_ps_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  t public.teams;
begin
  if v_uid is null then
    raise exception 'unauthenticated' using errcode = '28000';
  end if;

  select * into t from public.teams where leader_user_id = v_uid for update;
  if not found then
    raise exception 'team not found' using errcode = 'P0002';
  end if;

  if t.selected_ps_id is not null then
    raise exception 'problem statement already selected' using errcode = '23505';
  end if;

  if not exists (
    select 1 from public.problem_statements ps
    join public.domains d on d.id = ps.domain_id
    where ps.id = p_ps_id
      and ps.status = 'published'
      and d.status = 'published'
  ) then
    raise exception 'problem statement not available' using errcode = '22023';
  end if;

  update public.teams
  set selected_ps_id = p_ps_id,
      ps_selected_at = now(),
      updated_at = now()
  where id = t.id;

  perform public.write_audit(
    'registration',
    'team.select_ps',
    'team',
    t.id::text,
    null,
    jsonb_build_object('ps_id', p_ps_id)
  );
end $$;

grant execute on function public.select_problem_statement(uuid) to authenticated;
