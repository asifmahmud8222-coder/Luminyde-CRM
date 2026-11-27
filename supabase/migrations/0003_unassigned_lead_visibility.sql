alter table public.leads alter column stage set default 'Created';

drop policy if exists "leads are visible to signed-in teammates" on public.leads;
create policy "leads are visible to signed-in teammates" on public.leads
for select to authenticated using (public.is_admin() or assigned_to is not null);

drop policy if exists "signed-in teammates can create leads" on public.leads;
create policy "signed-in teammates can create leads" on public.leads
for insert to authenticated with check (
  created_by = auth.uid() and (public.is_admin() or assigned_to = auth.uid())
);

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

drop policy if exists "stage history is visible to signed-in teammates" on public.lead_stage_history;
create policy "stage history is visible to signed-in teammates" on public.lead_stage_history
for select to authenticated using (
  public.is_admin() or exists (select 1 from public.leads l where l.id = lead_id)
);
