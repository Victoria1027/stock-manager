begin;

-- Журнал изменения персональных данных
create table public.staff_profile_changes (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null,
  changed_by uuid not null,
  changed_by_name text not null,
  old_name text not null,
  new_name text not null,
  old_role text not null,
  new_role text not null,
  created_at timestamptz not null default now()
);

alter table public.staff_profile_changes
enable row level security;

revoke all on public.staff_profile_changes
from public, anon, authenticated;

grant select on public.staff_profile_changes
to authenticated;

create policy "owner_read_profile_changes"
on public.staff_profile_changes
for select
to authenticated
using ((select public.is_owner()));


-- Функция редактирования сотрудника
create or replace function public.update_staff_profile(
  p_employee_id uuid,
  p_full_name text,
  p_role text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_employee public.profiles%rowtype;
  v_actor public.profiles%rowtype;
  v_name text;
begin

  -- Проверяем права пользователя
  if not public.is_owner() then
    raise exception 'Недостаточно прав';
  end if;

  -- Не допускаем одновременного изменения ролей
  lock table public.profiles
  in share row exclusive mode;

  -- Повторно проверяем права после блокировки
  select *
  into v_actor
  from public.profiles
  where id = (select auth.uid())
    and role = 'owner'
    and is_active = true;

  if not found then
    raise exception 'Недостаточно прав';
  end if;

  -- Проверяем имя
  v_name := trim(coalesce(p_full_name, ''));

  if v_name = '' or length(v_name) > 120 then
    raise exception 'Некорректное имя сотрудника';
  end if;

  -- Проверяем роль
  if p_role is null or p_role not in (
    'owner',
    'art_director',
    'senior_admin',
    'admin'
  ) then
    raise exception 'Некорректная роль';
  end if;

  -- Получаем редактируемого сотрудника
  select *
  into v_employee
  from public.profiles
  where id = p_employee_id;

  if not found then
    raise exception 'Сотрудник не найден';
  end if;

  -- Защищаем последнего активного владельца
  if v_employee.role = 'owner'
    and v_employee.is_active
    and p_role <> 'owner'
    and not exists (
      select 1
      from public.profiles
      where role = 'owner'
        and is_active = true
        and id <> p_employee_id
    )
  then
    raise exception
      'Нельзя изменить роль последнего активного владельца';
  end if;

  -- Если ничего не изменилось, завершаем функцию
  if v_employee.full_name = v_name
    and v_employee.role = p_role
  then
    return;
  end if;

  -- Обновляем профиль
  update public.profiles
  set full_name = v_name,
      role = p_role
  where id = p_employee_id;

  -- Записываем изменения в историю
  insert into public.staff_profile_changes (
    employee_id,
    changed_by,
    changed_by_name,
    old_name,
    new_name,
    old_role,
    new_role
  )
  values (
    p_employee_id,
    v_actor.id,
    v_actor.full_name,
    v_employee.full_name,
    v_name,
    v_employee.role,
    p_role
  );

end;
$$;

revoke all on function
public.update_staff_profile(uuid, text, text)
from public, anon, authenticated;

grant execute on function
public.update_staff_profile(uuid, text, text)
to authenticated;

commit;