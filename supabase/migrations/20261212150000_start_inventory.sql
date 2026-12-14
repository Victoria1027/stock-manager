begin;

-- 1. Создаём серверную функцию

create function public.start_inventory()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$

declare
  v_inventory_id uuid;
  v_actor public.profiles%rowtype;

begin

  -- 2. Проверяем сотрудника

  select *
  into v_actor
  from public.profiles
  where id = (select auth.uid())
    and is_active = true;

  if not found then
    raise exception 'Недостаточно прав';
  end if;


  -- 3. Создаём новую инвентаризацию

  insert into public.inventories (
    created_by,
    created_by_name
  )
  values (
    v_actor.id,
    v_actor.full_name
  )
  on conflict (status)
    where status = 'draft'
  do nothing

  returning id into v_inventory_id;


  -- 4. Если черновик уже существует,
  -- возвращаем его ID

  if v_inventory_id is null then

    select id
    into v_inventory_id
    from public.inventories
    where status = 'draft'
    for update;

    if not found then
      raise exception
        'Статус инвентаризации изменился. Повторите запрос';
    end if;

    return v_inventory_id;

  end if;


  -- 5. Формируем список товаров для проверки

  insert into public.inventory_items (
    inventory_id,
    product_id,
    product_name,
    brand,
    variant,
    unit,
    product_group,
    location,
    expected_quantity,
    balance_revision
  )

  select
    v_inventory_id,
    p.id,
    p.name,
    p.brand,
    p.variant,
    p.unit,
    p.product_group,
    z.location,
    coalesce(b.quantity, 0),
    b.inventory_revision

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
    );


  -- 6. Проверяем наличие товаров

  if not found then
    raise exception 'Нет товаров для инвентаризации';
  end if;


  -- 7. Возвращаем ID инвентаризации

  return v_inventory_id;

end;
$$;


-- 8. Настраиваем права доступа

revoke all on function public.start_inventory()
from public, anon, authenticated;

grant execute on function public.start_inventory()
to authenticated;

commit;