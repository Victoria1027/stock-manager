import { useEffect, useState } from 'react'
import { supabase } from './supabase'


// 1. Определяем дату по московскому времени

function getMoscowDate(value) {
  return new Date(value).toLocaleDateString('ru-RU', {
    timeZone: 'Europe/Moscow'
  })
}


// 2. Проверяем, является ли день средой

function isWednesday(value) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Moscow',
    weekday: 'long'
  }).format(new Date(value)) === 'Wednesday'
}


// 3. Создаём компонент напоминания

function InventoryReminder({ onOpenInventory }) {

  const [reminder, setReminder] = useState(null)
  const [error, setError] = useState('')


  // 4. Получаем данные из Supabase

  useEffect(() => {

    let cancelled = false

    async function loadReminder() {

      try {

        const [draftResult, completedResult] =
          await Promise.all([

            // Ищем незавершённую инвентаризацию

            supabase
              .from('inventories')
              .select('id, created_by_name, created_at')
              .eq('status', 'draft')
              .maybeSingle(),

            // Ищем последнюю завершённую

            supabase
              .from('inventories')
              .select('finished_at')
              .eq('status', 'completed')
              .order('finished_at', { ascending: false })
              .limit(1)
              .maybeSingle()

          ])

        if (cancelled) return

        if (draftResult.error) throw draftResult.error
        if (completedResult.error) throw completedResult.error


        // 5. Проверяем текущую дату

        const today = new Date()

        const completedToday =
          completedResult.data &&
          getMoscowDate(completedResult.data.finished_at) ===
          getMoscowDate(today)


        // 6. Определяем тип напоминания

        if (draftResult.data) {

          setReminder('draft')

        } else if (isWednesday(today) && !completedToday) {

          setReminder('scheduled')

        } else {

          setReminder(null)

        }

        setError('')

      } catch (error) {

        if (!cancelled) {
          setReminder(null)
          setError(error.message)
        }

      }

    }

    loadReminder()

    return () => {
      cancelled = true
    }

  }, [])


  // 7. Обрабатываем отсутствие напоминания

  if (error) {
    return (
      <p className="error-message">
        Не удалось проверить статус инвентаризации: {error}
      </p>
    )
  }

  if (!reminder) return null


  // 8. Отображаем напоминание

  return (
    <section className="inventory-reminder">

      <h3>
        {reminder === 'draft'
          ? 'Есть незавершённая инвентаризация'
          : 'Сегодня день инвентаризации'}
      </h3>

      <p>
        {reminder === 'draft'
          ? 'Продолжите проверку складских остатков.'
          : 'Необходимо провести проверку фактических остатков.'}
      </p>

      <button
        type="button"
        onClick={onOpenInventory}
      >
        {reminder === 'draft'
          ? 'Продолжить инвентаризацию'
          : 'Перейти к инвентаризации'}
      </button>

    </section>
  )
}

export default InventoryReminder