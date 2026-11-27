create extension if not exists pgcrypto;

create type public.lead_stage as enum (
  'Created', 'Prospects', 'Qualified', 'Not Interested', 'Interested', 'Demo Booked', 'Won'
);
create type public.task_status as enum ('Pending', 'Completed', 'Cancelled');
create type public.notification_status as enum ('queued', 'processing', 'delivered', 'failed', 'cancelled');
create type public.integration_provider as enum ('slack', 'google');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  role text not null default 'member' check (role in ('admin', 'member')),
  avatar_color text not null default '#3B765F',
  slack_user_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null default '',
  phone text not null default '',
  company text not null default '',
  website text not null default '',
  source text not null default 'Manual entry',
  stage public.lead_stage not null default 'Created',
  assigned_to uuid references public.profiles(id) on delete set null,
  description text not null default '',
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.lead_comments (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  content text not null check (char_length(content) between 1 and 5000),
  created_at timestamptz not null default now()
);

create table public.comment_mentions (
  id uuid primary key default gen_random_uuid(),
  comment_id uuid not null references public.lead_comments(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (comment_id, profile_id)
);

create table public.lead_tasks (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 240),
  description text not null default '',
  assigned_to uuid not null references public.profiles(id),
  created_by uuid not null references public.profiles(id),
  due_at timestamptz not null,
  status public.task_status not null default 'Pending',
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lead_tasks_completion_consistent check ((status = 'Completed') = (completed_at is not null))
);

create table public.lead_stage_history (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  from_stage public.lead_stage,
  to_stage public.lead_stage not null,
  changed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('followup', 'mention')),
  lead_id uuid not null references public.leads(id) on delete cascade,
  task_id uuid references public.lead_tasks(id) on delete cascade,
  comment_id uuid references public.lead_comments(id) on delete cascade,
  scheduled_at timestamptz not null default now(),
  status public.notification_status not null default 'queued',
  attempts integer not null default 0,
  last_error text,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  constraint notification_outbox_resource check (
    (kind = 'followup' and task_id is not null and comment_id is null) or
    (kind = 'mention' and comment_id is not null and task_id is null)
  )
);

create unique index notification_followup_once on public.notification_outbox(kind, task_id) where task_id is not null;
create unique index notification_mention_once on public.notification_outbox(kind, comment_id, recipient_id) where comment_id is not null;

create table public.integration_connections (
  id uuid primary key default gen_random_uuid(),
  provider public.integration_provider not null,
  connection_scope text not null check (connection_scope in ('workspace', 'user')),
  profile_id uuid references public.profiles(id) on delete cascade,
  external_account_id text not null,
  access_token_ciphertext text not null,
  refresh_token_ciphertext text,
  expires_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint integration_scope_owner check (
    (connection_scope = 'workspace' and profile_id is null) or
    (connection_scope = 'user' and profile_id is not null)
  ),
  unique (provider, connection_scope, external_account_id, profile_id)
);

create unique index integration_workspace_unique on public.integration_connections(provider, external_account_id)
where connection_scope = 'workspace';
create unique index integration_user_unique on public.integration_connections(provider, profile_id)
where connection_scope = 'user';

create index leads_assigned_to_idx on public.leads(assigned_to);
create index leads_stage_idx on public.leads(stage);
create index leads_updated_at_idx on public.leads(updated_at desc);
create index tasks_due_at_idx on public.lead_tasks(due_at) where status = 'Pending';
create index comments_lead_created_idx on public.lead_comments(lead_id, created_at desc);
create index outbox_due_idx on public.notification_outbox(scheduled_at) where status = 'queued';

create or replace function public.current_profile_role()
returns text
language sql stable security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = auth.uid()
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(public.current_profile_role() = 'admin', false)
$$;

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_updated_at before update on public.profiles
for each row execute function public.set_updated_at();
create trigger leads_updated_at before update on public.leads
for each row execute function public.set_updated_at();
create trigger tasks_updated_at before update on public.lead_tasks
for each row execute function public.set_updated_at();

create or replace function public.prevent_self_role_escalation()
returns trigger language plpgsql security definer
set search_path = '' as $$
begin
  if old.role is distinct from new.role and not public.is_admin() then
    raise exception 'Only an administrator can change a team role';
  end if;
  return new;
end;
$$;

create trigger profiles_protect_role before update of role on public.profiles
for each row execute function public.prevent_self_role_escalation();

create or replace function public.create_profile_for_new_auth_user()
returns trigger language plpgsql security definer
set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, ''), '@', 1)),
    coalesce(new.email, '')
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.create_profile_for_new_auth_user();

create or replace function public.record_lead_stage_change()
returns trigger language plpgsql security definer
set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.lead_stage_history (lead_id, from_stage, to_stage, changed_by)
    values (new.id, null, new.stage, auth.uid());
  elsif old.stage is distinct from new.stage then
    insert into public.lead_stage_history (lead_id, from_stage, to_stage, changed_by)
    values (new.id, old.stage, new.stage, auth.uid());
  end if;
  return new;
end;
$$;

create trigger leads_stage_history after insert or update of stage on public.leads
for each row execute function public.record_lead_stage_change();

create or replace function public.queue_followup_notification()
returns trigger language plpgsql security definer
set search_path = '' as $$
begin
  if new.status = 'Pending' then
    insert into public.notification_outbox (recipient_id, kind, lead_id, task_id, scheduled_at)
    values (new.assigned_to, 'followup', new.lead_id, new.id, new.due_at)
    on conflict (kind, task_id) where task_id is not null
    do update set recipient_id = excluded.recipient_id, lead_id = excluded.lead_id,
      scheduled_at = excluded.scheduled_at, status = 'queued', attempts = 0,
      last_error = null, delivered_at = null;
  else
    update public.notification_outbox set status = 'cancelled'
    where kind = 'followup' and task_id = new.id and status = 'queued';
  end if;
  return new;
