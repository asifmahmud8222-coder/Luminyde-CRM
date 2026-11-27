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
