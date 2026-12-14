begin;

-- 1. Объявляем функцию

create function public.finish_inventory(
  p_inventory_id uuid
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$

declare
  v_actor public.profiles%rowtype;
  v_inventory public.inventories%rowtype;
  v_corrected_count integer;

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


  -- 3. Блокируем инвентаризацию

  select *
  into v_inventory
  from public.inventories
  where id = p_inventory_id
  for update;

  if not found then
    raise exception 'Инвентаризация не найдена';
  end if;

  if v_inventory.status <> 'draft' then
    raise exception 'Инвентаризация уже закрыта';
  end if;


  -- 4. Проверяем заполнение всех позиций

  if not exists (
    select 1
    from public.inventory_items
    where inventory_id = p_inventory_id
  ) then
    raise exception 'Инвентаризация пуста';
  end if;

  if exists (
    select 1
    from public.inventory_items
    where inventory_id = p_inventory_id
      and actual_quantity is null
  ) then
    raise exception 'Не все товары проверены';
  end if;


  -- 5. Защищаем ассортимент и остатки
  -- от одновременных изменений

  lock table public.products
  in share mode;

  perform p.id
  from public.products p
  where p.is_active = true
  order by p.id
  for update;

  lock table public.stock_balances
  in share row exclusive mode;


  -- 6. Проверяем изменение ассортимента

  if exists (

    with current_positions as (

      select
        p.id as product_id,
        p.name as product_name,
        p.brand,
        p.variant,
        p.unit,
        p.product_group,
        z.location

      from public.products p

      cross join (
        values ('warehouse'), ('sale')
      ) as z(location)

      left join public.stock_balances b
        on b.product_id = p.id
        and b.location = z.location

      where p.is_active = true

        and (
          z.location = 'warehouse'
          or (
            p.product_group = 'barbers'
            and (
              p.allows_sale = true
              or coalesce(b.quantity, 0) > 0
            )
          )
        )

    ),

    saved_positions as (

      select *
      from public.inventory_items
      where inventory_id = p_inventory_id

    )

    select 1

    from current_positions p

    full join saved_positions it
      on it.product_id = p.product_id
      and it.location = p.location

    where p.product_id is null
       or it.product_id is null
       or p.product_name is distinct from it.product_name
       or p.brand is distinct from it.brand
       or p.variant is distinct from it.variant
       or p.unit is distinct from it.unit
       or p.product_group is distinct from it.product_group

  ) then

    raise exception
      'Ассортимент изменился. Необходимо начать проверку заново';

  end if;


  -- 7. Проверяем версии складских остатков

  if exists (

    select 1
    from public.inventory_items it

    left join public.stock_balances b
      on b.product_id = it.product_id
      and b.location = it.location

    where it.inventory_id = p_inventory_id

      and (
        b.inventory_revision
          is distinct from it.balance_revision

        or coalesce(b.quantity, 0)
          is distinct from it.expected_quantity
      )

  ) then

    raise exception
      'Остатки изменились. Необходим повторный пересчёт';

  end if;


  -- 8. Не увеличиваем остатки в зоне продажи
  -- для товаров, запрещённых к продаже

  if exists (

    select 1
    from public.inventory_items it
    join public.products p
      on p.id = it.product_id

    where it.inventory_id = p_inventory_id
      and it.location = 'sale'
      and p.allows_sale = false
      and it.actual_quantity > it.expected_quantity

  ) then

    raise exception
      'Нельзя увеличить остаток запрещённого к продаже товара в зоне продажи';

  end if;


  -- 9. Корректируем складские остатки

  insert into public.stock_balances (
    product_id,
    location,
    quantity,
    updated_at
  )

  select
    product_id,
    location,
    actual_quantity,
    clock_timestamp()

  from public.inventory_items

  where inventory_id = p_inventory_id
    and difference <> 0

  on conflict (product_id, location)

  do update set
    quantity = excluded.quantity,
    updated_at = clock_timestamp();


  -- 10. Получаем количество исправленных позиций

  get diagnostics
    v_corrected_count = row_count;


  -- 11. Завершаем инвентаризацию

  update public.inventories

  set
    status = 'completed',
    finished_by = v_actor.id,
    finished_by_name = v_actor.full_name,
    finished_at = clock_timestamp()

  where id = p_inventory_id;


  -- 12. Возвращаем количество корректировок

  return v_corrected_count;

end;
$$;


-- 13. Настраиваем безопасность

revoke all on function public.finish_inventory(uuid)
from public, anon, authenticated;

grant execute on function public.finish_inventory(uuid)
to authenticated;

commit;