end;
$$;

create trigger tasks_queue_followup after insert or update of status, due_at, assigned_to on public.lead_tasks
for each row execute function public.queue_followup_notification();

create or replace function public.queue_comment_mention_notification()
returns trigger language plpgsql security definer
set search_path = '' as $$
declare
  target_lead uuid;
  target_owner uuid;
begin
  select c.lead_id, l.assigned_to into target_lead, target_owner
  from public.lead_comments c join public.leads l on l.id = c.lead_id
  where c.id = new.comment_id;
  if target_owner is not null or exists (
    select 1 from public.profiles p where p.id = new.profile_id and p.role = 'admin'
  ) then
    insert into public.notification_outbox (recipient_id, kind, lead_id, comment_id, scheduled_at)
    values (new.profile_id, 'mention', target_lead, new.comment_id, now())
    on conflict (kind, comment_id, recipient_id) where comment_id is not null do nothing;
  end if;
  return new;
end;
$$;

create trigger mentions_queue_notification after insert on public.comment_mentions
for each row execute function public.queue_comment_mention_notification();

alter table public.profiles enable row level security;
alter table public.leads enable row level security;
alter table public.lead_comments enable row level security;
alter table public.comment_mentions enable row level security;
alter table public.lead_tasks enable row level security;
alter table public.lead_stage_history enable row level security;
alter table public.notification_outbox enable row level security;
alter table public.integration_connections enable row level security;

create policy "profiles are visible to signed-in teammates" on public.profiles
for select to authenticated using (true);
create policy "members can update their own profile name" on public.profiles
for update to authenticated using (id = auth.uid())
with check (id = auth.uid() and role = public.current_profile_role());
create policy "administrators can manage profiles" on public.profiles
for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke update on public.profiles from authenticated;
grant update (full_name, role) on public.profiles to authenticated;

create policy "leads are visible to signed-in teammates" on public.leads
for select to authenticated using (public.is_admin() or assigned_to is not null);
create policy "signed-in teammates can create leads" on public.leads
for insert to authenticated with check (created_by = auth.uid() and (public.is_admin() or assigned_to = auth.uid()));
create policy "admins or lead owners can edit leads" on public.leads
for update to authenticated using (public.is_admin() or assigned_to = auth.uid())
with check (public.is_admin() or assigned_to = auth.uid());
create policy "only admins can delete leads" on public.leads
for delete to authenticated using (public.is_admin());

create policy "comments are visible to signed-in teammates" on public.lead_comments
for select to authenticated using (
  public.is_admin() or exists (select 1 from public.leads l where l.id = lead_id)
);
create policy "signed-in teammates can comment" on public.lead_comments
for insert to authenticated with check (
  user_id = auth.uid() and exists (select 1 from public.leads l where l.id = lead_id)
);

create policy "mentions are visible to signed-in teammates" on public.comment_mentions
for select to authenticated using (
  public.is_admin() or exists (
    select 1 from public.lead_comments c join public.leads l on l.id = c.lead_id
    where c.id = comment_id
  )
);
create policy "comment authors can add mentions" on public.comment_mentions
for insert to authenticated with check (
  exists (
    select 1 from public.lead_comments c join public.leads l on l.id = c.lead_id
    where c.id = comment_id and c.user_id = auth.uid()
  )
);

create policy "tasks are visible to signed-in teammates" on public.lead_tasks
for select to authenticated using (
  public.is_admin() or exists (select 1 from public.leads l where l.id = lead_id)
);
create policy "signed-in teammates can create tasks" on public.lead_tasks
for insert to authenticated with check (
  created_by = auth.uid() and exists (
    select 1 from public.leads l where l.id = lead_id and (
      l.assigned_to is not null or exists (
        select 1 from public.profiles p where p.id = lead_tasks.assigned_to and p.role = 'admin'
      )
    )
  )
);
create policy "task owners or creators can update tasks" on public.lead_tasks
for update to authenticated using (
  (public.is_admin() or assigned_to = auth.uid() or created_by = auth.uid())
  and exists (select 1 from public.leads l where l.id = lead_id)
)
with check (
  (public.is_admin() or assigned_to = auth.uid() or created_by = auth.uid())
  and exists (
    select 1 from public.leads l where l.id = lead_id and (
      l.assigned_to is not null or exists (
        select 1 from public.profiles p where p.id = lead_tasks.assigned_to and p.role = 'admin'
      )
    )
  )
);
create policy "admins or task creators can delete tasks" on public.lead_tasks
for delete to authenticated using (
  (public.is_admin() or created_by = auth.uid())
  and exists (select 1 from public.leads l where l.id = lead_id)
);

create policy "stage history is visible to signed-in teammates" on public.lead_stage_history
for select to authenticated using (
  public.is_admin() or exists (select 1 from public.leads l where l.id = lead_id)
);

-- Outbox rows and encrypted integration tokens are server-only. The service role bypasses RLS.
revoke all on public.notification_outbox from anon, authenticated;
revoke all on public.integration_connections from anon, authenticated;

grant select on public.profiles, public.leads, public.lead_comments, public.comment_mentions,
  public.lead_tasks, public.lead_stage_history to authenticated;
grant insert on public.leads, public.lead_comments, public.comment_mentions, public.lead_tasks to authenticated;
grant update on public.leads, public.lead_tasks to authenticated;
grant delete on public.leads, public.lead_tasks to authenticated;
