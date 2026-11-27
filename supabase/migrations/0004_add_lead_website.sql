alter table public.leads
  add column if not exists website text not null default '';
