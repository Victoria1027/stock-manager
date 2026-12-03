--
-- PostgreSQL database dump
--

\restrict btGFBaBpigaBaldG8TW5vEP7sL8PSqxEjEjw9aar6dqkwwLZxjUxgahdw3skdSC

-- Dumped from database version 17.11
-- Dumped by pg_dump version 19.0

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: pg_database_owner
--

CREATE SCHEMA public;


ALTER SCHEMA public OWNER TO pg_database_owner;

--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: pg_database_owner
--

COMMENT ON SCHEMA public IS 'standard public schema';


--
-- Name: add_product(text, text, text, boolean, text, integer, text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.add_product(p_name text, p_unit text, p_product_group text, p_allows_sale boolean, p_category text DEFAULT NULL::text, p_min_stock integer DEFAULT 0, p_brand text DEFAULT NULL::text, p_variant text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_product_id uuid;
  v_name text;
  v_brand text;
begin
  if not public.is_active_staff() then
    raise exception 'Нет доступа';
  end if;

  v_name := lower(trim(coalesce(p_name, '')));
  v_brand := upper(trim(coalesce(p_brand, '')));

  if v_name = '' or trim(coalesce(p_unit, '')) = '' then
    raise exception 'Название и единица измерения обязательны';
  end if;

  if p_product_group is null
     or p_product_group not in ('barbers', 'admins') then
    raise exception 'Некорректная группа товара';
  end if;

  if p_allows_sale is null then
    raise exception 'Необходимо указать разрешение продажи';
  end if;

  if p_min_stock is null or p_min_stock < 0 then
    raise exception 'Минимальный остаток не может быть отрицательным';
  end if;

  if p_product_group = 'admins' and p_allows_sale then
    raise exception 'Администраторские товары нельзя продавать';
  end if;

  if p_allows_sale and (
    v_brand in ('PRORASO', 'NISHMAN')
    or v_name like '%краск%'
    or v_name like '%оксигент%'
    or v_name like '%окислител%'
    or v_name like '%воск%'
    or v_name like '%лезви%'
    or v_name like '%гель алоэ%'
    or v_name like '%скраб%'
    or v_name like '%пеньюар%'
  ) then
    raise exception 'Для этого товара продажа запрещена';
  end if;

  insert into public.products (
    name, category, unit, min_stock,
    product_group, allows_sale, brand, variant
  )
  values (
    trim(p_name),
    nullif(trim(coalesce(p_category, '')), ''),
    trim(p_unit),
    p_min_stock,
    p_product_group,
    p_allows_sale,
    nullif(trim(coalesce(p_brand, '')), ''),
    nullif(trim(coalesce(p_variant, '')), '')
  )
  returning id into v_product_id;

  -- Для всех товаров создаём складской остаток
  insert into public.stock_balances (
    product_id, location, quantity
  )
  values (v_product_id, 'warehouse', 0);

  -- Для барберских товаров создаём остаток на продаже
  if p_product_group = 'barbers' then
    insert into public.stock_balances (
      product_id, location, quantity
    )
    values (v_product_id, 'sale', 0);
  end if;

  return v_product_id;
end;
$$;


ALTER FUNCTION public.add_product(p_name text, p_unit text, p_product_group text, p_allows_sale boolean, p_category text, p_min_stock integer, p_brand text, p_variant text) OWNER TO postgres;

--
-- Name: can_view_staff_profile(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.can_view_staff_profile(p_target_role text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles viewer
        WHERE viewer.id = (SELECT auth.uid())
          AND viewer.is_active = true
          AND (
              viewer.role = 'owner'
              OR (
                  viewer.role = 'art_director'
                  AND p_target_role IN ('admin', 'senior_admin')
              )
              OR (
                  viewer.role = 'senior_admin'
                  AND p_target_role = 'admin'
              )
          )
    );
$$;


ALTER FUNCTION public.can_view_staff_profile(p_target_role text) OWNER TO postgres;

--
-- Name: capture_product_deactivation_actor(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.capture_product_deactivation_actor() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
BEGIN
    IF NEW.deactivated_by IS NOT NULL THEN
        SELECT p.full_name, u.email
        INTO NEW.deactivated_by_name, NEW.deactivated_by_email
        FROM public.profiles p
        LEFT JOIN auth.users u ON u.id = p.id
        WHERE p.id = NEW.deactivated_by;

        IF NOT FOUND THEN
            RETURN NEW;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;


ALTER FUNCTION public.capture_product_deactivation_actor() OWNER TO postgres;

--
-- Name: capture_stock_movement_actor(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.capture_stock_movement_actor() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
BEGIN
    IF NEW.performed_by IS NOT NULL THEN
        SELECT p.full_name, u.email
        INTO NEW.performed_by_name, NEW.performed_by_email
        FROM public.profiles p
        LEFT JOIN auth.users u ON u.id = p.id
        WHERE p.id = NEW.performed_by;

        IF NOT FOUND THEN
            -- Если профиль не найден, не затираем уже сохранённые данные
            RETURN NEW;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;


ALTER FUNCTION public.capture_stock_movement_actor() OWNER TO postgres;

--
-- Name: deactivate_product(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.deactivate_product(p_product_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if not public.is_active_staff() then
    raise exception 'Нет доступа';
  end if;

  -- Владелец, арт-директор и старший администратор
  if not exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.is_active = true
      and p.role in (
        'owner',
        'art_director',
        'senior_admin'
      )
  ) then
    raise exception 'Недостаточно прав';
  end if;

  perform 1
  from public.products
  where id = p_product_id
    and is_active = true
  for update;

  if not found then
    raise exception 'Активный товар не найден';
  end if;

  -- Нельзя деактивировать товар с остатками
  if exists (
    select 1
    from public.stock_balances
    where product_id = p_product_id
      and quantity > 0
  ) then
    raise exception 'Сначала обнулите остатки товара';
  end if;

  update public.products
  set is_active = false,
      deactivated_at = now(),
      deactivated_by = (select auth.uid())
  where id = p_product_id;
end;
$$;


ALTER FUNCTION public.deactivate_product(p_product_id uuid) OWNER TO postgres;

--
-- Name: get_restock_recommendations(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.get_restock_recommendations() RETURNS TABLE(product_id uuid, product_name text, product_group text, unit text, current_stock bigint, min_stock integer, restock_method text, recommended_order_qty integer, last_receipt_date date, next_restock_date date, days_until_restock integer, restock_status text)
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
    with balances as (
        select
            sb.product_id,
            sum(sb.quantity) as total_stock
        from public.stock_balances sb
        where sb.location = 'warehouse'
        group by sb.product_id
    ),
    receipts as (
        select
            sm.product_id,
            max(
                (sm.created_at at time zone 'Europe/Moscow')::date
            ) as last_receipt
        from public.stock_movements sm
        where sm.movement_type = 'receipt'
  and sm.is_test = false
        group by sm.product_id
    ),
    calculated as (
        select
            p.id,
            p.name,
            p.product_group,
            p.unit,
            coalesce(b.total_stock, 0) as current_stock,
            p.min_stock,
            p.restock_method,
            p.recommended_order_qty,
            p.manual_restock,
            coalesce(
                r.last_receipt,
                p.initial_receipt_date
            ) as last_receipt_date,
            coalesce(
                r.last_receipt,
                p.initial_receipt_date
            ) + p.restock_interval_days
                as next_restock_date
        from public.products p
        left join balances b
            on b.product_id = p.id
        left join receipts r
            on r.product_id = p.id
        where p.is_active = true
          and p.product_group = 'admins'
    )
    select
        c.id,
        c.name,
        c.product_group,
        c.unit,
        c.current_stock,
        c.min_stock,
        c.restock_method,
        c.recommended_order_qty,
        c.last_receipt_date,
        c.next_restock_date,
        c.next_restock_date
            - (now() at time zone 'Europe/Moscow')::date,
        case
            when c.manual_restock
                then 'required'

            when c.restock_method in ('quantity', 'combined')
                and c.current_stock <= c.min_stock
                then 'required'

            when c.restock_method in ('time', 'combined')
                and c.current_stock = 0
                then 'required'

            when c.restock_method in ('time', 'combined')
                and c.next_restock_date is null
                then 'setup_required'

            when c.restock_method in ('time', 'combined')
                and c.next_restock_date
                    <= (now() at time zone 'Europe/Moscow')::date
                then 'required'

            when c.restock_method in ('time', 'combined')
                and c.next_restock_date
                    <= (now() at time zone 'Europe/Moscow')::date + 7
                then 'soon'

            else 'normal'
        end
    from calculated c;
$$;


ALTER FUNCTION public.get_restock_recommendations() OWNER TO postgres;

--
-- Name: get_stock_forecast(integer, integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.get_stock_forecast(p_history_days integer DEFAULT 30, p_forecast_days integer DEFAULT 14) RETURNS TABLE(product_id uuid, product_name text, brand text, variant text, product_group text, unit text, available_stock bigint, consumed_quantity bigint, history_days integer, average_daily_usage numeric, days_remaining numeric, recommended_quantity bigint, forecast_status text)
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
with settings as (
    select
        (now() at time zone 'Europe/Moscow')::date as today,
        greatest(30, least(p_history_days, 90)) as analysis_days,
        greatest(1, least(p_forecast_days, 90)) as purchase_days
),

balances as (
    select
        sb.product_id,
        sum(sb.quantity) as total_stock
    from public.stock_balances sb
    where sb.location in ('warehouse', 'sale')
    group by sb.product_id
),

products_data as (
    select
        p.*,
        coalesce(b.total_stock, 0) as stock,
        s.today,
        s.purchase_days,
        greatest(
            p.tracking_started_at,
            s.today - s.analysis_days
        ) as period_start,
        case
            when p.tracking_started_at is null then 0
            else greatest(
                0,
                least(
                    s.analysis_days,
                    s.today - p.tracking_started_at
                )
            )
        end as observed_days
    from public.products p
    cross join settings s
    left join balances b
        on b.product_id = p.id
    where p.is_active = true
      and p.forecast_enabled = true
),

consumption as (
    select
        p.id,
        coalesce(sum(sm.quantity), 0) as consumed
    from products_data p
    left join public.stock_movements sm
        on sm.product_id = p.id
        and sm.is_test = false
        and p.tracking_started_at is not null
        and (sm.created_at at time zone 'Europe/Moscow')::date
            >= p.period_start
        and (sm.created_at at time zone 'Europe/Moscow')::date
            < p.today
        and (
            (
                sm.movement_type = 'transfer'
                and sm.from_location in ('warehouse', 'sale')
                and sm.to_location = 'in_use'
            )
            or (
                sm.movement_type = 'sale'
                and sm.from_location in ('warehouse', 'sale')
            )
            or (
                sm.movement_type = 'writeoff'
                and sm.from_location in ('warehouse', 'sale')
            )
        )
    group by p.id
),

calculated as (
    select
        p.*,
        c.consumed,
        case
            when p.observed_days >= 30
            then c.consumed::numeric / p.observed_days
            else null
        end as daily_usage
    from products_data p
    join consumption c on c.id = p.id
)

select
    c.id,
    c.name,
    c.brand,
    c.variant,
    c.product_group,
    c.unit,
    c.stock,
    c.consumed,
    c.observed_days,
    round(c.daily_usage, 3),

    case
        when c.daily_usage > 0
        then round(c.stock / c.daily_usage, 1)
        else null
    end,

    case
        when c.observed_days >= 30
        then greatest(
            0,
            ceil(
                c.daily_usage
                * c.purchase_days
                * (1 + c.safety_stock_percent / 100.0)
                - c.stock
            )
        )::bigint
        else null
    end,

    case
        when c.observed_days < 30
        then 'insufficient_data'
        when c.daily_usage = 0
        then 'no_consumption'
        else 'calculated'
    end

from calculated c;
$$;


ALTER FUNCTION public.get_stock_forecast(p_history_days integer, p_forecast_days integer) OWNER TO postgres;

--
-- Name: get_stock_period_summary(date, date); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.get_stock_period_summary(p_date_from date, p_date_to date) RETURNS TABLE(product_id uuid, product_name text, brand text, variant text, unit text, receipt_count bigint, transfer_count bigint, sale_count bigint, writeoff_count bigint, used_quantity bigint, sold_quantity bigint, written_off_quantity bigint)
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  select
    sm.product_id,
    p.name,
    p.brand,
    p.variant,
    p.unit,

    count(*) filter (
      where sm.movement_type = 'receipt'
    ),

    count(*) filter (
      where sm.movement_type = 'transfer'
    ),

    count(*) filter (
      where sm.movement_type = 'sale'
    ),

    count(*) filter (
      where sm.movement_type = 'writeoff'
    ),

    coalesce(sum(sm.quantity) filter (
      where sm.movement_type = 'transfer'
        and sm.from_location in ('warehouse', 'sale')
        and sm.to_location = 'in_use'
    ), 0),

    coalesce(sum(sm.quantity) filter (
      where sm.movement_type = 'sale'
        and sm.from_location in ('warehouse', 'sale')
    ), 0),

    coalesce(sum(sm.quantity) filter (
      where sm.movement_type = 'writeoff'
        and sm.from_location in ('warehouse', 'sale')
    ), 0)

  from public.stock_movements sm
  left join public.products p
    on p.id = sm.product_id

  where sm.is_test = false
    and sm.created_at >= (
      p_date_from::timestamp
      at time zone 'Europe/Moscow'
    )
    and sm.created_at < (
      (p_date_to + 1)::timestamp
      at time zone 'Europe/Moscow'
    )

  group by
    sm.product_id,
    p.name,
    p.brand,
    p.variant,
    p.unit;
$$;


ALTER FUNCTION public.get_stock_period_summary(p_date_from date, p_date_to date) OWNER TO postgres;

--
-- Name: get_stock_purchase_forecast(date, date); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.get_stock_purchase_forecast(p_date_from date, p_date_to date) RETURNS TABLE(product_id uuid, product_name text, brand text, variant text, product_group text, unit text, available_stock bigint, consumed_quantity bigint, history_days integer, recommended_quantity bigint, next_restock_date date, forecast_status text)
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
with settings as (
  select
    (now() at time zone 'Europe/Moscow')::date as today
),

balances as (
  select
    sb.product_id,
    sum(sb.quantity) as stock
  from public.stock_balances sb
  where sb.location in ('warehouse', 'sale')
  group by sb.product_id
),

products_data as (
  select
    p.*,
    s.today,
    coalesce(b.stock, 0) as stock,

    greatest(
      p.tracking_started_at,
      p_date_from
    ) as period_start,

    least(
      p_date_to,
      s.today - 1
    ) as period_end

  from public.products p
  cross join settings s
  left join balances b
    on b.product_id = p.id

  where p.is_active = true
    and p.forecast_enabled = true
    and p_date_from <= p_date_to
),

observed as (
  select
    p.*,
    case
      when p.tracking_started_at is null then 0
      else greatest(
        0,
        p.period_end - p.period_start + 1
      )
    end as observed_days

  from products_data p
),

period_movements as (
  select
    sm.*,
    (sm.created_at at time zone 'Europe/Moscow')::date
      as movement_date

  from public.stock_movements sm
  join observed p
    on p.id = sm.product_id

  where sm.is_test = false
    and p.observed_days > 0

    and sm.created_at >= (
      p.period_start::timestamp
      at time zone 'Europe/Moscow'
    )

    and sm.created_at < (
      (p.period_end + 1)::timestamp
      at time zone 'Europe/Moscow'
    )
),

consumption as (
  select
    sm.product_id,
    sum(sm.quantity) as consumed

  from period_movements sm

  where (
    sm.movement_type = 'transfer'
    and sm.from_location in ('warehouse', 'sale')
    and sm.to_location = 'in_use'
  )
  or (
    sm.movement_type = 'sale'
    and sm.from_location in ('warehouse', 'sale')
  )
  or (
    sm.movement_type = 'writeoff'
    and sm.from_location in ('warehouse', 'sale')
  )

  group by sm.product_id
),

receipt_dates as (
  select distinct
    product_id,
    movement_date

  from period_movements
  where movement_type = 'receipt'
),

receipt_intervals as (
  select
    product_id,

    movement_date - lag(movement_date) over (
      partition by product_id
      order by movement_date
    ) as interval_days

  from receipt_dates
),

purchase_cycles as (
  select
    product_id,
    count(interval_days) as interval_count,

    percentile_cont(0.5) within group (
      order by interval_days
    ) as typical_interval

  from receipt_intervals
  where interval_days > 0
  group by product_id
),

calculated as (
  select
    p.*,
    coalesce(c.consumed, 0) as consumed,

    case
      when p.observed_days >= 30
      then coalesce(c.consumed, 0)::numeric
        / p.observed_days
      else null
    end as daily_usage,

    case
      when pc.interval_count >= 2
      then pc.typical_interval::numeric
      else null
    end as purchase_interval

  from observed p
  left join consumption c
    on c.product_id = p.id
  left join purchase_cycles pc
    on pc.product_id = p.id
),

forecast_dates as (
  select
    c.*,

    case
      when c.manual_restock
        or c.stock <= c.min_stock
      then c.today

      when c.daily_usage > 0
      then c.today + floor(
        (c.stock - c.min_stock) / c.daily_usage
      )::integer

      else null
    end as purchase_date

  from calculated c
),

statuses as (
  select
    f.*,

    case
      when f.purchase_date <= f.today
        then 'required'

      when f.observed_days < 30
        then 'insufficient_data'

      when f.daily_usage = 0
        then 'no_consumption'

      when f.purchase_date <= f.today + 7
        then 'soon'

      else 'normal'
    end as purchase_status

  from forecast_dates f
)

select
  s.id,
  s.name,
  s.brand,
  s.variant,
  s.product_group,
  s.unit,
  s.stock,
  s.consumed,
  s.observed_days,

  case
    when s.purchase_status = 'required'
      and s.daily_usage > 0
      and s.purchase_interval is not null

    then nullif(
      greatest(
        0,
        ceil(
          s.daily_usage
          * s.purchase_interval
          * (1 + s.safety_stock_percent / 100.0)
        ) + s.min_stock - s.stock
      )::bigint,
      0
    )

    when s.purchase_status = 'normal'
      then 0::bigint

    else null
  end,

  s.purchase_date,
  s.purchase_status

from statuses s;
$$;


ALTER FUNCTION public.get_stock_purchase_forecast(p_date_from date, p_date_to date) OWNER TO postgres;

--
-- Name: is_active_staff(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.is_active_staff() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.is_active = true
  );
$$;


ALTER FUNCTION public.is_active_staff() OWNER TO postgres;

--
-- Name: is_owner(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.is_owner() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'owner'
      and p.is_active = true
  );
$$;


ALTER FUNCTION public.is_owner() OWNER TO postgres;

--
-- Name: is_staff_manager(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.is_staff_manager() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = (SELECT auth.uid())
      AND p.is_active = true
      AND p.role IN ('art_director', 'senior_admin')
  );
$$;


ALTER FUNCTION public.is_staff_manager() OWNER TO postgres;

--
-- Name: perform_stock_movement(uuid, text, integer, text, text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.perform_stock_movement(p_product_id uuid, p_movement_type text, p_quantity integer, p_from_location text DEFAULT NULL::text, p_to_location text DEFAULT NULL::text, p_comment text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_product public.products%rowtype;
  v_current_quantity integer;
  v_warehouse_after integer;
  v_sale_after integer;
begin
  -- Проверяем пользователя
  if not public.is_active_staff() then
    raise exception 'Нет доступа: активный профиль сотрудника не найден';
  end if;

  -- Проверяем количество
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Количество должно быть больше нуля';
  end if;

  -- Блокируем товар на время операции
  select *
  into v_product
  from public.products
  where id = p_product_id
    and is_active = true
  for update;

  if not found then
    raise exception 'Товар не найден или неактивен';
  end if;

  -- Проверяем тип операции
  if p_movement_type is null or p_movement_type not in ('receipt', 'transfer', 'sale', 'writeoff') then
    raise exception 'Неизвестный тип операции';
  end if;

  -- Проверяем правила поступления
  if p_movement_type = 'receipt' then
    if p_from_location is not null
       or p_to_location is distinct from 'warehouse' then
      raise exception 'Поступление возможно только на склад';
    end if;
  end if;

  -- Проверяем правила перемещения
  if p_movement_type = 'transfer' then
    if p_from_location is null
       or p_to_location is null
       or p_from_location = p_to_location
       or p_from_location not in ('warehouse', 'sale')
       or p_to_location not in ('warehouse', 'sale', 'in_use') then
      raise exception 'Некорректное перемещение';
    end if;

    if p_to_location = 'sale' and not v_product.allows_sale then
      raise exception 'Этот товар запрещено выставлять на продажу';
    end if;
  end if;

  -- Продажа возможна только из зоны продажи
  if p_movement_type = 'sale' then
    if not v_product.allows_sale then
      raise exception 'Продажа этого товара запрещена';
    end if;

    if p_from_location is distinct from 'sale' or p_to_location is not null then
      raise exception 'Продажа возможна только из зоны продажи';
    end if;
  end if;

  -- Проверяем правила списания
  if p_movement_type = 'writeoff' then
    if p_from_location is null
       or p_from_location not in ('warehouse', 'sale')
       or p_to_location is not null then
      raise exception 'Некорректное списание';
    end if;
  end if;

  -- Администраторские товары учитываются только на складе
  if v_product.product_group = 'admins' then
    if p_from_location is not null and p_from_location <> 'warehouse' then
      raise exception 'Администраторские товары учитываются только на складе';
    end if;

    if p_to_location is not null and p_to_location is distinct from 'warehouse' then
      raise exception 'Администраторские товары учитываются только на складе';
    end if;

    if p_movement_type in ('transfer', 'sale') then
      raise exception 'Для администраторских товаров эта операция недоступна';
    end if;
  end if;

  -- Поступление увеличивает остаток
  if p_movement_type = 'receipt' then
    insert into public.stock_balances (
      product_id, location, quantity
    )
    values (
      p_product_id, p_to_location, p_quantity
    )
    on conflict (product_id, location)
    do update set
      quantity = public.stock_balances.quantity + excluded.quantity,
      updated_at = now();

  else
    -- Находим и блокируем остаток источника
    select quantity
    into v_current_quantity
    from public.stock_balances
    where product_id = p_product_id
      and location = p_from_location
    for update;

    if not found then
      raise exception 'Остаток в выбранной зоне не найден';
    end if;

    if v_current_quantity < p_quantity then
      raise exception 'Недостаточно товара. Доступно: %', v_current_quantity;
    end if;

    -- Уменьшаем остаток источника
    update public.stock_balances
    set quantity = quantity - p_quantity,
        updated_at = now()
    where product_id = p_product_id
      and location = p_from_location;

    -- Выдача в работу завершает учёт доступного запаса.
    -- in_use остаётся обозначением назначения в журнале.
    if p_movement_type = 'transfer' and p_to_location <> 'in_use' then
      insert into public.stock_balances (
        product_id, location, quantity
      )
      values (
        p_product_id, p_to_location, p_quantity
      )
      on conflict (product_id, location)
      do update set
        quantity = public.stock_balances.quantity + excluded.quantity,
        updated_at = now();
    end if;
  end if;

  -- Фиксируем остатки после операции под той же блокировкой товара.
  select
    coalesce(max(quantity) filter (where location = 'warehouse'), 0),
    coalesce(max(quantity) filter (where location = 'sale'), 0)
  into v_warehouse_after, v_sale_after
  from public.stock_balances
  where product_id = p_product_id;

  -- Записываем операцию в журнал
  insert into public.stock_movements (
    product_id,
    movement_type,
    from_location,
    to_location,
    quantity,
    performed_by,
    comment,
    warehouse_quantity_after,
    sale_quantity_after
  )
  values (
    p_product_id,
    p_movement_type,
    p_from_location,
    p_to_location,
    p_quantity,
    auth.uid(),
    p_comment,
    v_warehouse_after,
    v_sale_after
  );
end;
$$;


ALTER FUNCTION public.perform_stock_movement(p_product_id uuid, p_movement_type text, p_quantity integer, p_from_location text, p_to_location text, p_comment text) OWNER TO postgres;

--
-- Name: rls_auto_enable(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.rls_auto_enable() RETURNS event_trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  cmd record;
  tbl name;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        SELECT c.relname INTO tbl FROM pg_catalog.pg_class c WHERE c.oid = cmd.objid;
        EXECUTE format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$$;


ALTER FUNCTION public.rls_auto_enable() OWNER TO postgres;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: legacy_in_use_balances; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.legacy_in_use_balances (
    balance_id uuid NOT NULL,
    product_id uuid NOT NULL,
    quantity integer NOT NULL,
    balance_updated_at timestamp with time zone NOT NULL,
    archived_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT legacy_in_use_balances_quantity_check CHECK ((quantity >= 0))
);


ALTER TABLE public.legacy_in_use_balances OWNER TO postgres;

--
-- Name: products; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.products (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    category text,
    unit text DEFAULT 'шт.'::text NOT NULL,
    min_stock integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    product_group text DEFAULT 'barbers'::text NOT NULL,
    allows_sale boolean DEFAULT true NOT NULL,
    brand text,
    variant text,
    deactivated_at timestamp with time zone,
    deactivated_by uuid,
    deactivated_by_name text,
    deactivated_by_email text,
    restock_method text DEFAULT 'quantity'::text NOT NULL,
    restock_interval_days integer,
    recommended_order_qty integer,
    initial_receipt_date date,
    manual_restock boolean DEFAULT false NOT NULL,
    forecast_enabled boolean DEFAULT true NOT NULL,
    forecast_period_days integer DEFAULT 30 NOT NULL,
    safety_stock_percent integer DEFAULT 0 NOT NULL,
    tracking_started_at date,
    CONSTRAINT products_forecast_period_days_check CHECK ((forecast_period_days > 0)),
    CONSTRAINT products_product_group_check CHECK ((product_group = ANY (ARRAY['barbers'::text, 'admins'::text]))),
    CONSTRAINT products_recommended_order_qty_check CHECK ((recommended_order_qty > 0)),
    CONSTRAINT products_restock_interval_days_check CHECK ((restock_interval_days > 0)),
    CONSTRAINT products_restock_method_check CHECK ((restock_method = ANY (ARRAY['quantity'::text, 'time'::text, 'combined'::text, 'manual'::text]))),
    CONSTRAINT products_safety_stock_percent_check CHECK (((safety_stock_percent >= 0) AND (safety_stock_percent <= 100)))
);


ALTER TABLE public.products OWNER TO postgres;

--
-- Name: profiles; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.profiles (
    id uuid NOT NULL,
    full_name text NOT NULL,
    role text DEFAULT 'admin'::text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT profiles_role_check CHECK ((role = ANY (ARRAY['owner'::text, 'art_director'::text, 'senior_admin'::text, 'admin'::text])))
);


ALTER TABLE public.profiles OWNER TO postgres;

--
-- Name: stock_balances; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.stock_balances (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    product_id uuid NOT NULL,
    location text NOT NULL,
    quantity integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT stock_balances_location_check CHECK ((location = ANY (ARRAY['warehouse'::text, 'sale'::text]))),
    CONSTRAINT stock_balances_quantity_check CHECK ((quantity >= 0))
);


ALTER TABLE public.stock_balances OWNER TO postgres;

--
-- Name: stock_movements; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.stock_movements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    product_id uuid NOT NULL,
    movement_type text NOT NULL,
    from_location text,
    to_location text,
    quantity integer NOT NULL,
    performed_by uuid,
    comment text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    performed_by_name text,
    performed_by_email text,
    is_test boolean DEFAULT false NOT NULL,
    warehouse_quantity_after integer,
    sale_quantity_after integer,
    CONSTRAINT stock_movements_check CHECK ((((movement_type = 'receipt'::text) AND (from_location IS NULL) AND (to_location IS NOT NULL)) OR ((movement_type = 'transfer'::text) AND (from_location IS NOT NULL) AND (to_location IS NOT NULL) AND (from_location <> to_location)) OR ((movement_type = ANY (ARRAY['sale'::text, 'writeoff'::text])) AND (from_location IS NOT NULL) AND (to_location IS NULL)))),
    CONSTRAINT stock_movements_from_location_check CHECK ((from_location = ANY (ARRAY['warehouse'::text, 'sale'::text, 'in_use'::text]))),
    CONSTRAINT stock_movements_movement_type_check CHECK ((movement_type = ANY (ARRAY['receipt'::text, 'transfer'::text, 'sale'::text, 'writeoff'::text]))),
    CONSTRAINT stock_movements_quantity_check CHECK ((quantity > 0)),
    CONSTRAINT stock_movements_sale_quantity_after_check CHECK ((sale_quantity_after >= 0)),
    CONSTRAINT stock_movements_to_location_check CHECK ((to_location = ANY (ARRAY['warehouse'::text, 'sale'::text, 'in_use'::text]))),
    CONSTRAINT stock_movements_warehouse_quantity_after_check CHECK ((warehouse_quantity_after >= 0))
);


ALTER TABLE public.stock_movements OWNER TO postgres;

--
-- Name: legacy_in_use_balances legacy_in_use_balances_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.legacy_in_use_balances
    ADD CONSTRAINT legacy_in_use_balances_pkey PRIMARY KEY (balance_id);


--
-- Name: products products_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_pkey PRIMARY KEY (id);


--
-- Name: profiles profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);


--
-- Name: stock_balances stock_balances_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.stock_balances
    ADD CONSTRAINT stock_balances_pkey PRIMARY KEY (id);


--
-- Name: stock_balances stock_balances_product_id_location_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.stock_balances
    ADD CONSTRAINT stock_balances_product_id_location_key UNIQUE (product_id, location);


--
-- Name: stock_movements stock_movements_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_pkey PRIMARY KEY (id);


--
-- Name: products_brand_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX products_brand_idx ON public.products USING btree (brand);


--
-- Name: products_group_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX products_group_idx ON public.products USING btree (product_group);


--
-- Name: stock_movements_created_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX stock_movements_created_at_idx ON public.stock_movements USING btree (created_at);


--
-- Name: stock_movements_product_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX stock_movements_product_id_idx ON public.stock_movements USING btree (product_id);


--
-- Name: products trg_capture_product_deactivation_actor; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_capture_product_deactivation_actor BEFORE INSERT OR UPDATE OF deactivated_by ON public.products FOR EACH ROW EXECUTE FUNCTION public.capture_product_deactivation_actor();


--
-- Name: stock_movements trg_capture_stock_movement_actor; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_capture_stock_movement_actor BEFORE INSERT OR UPDATE OF performed_by ON public.stock_movements FOR EACH ROW EXECUTE FUNCTION public.capture_stock_movement_actor();


--
-- Name: legacy_in_use_balances legacy_in_use_balances_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.legacy_in_use_balances
    ADD CONSTRAINT legacy_in_use_balances_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE RESTRICT;


--
-- Name: products products_deactivated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_deactivated_by_fkey FOREIGN KEY (deactivated_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: profiles profiles_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: stock_balances stock_balances_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.stock_balances
    ADD CONSTRAINT stock_balances_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE RESTRICT;


--
-- Name: stock_movements stock_movements_performed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_performed_by_fkey FOREIGN KEY (performed_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: stock_movements stock_movements_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE RESTRICT;


--
-- Name: legacy_in_use_balances; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.legacy_in_use_balances ENABLE ROW LEVEL SECURITY;

--
-- Name: products; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

--
-- Name: profiles; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: stock_balances; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.stock_balances ENABLE ROW LEVEL SECURITY;

--
-- Name: stock_balances stock_manager_balances_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY stock_manager_balances_read ON public.stock_balances FOR SELECT TO authenticated USING (public.is_active_staff());


--
-- Name: stock_movements stock_manager_movements_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY stock_manager_movements_read ON public.stock_movements FOR SELECT TO authenticated USING (public.is_active_staff());


--
-- Name: products stock_manager_products_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY stock_manager_products_read ON public.products FOR SELECT TO authenticated USING (public.is_active_staff());


--
-- Name: profiles stock_manager_profiles_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY stock_manager_profiles_read ON public.profiles FOR SELECT TO authenticated USING (((id = ( SELECT auth.uid() AS uid)) OR public.can_view_staff_profile(role)));


--
-- Name: stock_movements; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;

--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: pg_database_owner
--

GRANT USAGE ON SCHEMA public TO postgres;
GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;


--
-- Name: FUNCTION add_product(p_name text, p_unit text, p_product_group text, p_allows_sale boolean, p_category text, p_min_stock integer, p_brand text, p_variant text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.add_product(p_name text, p_unit text, p_product_group text, p_allows_sale boolean, p_category text, p_min_stock integer, p_brand text, p_variant text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.add_product(p_name text, p_unit text, p_product_group text, p_allows_sale boolean, p_category text, p_min_stock integer, p_brand text, p_variant text) TO authenticated;
GRANT ALL ON FUNCTION public.add_product(p_name text, p_unit text, p_product_group text, p_allows_sale boolean, p_category text, p_min_stock integer, p_brand text, p_variant text) TO service_role;


--
-- Name: FUNCTION can_view_staff_profile(p_target_role text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.can_view_staff_profile(p_target_role text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_view_staff_profile(p_target_role text) TO authenticated;
GRANT ALL ON FUNCTION public.can_view_staff_profile(p_target_role text) TO service_role;


--
-- Name: FUNCTION capture_product_deactivation_actor(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.capture_product_deactivation_actor() FROM PUBLIC;
GRANT ALL ON FUNCTION public.capture_product_deactivation_actor() TO service_role;


--
-- Name: FUNCTION capture_stock_movement_actor(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.capture_stock_movement_actor() FROM PUBLIC;
GRANT ALL ON FUNCTION public.capture_stock_movement_actor() TO service_role;


--
-- Name: FUNCTION deactivate_product(p_product_id uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.deactivate_product(p_product_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.deactivate_product(p_product_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.deactivate_product(p_product_id uuid) TO service_role;


--
-- Name: FUNCTION get_restock_recommendations(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.get_restock_recommendations() FROM PUBLIC;
GRANT ALL ON FUNCTION public.get_restock_recommendations() TO authenticated;
GRANT ALL ON FUNCTION public.get_restock_recommendations() TO service_role;


--
-- Name: FUNCTION get_stock_forecast(p_history_days integer, p_forecast_days integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.get_stock_forecast(p_history_days integer, p_forecast_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.get_stock_forecast(p_history_days integer, p_forecast_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.get_stock_forecast(p_history_days integer, p_forecast_days integer) TO service_role;


--
-- Name: FUNCTION get_stock_period_summary(p_date_from date, p_date_to date); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.get_stock_period_summary(p_date_from date, p_date_to date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.get_stock_period_summary(p_date_from date, p_date_to date) TO authenticated;
GRANT ALL ON FUNCTION public.get_stock_period_summary(p_date_from date, p_date_to date) TO service_role;


--
-- Name: FUNCTION get_stock_purchase_forecast(p_date_from date, p_date_to date); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.get_stock_purchase_forecast(p_date_from date, p_date_to date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.get_stock_purchase_forecast(p_date_from date, p_date_to date) TO authenticated;
GRANT ALL ON FUNCTION public.get_stock_purchase_forecast(p_date_from date, p_date_to date) TO service_role;


--
-- Name: FUNCTION is_active_staff(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.is_active_staff() FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_active_staff() TO authenticated;
GRANT ALL ON FUNCTION public.is_active_staff() TO service_role;


--
-- Name: FUNCTION is_owner(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.is_owner() FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_owner() TO authenticated;
GRANT ALL ON FUNCTION public.is_owner() TO service_role;


--
-- Name: FUNCTION is_staff_manager(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.is_staff_manager() FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_staff_manager() TO authenticated;
GRANT ALL ON FUNCTION public.is_staff_manager() TO service_role;


--
-- Name: FUNCTION perform_stock_movement(p_product_id uuid, p_movement_type text, p_quantity integer, p_from_location text, p_to_location text, p_comment text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.perform_stock_movement(p_product_id uuid, p_movement_type text, p_quantity integer, p_from_location text, p_to_location text, p_comment text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perform_stock_movement(p_product_id uuid, p_movement_type text, p_quantity integer, p_from_location text, p_to_location text, p_comment text) TO authenticated;
GRANT ALL ON FUNCTION public.perform_stock_movement(p_product_id uuid, p_movement_type text, p_quantity integer, p_from_location text, p_to_location text, p_comment text) TO service_role;


--
-- Name: FUNCTION rls_auto_enable(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC;
GRANT ALL ON FUNCTION public.rls_auto_enable() TO service_role;


--
-- Name: TABLE legacy_in_use_balances; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.legacy_in_use_balances TO service_role;


--
-- Name: TABLE products; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.products TO service_role;
GRANT SELECT ON TABLE public.products TO authenticated;


--
-- Name: TABLE profiles; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.profiles TO service_role;
GRANT SELECT ON TABLE public.profiles TO authenticated;


--
-- Name: TABLE stock_balances; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.stock_balances TO service_role;
GRANT SELECT ON TABLE public.stock_balances TO authenticated;


--
-- Name: TABLE stock_movements; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.stock_movements TO service_role;
GRANT SELECT ON TABLE public.stock_movements TO authenticated;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: postgres
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: supabase_admin
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: postgres
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: supabase_admin
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: postgres
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: supabase_admin
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- PostgreSQL database dump complete
--

\unrestrict btGFBaBpigaBaldG8TW5vEP7sL8PSqxEjEjw9aar6dqkwwLZxjUxgahdw3skdSC

