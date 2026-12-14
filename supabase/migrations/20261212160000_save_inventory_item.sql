begin;

-- 1. Объявляем функцию и её параметры

create function public.save_inventory_item(
  p_item_id uuid,
  p_actual_quantity integer,
  p_seen_quantity integer,
  p_seen_revision uuid,
  p_seen_counted_at timestamptz,
  p_comment text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$

declare
  v_actor public.profiles%rowtype;
  v_inventory public.inventories%rowtype;
  v_item public.inventory_items%rowtype;
  v_product public.products%rowtype;
  v_balance public.stock_balances%rowtype;

begin

  -- 2. Проверяем права сотрудника

  select *
  into v_actor
  from public.profiles
  where id = (select auth.uid())
    and is_active = true;

  if not found then
    raise exception 'Недостаточно прав';
  end if;


  -- 3. Проверяем введённое количество

  if p_actual_quantity is null
    or p_actual_quantity < 0 then

    raise exception
      'Укажите неотрицательное количество товара';

  end if;


  -- 4. Находим и блокируем инвентаризацию

  select i.*
  into v_inventory
  from public.inventories i
  join public.inventory_items it
    on it.inventory_id = i.id
  where it.id = p_item_id
  for update of i;

  if not found then
    raise exception 'Позиция не найдена';
  end if;

  if v_inventory.status <> 'draft' then
    raise exception
      'Инвентаризация уже закрыта';
  end if;


  -- 5. Получаем проверяемую позицию

  select *
  into v_item
  from public.inventory_items
  where id = p_item_id;

  if v_item.counted_at
    is distinct from p_seen_counted_at then

    raise exception
      'Результат изменён другим сотрудником. Обновите данные';

  end if;


  -- 6. Проверяем актуальность товара

  select *
  into v_product
  from public.products
  where id = v_item.product_id
    and is_active = true
  for update;

  if not found then
    raise exception 'Товар больше не активен';
  end if;

  if v_product.product_group
    is distinct from v_item.product_group then

    raise exception 'Группа товара изменилась';

  end if;


  -- 7. Получаем текущий складской остаток

  select *
  into v_balance
  from public.stock_balances
  where product_id = v_item.product_id
    and location = v_item.location
  for update;


  -- 8. Проверяем версию и количество

  if v_balance.inventory_revision
       is distinct from p_seen_revision

    or coalesce(v_balance.quantity, 0)
       is distinct from p_seen_quantity then

    raise exception
      'Остаток изменился. Обновите данные и пересчитайте товар';

  end if;


  -- 9. Сохраняем результат проверки

  update public.inventory_items
  set
    expected_quantity = coalesce(
      v_balance.quantity, 0
    ),
    actual_quantity = p_actual_quantity,
    balance_revision = v_balance.inventory_revision,
    counted_by = v_actor.id,
    counted_by_name = v_actor.full_name,
    counted_at = clock_timestamp(),
    comment = nullif(trim(p_comment), '')
  where id = p_item_id;

end;
$$;


-- 10. Настраиваем права доступа

revoke all on function public.save_inventory_item(
  uuid, integer, integer, uuid, timestamptz, text
)
from public, anon, authenticated;

grant execute on function public.save_inventory_item(
  uuid, integer, integer, uuid, timestamptz, text
)
to authenticated;

commit;