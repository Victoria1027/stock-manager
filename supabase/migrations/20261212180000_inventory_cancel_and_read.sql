begin;

-- 1. Создаём функцию отмены инвентаризации

create function public.cancel_inventory(
  p_inventory_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$

declare
  v_actor public.profiles%rowtype;
  v_inventory public.inventories%rowtype;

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


  -- 3. Находим и блокируем инвентаризацию

  select *
  into v_inventory
  from public.inventories
  where id = p_inventory_id
  for update;

  if not found then
    raise exception 'Инвентаризация не найдена';
  end if;


  -- 4. Проверяем статус

  if v_inventory.status <> 'draft' then
    raise exception 'Инвентаризация уже закрыта';
  end if;


  -- 5. Проверяем полномочия

  if v_inventory.created_by <> v_actor.id

    and v_actor.role not in (
      'owner',
      'art_director',
      'senior_admin'
    )

  then
    raise exception
      'У вас нет прав на отмену этой инвентаризации';
  end if;


  -- 6. Отменяем инвентаризацию

  update public.inventories
  set
    status = 'cancelled',
    finished_by = v_actor.id,
    finished_by_name = v_actor.full_name,
    finished_at = clock_timestamp()
  where id = p_inventory_id;

end;
$$;


-- 7. Настраиваем безопасность

revoke all on function public.cancel_inventory(uuid)
from public, anon, authenticated;

grant execute on function public.cancel_inventory(uuid)
to authenticated;

commit;