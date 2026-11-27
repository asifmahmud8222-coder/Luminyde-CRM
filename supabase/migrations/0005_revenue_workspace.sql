create table public.revenue_products (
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

create table public.revenue_entries (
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

create index revenue_entries_booked_at_idx on public.revenue_entries(booked_at desc);
create index revenue_entries_sales_rep_idx on public.revenue_entries(sales_rep_id, booked_at desc);
create index revenue_entries_product_idx on public.revenue_entries(product_id);
create index revenue_entries_status_idx on public.revenue_entries(status);
create index revenue_products_active_name_idx on public.revenue_products(active, name);

create trigger revenue_products_updated_at before update on public.revenue_products
for each row execute function public.set_updated_at();

create or replace function public.set_revenue_product_snapshot()
returns trigger language plpgsql security definer
set search_path = '' as $$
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

create trigger revenue_entries_product_snapshot
before insert or update of product_id, billing_cycle, unit_price on public.revenue_entries
for each row execute function public.set_revenue_product_snapshot();

alter table public.revenue_products enable row level security;
alter table public.revenue_entries enable row level security;

create policy "active products are visible to teammates" on public.revenue_products
for select to authenticated using (active or public.is_admin());
create policy "only admins can create products" on public.revenue_products
for insert to authenticated with check (public.is_admin() and created_by = auth.uid());
create policy "only admins can update products" on public.revenue_products
for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "only admins can delete products" on public.revenue_products
for delete to authenticated using (public.is_admin());

create policy "revenue is visible to its owner and admins" on public.revenue_entries
for select to authenticated using (public.is_admin() or sales_rep_id = auth.uid());
create policy "teammates can create their own revenue" on public.revenue_entries
for insert to authenticated with check (
  created_by = auth.uid()
  and (public.is_admin() or sales_rep_id = auth.uid())
  and (lead_id is null or exists (select 1 from public.leads l where l.id = lead_id))
);
create policy "owners and admins can update revenue" on public.revenue_entries
for update to authenticated using (public.is_admin() or sales_rep_id = auth.uid())
with check (
  (public.is_admin() or sales_rep_id = auth.uid())
  and (public.is_admin() or created_by = auth.uid())
  and (lead_id is null or exists (select 1 from public.leads l where l.id = lead_id))
);
create policy "only admins can delete revenue" on public.revenue_entries
for delete to authenticated using (public.is_admin());

grant select on public.revenue_products to authenticated;
grant insert, update, delete on public.revenue_products to authenticated;
grant select, insert, delete on public.revenue_entries to authenticated;
revoke update on public.revenue_entries from authenticated;
grant update (status) on public.revenue_entries to authenticated;
