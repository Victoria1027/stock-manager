begin;

-- 1. Объявляем функцию

create function public.get_inventory_draft_items(
  p_inventory_id uuid
)

-- 2. Определяем возвращаемые данные

returns table (
  id uuid,
  inventory_id uuid,
  product_id uuid,
  product_name text,
  brand text,
  variant text,
  unit text,
  product_group text,
  location text,
  expected_quantity integer,
  actual_quantity integer,
  difference integer,
  counted_by_name text,
  counted_at timestamptz,
  comment text,
  balance_revision uuid,
  current_quantity integer,
  current_revision uuid,
  needs_recount boolean,
  product_changed boolean
)

language sql
stable
security invoker
set search_path = ''

as $$

  -- 3. Получаем сохранённые результаты

  select
    it.id,
    it.inventory_id,
    it.product_id,
    it.product_name,
    it.brand,
    it.variant,
    it.unit,
    it.product_group,
    it.location,
    it.expected_quantity,
    it.actual_quantity,
    it.difference,
    it.counted_by_name,
    it.counted_at,
    it.comment,
    it.balance_revision,

    -- 4. Получаем актуальный остаток и версию

    coalesce(b.quantity, 0),
    b.inventory_revision,

    -- 5. Определяем необходимость пересчёта

    (
      it.actual_quantity is not null

      and (
        b.inventory_revision
          is distinct from it.balance_revision

        or coalesce(b.quantity, 0)
          is distinct from it.expected_quantity
      )
    ),

    -- 6. Проверяем изменение товара

    (
      p.id is null
      or p.is_active is distinct from true
      or p.name is distinct from it.product_name
      or p.brand is distinct from it.brand
      or p.variant is distinct from it.variant
      or p.unit is distinct from it.unit
      or p.product_group is distinct from it.product_group
      or (
        it.location = 'sale'
        and p.allows_sale = false
        and coalesce(b.quantity, 0) = 0
      )
    )

  -- 7. Объединяем таблицы

  from public.inventory_items it

  join public.inventories i
    on i.id = it.inventory_id

  left join public.stock_balances b
    on b.product_id = it.product_id
    and b.location = it.location

  left join public.products p
    on p.id = it.product_id

  -- 8. Получаем только открытый черновик

  where it.inventory_id = p_inventory_id
    and i.status = 'draft'

  order by
    it.product_group,
    it.product_name,
    it.brand,
    it.variant,
    it.location,
    it.id;

$$;


-- 9. Настраиваем безопасность

revoke all on function
  public.get_inventory_draft_items(uuid)
from public, anon, authenticated;

grant execute on function
  public.get_inventory_draft_items(uuid)
to authenticated;

commit;