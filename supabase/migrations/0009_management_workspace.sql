-- Operational Management Workspace tables for projects, tasks, ideas/roadmap,
-- bugs/feedback, calendar events, templates, saved views, customization, and 5-tier roles.

alter table public.profiles add column if not exists management_role text;
alter table public.profiles add column if not exists avatar_url text not null default '';

update public.profiles
set management_role = case when role = 'admin' then 'administrator' else 'team_member' end
where management_role is null;

alter table public.profiles alter column management_role set default 'team_member';

alter table public.profiles drop constraint if exists profiles_management_role_check;
alter table public.profiles add constraint profiles_management_role_check
  check (management_role in ('administrator', 'product_manager', 'team_lead', 'team_member', 'viewer'));

create table if not exists public.management_configs (
  id text primary key default 'default' check (id = 'default'),
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.management_projects (
  id text primary key,
  name text not null,
  description text not null default '',
  owner_id uuid references public.profiles(id) on delete set null,
  member_ids jsonb not null default '[]'::jsonb,
  status text not null default 'Planned',
  start_date text not null default '',
  target_date text not null default '',
  milestones jsonb not null default '[]'::jsonb,
  comments jsonb not null default '[]'::jsonb,
  attachments jsonb not null default '[]'::jsonb,
  custom_fields jsonb not null default '{}'::jsonb,
  history jsonb not null default '[]'::jsonb,
  source_idea_id text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.management_tasks (
  id text primary key,
  title text not null,
  description text not null default '',
  category text not null default 'Features',
  project_id text not null default '',
  assignee_id uuid references public.profiles(id) on delete set null,
  priority text not null default 'Medium',
  start_date text not null default '',
  deadline text not null default '',
  status text not null default 'To Do',
  tags jsonb not null default '[]'::jsonb,
  attachments jsonb not null default '[]'::jsonb,
  checklist jsonb not null default '[]'::jsonb,
  comments jsonb not null default '[]'::jsonb,
  completion_criteria text not null default '',
  custom_fields jsonb not null default '{}'::jsonb,
  history jsonb not null default '[]'::jsonb,
  source_idea_id text,
  source_feedback_id text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.management_ideas (
  id text primary key,
  title text not null,
  problem_description text not null default '',
  proposed_solution text not null default '',
  intended_for text not null default '',
  expected_impact text not null default 'Medium',
  impact_notes text not null default '',
  estimated_effort text not null default 'M',
  source text not null default 'Team Brainstorm',
  attachments jsonb not null default '[]'::jsonb,
  comments jsonb not null default '[]'::jsonb,
  votes jsonb not null default '[]'::jsonb,
  status text not null default 'Submitted',
  roadmap_bucket text not null default 'Unscheduled',
  roadmap_period text not null default 'Q1 2027',
  linked_project_id text,
  linked_task_id text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.management_feedback (
  id text primary key,
  title text not null,
  description text not null default '',
  issue_type text not null default 'Bug',
  severity text not null default 'Medium',
  project_id text not null default '',
  customer_name text not null default '',
  attachments jsonb not null default '[]'::jsonb,
  reported_by uuid references public.profiles(id) on delete set null,
  assigned_to uuid references public.profiles(id) on delete set null,
  status text not null default 'New',
  comments jsonb not null default '[]'::jsonb,
  linked_task_id text,
  linked_idea_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.management_events (
  id text primary key,
  title text not null,
  description text not null default '',
  event_type text not null default 'Meeting',
  date text not null,
  time text not null default '10:00',
  project_id text not null default '',
  participant_ids jsonb not null default '[]'::jsonb,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.management_templates (
  id text primary key,
  kind text not null default 'task' check (kind in ('task', 'project')),
  name text not null,
  description text not null default '',
  category text not null default 'Features',
  priority text not null default 'Medium',
  default_status text not null default 'To Do',
  completion_criteria text not null default '',
  tags jsonb not null default '[]'::jsonb,
  checklist jsonb not null default '[]'::jsonb,
  created_by text not null default 'system',
  created_at timestamptz not null default now()
);

create table if not exists public.management_saved_views (
  id text primary key,
  name text not null,
  scope text not null default 'tasks',
  owner_id uuid references public.profiles(id) on delete cascade,
  shared boolean not null default false,
  filters jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.management_notifications (
  id text primary key,
  kind text not null default 'announcement',
  title text not null,
  message text not null default '',
  recipient_ids jsonb not null default '[]'::jsonb,
  read_by jsonb not null default '[]'::jsonb,
  actor_id uuid references public.profiles(id) on delete set null,
  entity_type text,
  entity_id text,
  created_at timestamptz not null default now()
);

create table if not exists public.management_user_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  dashboard_layout jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists management_tasks_assignee_idx on public.management_tasks(assignee_id);
create index if not exists management_tasks_project_idx on public.management_tasks(project_id);
create index if not exists management_tasks_deadline_idx on public.management_tasks(deadline);
create index if not exists management_feedback_status_idx on public.management_feedback(status);
create index if not exists management_events_date_idx on public.management_events(date);
create index if not exists management_notifications_created_idx on public.management_notifications(created_at desc);

alter table public.management_configs enable row level security;
alter table public.management_projects enable row level security;
alter table public.management_tasks enable row level security;
alter table public.management_ideas enable row level security;
alter table public.management_feedback enable row level security;
alter table public.management_events enable row level security;
alter table public.management_templates enable row level security;
alter table public.management_saved_views enable row level security;
alter table public.management_notifications enable row level security;
alter table public.management_user_preferences enable row level security;

-- Read access for authenticated teammates; server API enforces fine-grained 5-role permissions on writes.
create policy "management configs readable" on public.management_configs for select to authenticated using (true);
create policy "management projects readable" on public.management_projects for select to authenticated using (true);
create policy "management tasks readable" on public.management_tasks for select to authenticated using (true);
create policy "management ideas readable" on public.management_ideas for select to authenticated using (true);
create policy "management feedback readable" on public.management_feedback for select to authenticated using (true);
create policy "management events readable" on public.management_events for select to authenticated using (true);
create policy "management templates readable" on public.management_templates for select to authenticated using (true);
create policy "management saved views readable" on public.management_saved_views for select to authenticated using (shared or owner_id = auth.uid());
create policy "management notifications readable" on public.management_notifications for select to authenticated using (true);
create policy "management user prefs own" on public.management_user_preferences for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select on
  public.management_configs,
  public.management_projects,
  public.management_tasks,
  public.management_ideas,
  public.management_feedback,
  public.management_events,
  public.management_templates,
  public.management_saved_views,
  public.management_notifications,
  public.management_user_preferences
to authenticated;

grant all on
  public.management_configs,
  public.management_projects,
  public.management_tasks,
  public.management_ideas,
  public.management_feedback,
  public.management_events,
  public.management_templates,
  public.management_saved_views,
  public.management_notifications,
  public.management_user_preferences
to service_role;
