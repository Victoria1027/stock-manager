begin;

-- 1. Общая информация об инвентаризации

create table public.inventories (
  id uuid primary key default gen_random_uuid(),

  status text not null default 'draft'
    check (status in ('draft', 'completed', 'cancelled')),

  created_by uuid not null,
  created_by_name text not null,
  created_at timestamptz not null default now(),

  finished_by uuid,
  finished_by_name text,
  finished_at timestamptz,

  check (
    (
      status = 'draft'
      and finished_by is null
      and finished_by_name is null
      and finished_at is null
    )
    or
    (
      status in ('completed', 'cancelled')
      and finished_by is not null
      and finished_by_name is not null
      and finished_at is not null
    )
  )
);


-- 2. Только одна незавершённая инвентаризация

create unique index inventories_one_draft_idx
on public.inventories (status)
where status = 'draft';


-- 3. Версия складского остатка

alter table public.stock_balances
add column inventory_revision uuid
not null default gen_random_uuid();


-- 4. Обновление версии при изменении остатка

create function public.refresh_balance_revision()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.inventory_revision := pg_catalog.gen_random_uuid();
  return new;
end;
$$;

create trigger trg_refresh_balance_revision
before update on public.stock_balances
for each row
execute function public.refresh_balance_revision();

revoke all on function public.refresh_balance_revision()
from public, anon, authenticated;


-- 5. Товарные позиции инвентаризации

create table public.inventory_items (
  id uuid primary key default gen_random_uuid(),

  inventory_id uuid not null
    references public.inventories(id)
    on delete restrict,

  product_id uuid not null
    references public.products(id)
    on delete restrict,

  product_name text not null,
  brand text,
  variant text,
  unit text not null,

  product_group text not null
    check (product_group in ('barbers', 'admins')),

  location text not null
    check (location in ('warehouse', 'sale')),

  expected_quantity integer not null
    check (expected_quantity >= 0),

  actual_quantity integer
    check (actual_quantity >= 0),

  difference integer generated always as (
    actual_quantity - expected_quantity
  ) stored,

  balance_revision uuid,

  counted_by uuid,
  counted_by_name text,
  counted_at timestamptz,

  comment text,

  unique (inventory_id, product_id, location),

  check (
    product_group <> 'admins'
    or location = 'warehouse'
  ),

  check (
    (
      actual_quantity is null
      and counted_by is null
      and counted_by_name is null
      and counted_at is null
    )
    or
    (
      actual_quantity is not null
      and counted_by is not null
      and counted_by_name is not null
      and counted_at is not null
    )
  )
);


-- 6. Включаем защиту таблиц

alter table public.inventories
enable row level security;

alter table public.inventory_items
enable row level security;


-- 7. Запрещаем прямое изменение данных

revoke all on public.inventories
from public, anon, authenticated;

revoke all on public.inventory_items
from public, anon, authenticated;

grant select on public.inventories
to authenticated;

grant select on public.inventory_items
to authenticated;


-- 8. Разрешаем чтение активным сотрудникам

create policy inventories_read
on public.inventories
for select
to authenticated
using ((select public.is_active_staff()));

create policy inventory_items_read
on public.inventory_items
for select
to authenticated
using ((select public.is_active_staff()));

commit;