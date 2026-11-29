-- ============================================================
-- Luminyde CRM: Complete Unified Database Setup
-- Run this script in the Supabase SQL Editor (Dashboard -> SQL Editor)
-- ============================================================

create extension if not exists pgcrypto;

-- 1. ENUMS
do $$
begin
  if not exists (select 1 from pg_type where typname = 'lead_stage') then
    create type public.lead_stage as enum (
      'Created', 'Prospects', 'Contacted', 'Qualified', 'Not Interested', 'Interested', 'Demo Booked', 'Won', 'Lost'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'task_status') then
    create type public.task_status as enum ('Pending', 'Completed', 'Cancelled');
  end if;
  if not exists (select 1 from pg_type where typname = 'notification_status') then
    create type public.notification_status as enum ('queued', 'processing', 'delivered', 'failed', 'cancelled');
  end if;
  if not exists (select 1 from pg_type where typname = 'integration_provider') then
    create type public.integration_provider as enum ('slack', 'google');
  end if;
end $$;

alter type public.lead_stage add value if not exists 'Contacted' after 'Prospects';
alter type public.lead_stage add value if not exists 'Lost' after 'Won';

-- 2. CORE TABLES
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  role text not null default 'member' check (role in ('admin', 'member')),
  avatar_color text not null default '#3B765F',
  slack_user_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.leads (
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

create table if not exists public.lead_comments (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  content text not null check (char_length(content) between 1 and 5000),
  created_at timestamptz not null default now()
);

create table if not exists public.comment_mentions (
  id uuid primary key default gen_random_uuid(),
  comment_id uuid not null references public.lead_comments(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (comment_id, profile_id)
);

create table if not exists public.lead_tasks (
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

create table if not exists public.lead_stage_history (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  from_stage public.lead_stage,
  to_stage public.lead_stage not null,
  changed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.notification_outbox (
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

create unique index if not exists notification_followup_once on public.notification_outbox(kind, task_id) where task_id is not null;
create unique index if not exists notification_mention_once on public.notification_outbox(kind, comment_id, recipient_id) where comment_id is not null;

create table if not exists public.integration_connections (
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

create unique index if not exists integration_workspace_unique on public.integration_connections(provider, external_account_id)
where connection_scope = 'workspace';
create unique index if not exists integration_user_unique on public.integration_connections(provider, profile_id)
where connection_scope = 'user';

-- REVENUE TABLES
create table if not exists public.revenue_products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 180),
  description text not null default '',
  category text not null default '',
  monthly_price numeric(14, 2) check (monthly_price is null or monthly_price >= 0),
  yearly_price numeric(14, 2) check (yearly_price is null or yearly_price >= 0),
  active boolean not null default true,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.revenue_entries (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.revenue_products(id) on delete set null,
  product_name text not null,
  lead_id uuid references public.leads(id) on delete set null,
  sales_rep_id uuid not null references public.profiles(id) on delete restrict,
  billing_cycle text not null check (billing_cycle in ('monthly', 'yearly')),
  unit_price numeric(14, 2) not null default 0 check (unit_price >= 0),
  discount_percent numeric(5, 2) not null default 0 check (discount_percent between 0 and 100),
  amount numeric(14, 2) generated always as (round(unit_price * (100 - discount_percent) / 100, 2)) stored,
  status text not null default 'booked' check (status in ('booked', 'paid', 'cancelled')),
  booked_at timestamptz not null default now(),
  notes text not null default '',
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

-- 3. INDEXES
create index if not exists leads_assigned_to_idx on public.leads(assigned_to);
create index if not exists leads_stage_idx on public.leads(stage);
create index if not exists leads_updated_at_idx on public.leads(updated_at desc);
create index if not exists tasks_due_at_idx on public.lead_tasks(due_at) where status = 'Pending';
create index if not exists comments_lead_created_idx on public.lead_comments(lead_id, created_at desc);
create index if not exists outbox_due_idx on public.notification_outbox(scheduled_at) where status = 'queued';
create index if not exists revenue_entries_booked_at_idx on public.revenue_entries(booked_at desc);
create index if not exists revenue_entries_sales_rep_idx on public.revenue_entries(sales_rep_id, booked_at desc);
create index if not exists revenue_entries_product_idx on public.revenue_entries(product_id);
create index if not exists revenue_entries_status_idx on public.revenue_entries(status);
create index if not exists revenue_products_active_name_idx on public.revenue_products(active, name);

-- 4. FUNCTIONS & TRIGGERS
create or replace function public.current_profile_role()
returns text language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.id = auth.uid()
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.current_profile_role() = 'admin', false)
$$;

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists leads_updated_at on public.leads;
create trigger leads_updated_at before update on public.leads
for each row execute function public.set_updated_at();

drop trigger if exists tasks_updated_at on public.lead_tasks;
create trigger tasks_updated_at before update on public.lead_tasks
for each row execute function public.set_updated_at();

drop trigger if exists revenue_products_updated_at on public.revenue_products;
create trigger revenue_products_updated_at before update on public.revenue_products
for each row execute function public.set_updated_at();

create or replace function public.prevent_self_role_escalation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.role is distinct from new.role and not public.is_admin() then
    raise exception 'Only an administrator can change a team role';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_protect_role on public.profiles;
create trigger profiles_protect_role before update of role on public.profiles
for each row execute function public.prevent_self_role_escalation();

create or replace function public.create_profile_for_new_auth_user()
returns trigger language plpgsql security definer set search_path = '' as $$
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

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.create_profile_for_new_auth_user();

create or replace function public.record_lead_stage_change()
returns trigger language plpgsql security definer set search_path = '' as $$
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

drop trigger if exists leads_stage_history on public.leads;
create trigger leads_stage_history after insert or update of stage on public.leads
for each row execute function public.record_lead_stage_change();

create or replace function public.queue_followup_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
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

drop trigger if exists tasks_queue_followup on public.lead_tasks;
create trigger tasks_queue_followup after insert or update of status, due_at, assigned_to on public.lead_tasks
for each row execute function public.queue_followup_notification();

create or replace function public.queue_comment_mention_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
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

drop trigger if exists mentions_queue_notification on public.comment_mentions;
create trigger mentions_queue_notification after insert on public.comment_mentions
for each row execute function public.queue_comment_mention_notification();

create or replace function public.set_revenue_product_snapshot()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  selected_product public.revenue_products;
  selected_price numeric(14, 2);
begin
  if new.product_id is null then
    raise exception using errcode = '23502', message = 'A product is required for a revenue entry';
  end if;

  select * into selected_product from public.revenue_products where id = new.product_id;
  if not found then
    raise exception using errcode = '23503', message = 'The selected product does not exist';
  end if;
  if not selected_product.active and not public.is_admin() then
    raise exception using errcode = '42501', message = 'Inactive products can only be used by an administrator';
  end if;

  new.product_name := selected_product.name;
  if new.billing_cycle = 'monthly' then
    selected_price := selected_product.monthly_price;
  else
    selected_price := selected_product.yearly_price;
  end if;
  if selected_price is not null then
    new.unit_price := selected_price;
  end if;
  return new;
end;
$$;

drop trigger if exists revenue_entries_product_snapshot on public.revenue_entries;
create trigger revenue_entries_product_snapshot
before insert or update of product_id, billing_cycle, unit_price on public.revenue_entries
for each row execute function public.set_revenue_product_snapshot();

-- 5. ROW LEVEL SECURITY (RLS)
alter table public.profiles enable row level security;
alter table public.leads enable row level security;
alter table public.lead_comments enable row level security;
alter table public.comment_mentions enable row level security;
alter table public.lead_tasks enable row level security;
alter table public.lead_stage_history enable row level security;
alter table public.notification_outbox enable row level security;
alter table public.integration_connections enable row level security;
alter table public.revenue_products enable row level security;
alter table public.revenue_entries enable row level security;

-- Profiles policies
drop policy if exists "profiles are visible to signed-in teammates" on public.profiles;
create policy "profiles are visible to signed-in teammates" on public.profiles
for select to authenticated using (true);

drop policy if exists "members can update their own profile name" on public.profiles;
create policy "members can update their own profile name" on public.profiles
for update to authenticated using (id = auth.uid())
with check (id = auth.uid() and role = public.current_profile_role());

drop policy if exists "administrators can manage profiles" on public.profiles;
create policy "administrators can manage profiles" on public.profiles
for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Leads policies
drop policy if exists "leads are visible to signed-in teammates" on public.leads;
create policy "leads are visible to signed-in teammates" on public.leads
for select to authenticated using (public.is_admin() or assigned_to is not null);

drop policy if exists "signed-in teammates can create leads" on public.leads;
create policy "signed-in teammates can create leads" on public.leads
for insert to authenticated with check (
  created_by = auth.uid() and (public.is_admin() or assigned_to = auth.uid())
);

drop policy if exists "admins or lead owners can edit leads" on public.leads;
create policy "admins or lead owners can edit leads" on public.leads
for update to authenticated using (public.is_admin() or assigned_to = auth.uid())
with check (public.is_admin() or assigned_to = auth.uid());

drop policy if exists "only admins can delete leads" on public.leads;
create policy "only admins can delete leads" on public.leads
for delete to authenticated using (public.is_admin());

-- Comments policies
drop policy if exists "comments are visible to signed-in teammates" on public.lead_comments;
create policy "comments are visible to signed-in teammates" on public.lead_comments
for select to authenticated using (
  public.is_admin() or exists (select 1 from public.leads l where l.id = lead_id)
);

drop policy if exists "signed-in teammates can comment" on public.lead_comments;
create policy "signed-in teammates can comment" on public.lead_comments
for insert to authenticated with check (
  user_id = auth.uid() and exists (select 1 from public.leads l where l.id = lead_id)
);

-- Mentions policies
drop policy if exists "mentions are visible to signed-in teammates" on public.comment_mentions;
create policy "mentions are visible to signed-in teammates" on public.comment_mentions
for select to authenticated using (
  public.is_admin() or exists (
    select 1 from public.lead_comments c join public.leads l on l.id = c.lead_id
    where c.id = comment_id
  )
);

drop policy if exists "comment authors can add mentions" on public.comment_mentions;
create policy "comment authors can add mentions" on public.comment_mentions
for insert to authenticated with check (
  exists (
    select 1 from public.lead_comments c join public.leads l on l.id = c.lead_id
    where c.id = comment_id and c.user_id = auth.uid()
  )
);

-- Tasks policies
drop policy if exists "tasks are visible to signed-in teammates" on public.lead_tasks;
create policy "tasks are visible to signed-in teammates" on public.lead_tasks
for select to authenticated using (
  public.is_admin() or exists (select 1 from public.leads l where l.id = lead_id)
);

drop policy if exists "signed-in teammates can create tasks" on public.lead_tasks;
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

drop policy if exists "task owners or creators can update tasks" on public.lead_tasks;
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

drop policy if exists "admins or task creators can delete tasks" on public.lead_tasks;
create policy "admins or task creators can delete tasks" on public.lead_tasks
for delete to authenticated using (
  (public.is_admin() or created_by = auth.uid())
  and exists (select 1 from public.leads l where l.id = lead_id)
);

-- Stage history policies
drop policy if exists "stage history is visible to signed-in teammates" on public.lead_stage_history;
create policy "stage history is visible to signed-in teammates" on public.lead_stage_history
for select to authenticated using (
  public.is_admin() or exists (select 1 from public.leads l where l.id = lead_id)
);

-- Revenue policies
drop policy if exists "active products are visible to teammates" on public.revenue_products;
create policy "active products are visible to teammates" on public.revenue_products
for select to authenticated using (active or public.is_admin());

drop policy if exists "only admins can create products" on public.revenue_products;
create policy "only admins can create products" on public.revenue_products
for insert to authenticated with check (public.is_admin() and created_by = auth.uid());

drop policy if exists "only admins can update products" on public.revenue_products;
create policy "only admins can update products" on public.revenue_products
for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "only admins can delete products" on public.revenue_products;
create policy "only admins can delete products" on public.revenue_products
for delete to authenticated using (public.is_admin());

drop policy if exists "revenue is visible to its owner and admins" on public.revenue_entries;
create policy "revenue is visible to its owner and admins" on public.revenue_entries
for select to authenticated using (public.is_admin() or sales_rep_id = auth.uid());

drop policy if exists "teammates can create their own revenue" on public.revenue_entries;
create policy "teammates can create their own revenue" on public.revenue_entries
for insert to authenticated with check (
  created_by = auth.uid()
  and (public.is_admin() or sales_rep_id = auth.uid())
  and (lead_id is null or exists (select 1 from public.leads l where l.id = lead_id))
);

drop policy if exists "owners and admins can update revenue" on public.revenue_entries;
create policy "owners and admins can update revenue" on public.revenue_entries
for update to authenticated using (public.is_admin() or sales_rep_id = auth.uid())
with check (
  (public.is_admin() or sales_rep_id = auth.uid())
  and (public.is_admin() or created_by = auth.uid())
  and (lead_id is null or exists (select 1 from public.leads l where l.id = lead_id))
);

drop policy if exists "only admins can delete revenue" on public.revenue_entries;
create policy "only admins can delete revenue" on public.revenue_entries
for delete to authenticated using (public.is_admin());

-- 6. PERMISSIONS & GRANTS
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant all on all routines in schema public to service_role;

alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant all on routines to service_role;

revoke all on public.notification_outbox from anon, authenticated;
revoke all on public.integration_connections from anon, authenticated;

revoke update on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, role) on public.profiles to authenticated;

grant select, insert, update, delete on public.leads to authenticated;
grant select, insert on public.lead_comments to authenticated;
grant select, insert on public.comment_mentions to authenticated;
grant select, insert, update, delete on public.lead_tasks to authenticated;
grant select on public.lead_stage_history to authenticated;

grant select, insert, update, delete on public.revenue_products to authenticated;
grant select, insert, delete on public.revenue_entries to authenticated;
revoke update on public.revenue_entries from authenticated;
grant update (status) on public.revenue_entries to authenticated;

create table if not exists public.workspace_settings (
  id text primary key default 'default' check (id = 'default'),
  name text not null default 'Luminyde CRM' check (char_length(trim(name)) between 2 and 80),
  subtitle text not null default 'Sales workspace' check (char_length(subtitle) <= 60),
  logo_url text not null default '',
  timezone text not null default 'Asia/Kolkata',
  currency text not null default 'INR' check (currency in ('INR', 'USD', 'EUR', 'GBP')),
  default_lead_stage public.lead_stage not null default 'Created',
  default_lead_source text not null default 'Website',
  skip_import_duplicates boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.workspace_settings add column if not exists logo_url text not null default '';

drop trigger if exists workspace_settings_updated_at on public.workspace_settings;
create trigger workspace_settings_updated_at before update on public.workspace_settings
for each row execute function public.set_updated_at();

alter table public.workspace_settings enable row level security;

drop policy if exists "workspace settings are visible to teammates" on public.workspace_settings;
create policy "workspace settings are visible to teammates" on public.workspace_settings
for select to authenticated using (true);

drop policy if exists "only admins can manage workspace settings" on public.workspace_settings;
create policy "only admins can manage workspace settings" on public.workspace_settings
for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant select on public.workspace_settings to authenticated;
grant all on public.workspace_settings to service_role;

insert into public.workspace_settings (id) values ('default') on conflict (id) do nothing;

-- 7. BACKFILL EXISTING AUTH USERS
-- Ensure any auth users created before running this schema have a profile and admin access:
insert into public.profiles (id, full_name, email, role)
select
  id,
  coalesce(raw_user_meta_data ->> 'full_name', split_part(coalesce(email, ''), '@', 1)),
  coalesce(email, ''),
  'admin'
from auth.users
on conflict (id) do update set
  email = excluded.email,
  role = 'admin';
