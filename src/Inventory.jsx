import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { matchesProduct } from './productSearch'

// Получаем текущую инвентаризацию
async function readDraft() {
  const { data: draft, error } = await supabase
    .from('inventories')
    .select('*')
    .eq('status', 'draft')
    .maybeSingle()

  if (error) throw error

  if (!draft) {
    return { draft: null, items: [] }
  }

  const { data: items, error: itemsError } =
    await supabase.rpc(
      'get_inventory_draft_items',
      { p_inventory_id: draft.id }
    )

  if (itemsError) throw itemsError

  if (!items?.length) {
    throw new Error(
      'Черновик недоступен. Обновите данные.'
    )
  }

  return { draft, items }
}

// Определяем, проверена ли позиция
function isChecked(item) {
  return (
    item.actual_quantity !== null &&
    !item.needs_recount &&
    !item.product_changed
  )
}

// Названия складских зон
const locationLabels = {
  warehouse: 'На складе',
  sale: 'На продаже'
}

const groupLabels = {
  barbers: 'Товары барберов',
  admins: 'Расходники администраторов'
}

// Форматирование даты и времени

function formatInventoryDate(value) {
  if (!value) return '—'

  return new Date(value).toLocaleString('ru-RU', {
    timeZone: 'Europe/Moscow',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

// Формирование отчёта Excel

async function downloadInventoryReport(inventory, items) {

  // 1. Динамически загружаем библиотеку

  const { default: writeExcelFile } =
    await import('write-excel-file/browser')


  // 2. Рассчитываем статистику

  const checkedItems = items.filter(
    item => item.actual_quantity !== null
  )

  const differences = checkedItems.filter(
    item => item.difference !== 0
  )

  const shortages = differences.filter(
    item => item.difference < 0
  )

  const surpluses = differences.filter(
    item => item.difference > 0
  )

  const completed = inventory.status === 'completed'


  // 3. Оформляем заголовки таблиц

  function header(value) {
    return {
      value,
      fontWeight: 'bold',
      backgroundColor: '#14251F',
      textColor: '#FFFFFF',
      align: 'center',
      alignVertical: 'center',
      height: 28,
      wrap: true
    }
  }


  // 4. Формируем числовые ячейки

  function numberCell(value, format = '0') {

    if (value === null || value === undefined) {
      return null
    }

    return {
      value,
      type: Number,
      format,
      align: 'center'
    }
  }


  // 5. Оформляем расхождения

  function differenceCell(value) {

    const cell = numberCell(value, '+0;-0;0')

    if (!cell) return null

    if (value < 0) {
      return {
        ...cell,
        backgroundColor: '#FFC7CE',
        textColor: '#9C0006',
        fontWeight: 'bold'
      }
    }

    if (value > 0) {
      return {
        ...cell,
        backgroundColor: '#C6EFCE',
        textColor: '#006100',
        fontWeight: 'bold'
      }
    }

    return cell
  }


  // 6. Формируем лист со сводной информацией

  const summaryData = [

    [
      header('STOCK MANAGER'),
      header('Отчёт об инвентаризации')
    ],

    ['Статус', completed ? 'Завершена' : 'Отменена'],

    ['Дата начала', formatInventoryDate(inventory.created_at)],

    ['Дата окончания', formatInventoryDate(inventory.finished_at)],

    ['Начал', inventory.created_by_name],

    ['Завершил / отменил', inventory.finished_by_name],

    [null, null],

    ['Всего позиций', items.length],

    ['Проверено', checkedItems.length],

    ['Не проверено', items.length - checkedItems.length],

    ['Совпадений', checkedItems.length - differences.length],

    ['Расхождений', differences.length],

    ['Недостач', shortages.length],

    ['Излишков', surpluses.length],

    ['Скорректировано позиций', completed ? differences.length : 0]

  ]


  // 7. Формируем товарные таблицы

  function createProductData(products) {

    const headers = [
      'Товар',
      'Бренд',
      'Разновидность',
      'Группа',
      'Зона',
      'Ед.',
      'По системе',
      'По факту',
      'Расхождение',
      'Проверил'
    ].map(header)

    const rows = products.map(item => [

      item.product_name,
      item.brand || '',
      item.variant || '',
      groupLabels[item.product_group],
      locationLabels[item.location],
      item.unit,

      numberCell(item.expected_quantity),
      numberCell(item.actual_quantity),
      differenceCell(item.difference),

      item.counted_by_name || ''

    ])

    return [headers, ...rows]
  }

  // 8. Настраиваем ширину столбцов

  const productColumns = [
    { width: 38 },
    { width: 22 },
    { width: 20 },
    { width: 32 },
    { width: 16 },
    { width: 10 },
    { width: 16 },
    { width: 16 },
    { width: 18 },
    { width: 30 }
  ]


  // 9. Собираем книгу из трёх листов

  const sheets = [

    {
      sheet: 'Сводка',
      data: summaryData,
      columns: [
        { width: 35 },
        { width: 45 }
      ]
    },

    {
      sheet: 'Все товары',
      data: createProductData(items),
      columns: productColumns,
      stickyRowsCount: 1
    },

    {
      sheet: 'Расхождения',
      data: createProductData(differences),
      columns: productColumns,
      stickyRowsCount: 1
    }
  ]

  // 10. Формируем название файла

  const date = new Date(inventory.created_at)
    .toLocaleDateString('ru-RU', {
      timeZone: 'Europe/Moscow'
    })
    .replaceAll('.', '-')

  const filename =
    `Инвентаризация_${date}_${inventory.id.slice(0, 8)}.xlsx`


  // 11. Создаём и скачиваем файл

  await writeExcelFile(sheets).toFile(filename)

}

function InventoryHistory() {

  // 1. Состояния

  const [page, setPage] = useState(0)
  const [result, setResult] = useState(null)
  const [selected, setSelected] = useState(null)

  const pageSize = 20


  // 2. Загружаем историю

  useEffect(() => {
    let cancelled = false

    async function loadHistory() {

      const { data, error } = await supabase
        .from('inventories')
        .select('*')
        .in('status', ['completed', 'cancelled'])
        .order('finished_at', { ascending: false })
        .order('id')
        .range(
          page * pageSize,
          page * pageSize + pageSize
        )

      if (!cancelled) {
        setResult({
          page,
          rows: (data || []).slice(0, pageSize),
          hasNext: (data || []).length > pageSize,
          error: error?.message || ''
        })
      }
    }

    loadHistory()

    return () => {
      cancelled = true
    }
  }, [page])

  // 3. Открываем результаты выбранной проверки

  if (selected) {
    return (
      <InventoryHistoryDetails
        key={selected.id}
        inventory={selected}
        onBack={() => setSelected(null)}
      />
    )
  }

  // 4. Проверяем загрузку и ошибки

  if (!result || result.page !== page) {
    return <p>Загружаем историю...</p>
  }

  if (result.error) {
    return (
      <p className="error-message">
        {result.error}
      </p>
    )
  }

  // 5. Отображаем список инвентаризаций

  return (
    <div className="inventory-history">

      <h3>История инвентаризаций</h3>

      {result.rows.length === 0 && (
        <p>История пока пуста.</p>
      )}

      {result.rows.map(inventory => (
        <article
          key={inventory.id}
          className="inventory-card"
        >

          <h4>
            {formatInventoryDate(inventory.created_at)}
          </h4>

          <p className={
  inventory.status === 'completed'
    ? 'inventory-success'
    : ''
}>
  Статус: {
    inventory.status === 'completed'
      ? 'Завершена'
      : 'Отменена'
  }
</p>

          <p>Начал: {inventory.created_by_name}</p>

          <p>
            {inventory.status === 'completed'
              ? 'Завершил: '
              : 'Отменил: '}
            {inventory.finished_by_name}
          </p>

          <p>
            {formatInventoryDate(inventory.finished_at)}
          </p>

          <button
            onClick={() => setSelected(inventory)}
          >
            Посмотреть результаты
          </button>

        </article>
      ))}

      {/* 6. Переключение страниц истории */}

<div className="inventory-pagination">

  <button
    type="button"
    disabled={page === 0}
    onClick={() => setPage(value => value - 1)}
  >
    Назад
  </button>

  <span>Страница {page + 1}</span>

  <button
    type="button"
    disabled={!result.hasNext}
    onClick={() => setPage(value => value + 1)}
  >
    Далее
  </button>

</div>
    </div>
  )
}

function InventoryHistoryDetails({
  inventory,
  onBack
}) {

  // 1. Состояния

  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [onlyDifferences, setOnlyDifferences] = useState(false)
const [exporting, setExporting] = useState(false)
const [exportError, setExportError] = useState('')

  // 2. Загружаем результаты проверки

  useEffect(() => {
    let cancelled = false

    async function loadItems() {

      try {

        const allItems = []
        const batchSize = 200

        for (let offset = 0; ; offset += batchSize) {

          const { data, error } = await supabase
            .from('inventory_items')
            .select('*')
            .eq('inventory_id', inventory.id)
            .order('product_group')
            .order('product_name')
            .order('brand')
            .order('variant')
            .order('location')
            .order('id')
            .range(offset, offset + batchSize - 1)

          if (cancelled) return
          if (error) throw error

          allItems.push(...data)

          if (data.length < batchSize) break
        }

        if (!cancelled) {
          setItems(allItems)
        }

      } catch (error) {

        if (!cancelled) {
          setError(error.message)
        }

      } finally {

        if (!cancelled) {
          setLoading(false)
        }

      }
    }

    loadItems()

    return () => {
      cancelled = true
    }

  }, [inventory.id])


  // 3. Рассчитываем статистику

  const checkedItems = items.filter(
    item => item.actual_quantity !== null
  )

  const differences = checkedItems.filter(
    item => item.difference !== 0
  )

  const visibleItems = onlyDifferences
    ? differences
    : items

    // Скачивание отчёта Excel

async function handleDownload() {

  if (exporting || loading || error || !items.length) return

  setExporting(true)
  setExportError('')

  try {

    await downloadInventoryReport(inventory, items)

  } catch (error) {

    setExportError(
      error.message || 'Не удалось сформировать отчёт.'
    )

  } finally {

    setExporting(false)

  }
}

  // 4. Отображаем результаты

  return (
    <div className="inventory-history-details">

      <button onClick={onBack}>
        ← Вернуться к истории
      </button>

      <h3>
        Инвентаризация от {
          formatInventoryDate(inventory.created_at)
        }
      </h3>

      <p>
        Статус: {
          inventory.status === 'completed'
            ? 'Завершена'
            : 'Отменена'
        }
      </p>

      <p>Начал: {inventory.created_by_name}</p>

      <p>
        {inventory.status === 'completed'
          ? 'Завершил: '
          : 'Отменил: '}
        {inventory.finished_by_name}
      </p>

      {inventory.status === 'cancelled' && (
        <p>Складские остатки не корректировались.</p>
      )}

      {loading ? (

        <p>Загружаем результаты...</p>

      ) : error ? (

        <p className="error-message">{error}</p>

      ) : (

        <>

          {/* 5. Общая статистика */}

          <p>
            Проверено: {checkedItems.length}
            {' из '}{items.length}
          </p>

          <p>Расхождений: {differences.length}</p>

          <button
          className="app-form-submit"
  type="button"
  disabled={exporting || !items.length}
  onClick={handleDownload}
>
  {exporting
    ? 'Формируем отчёт...'
    : 'Скачать отчёт Excel'}
</button>

{exportError && (
  <p className="error-message" role="alert">
    {exportError}
  </p>
)}

          <label className="app-form-checkbox inventory-history-filter">
            <input
              type="checkbox"
              checked={onlyDifferences}
              onChange={event =>
                setOnlyDifferences(event.target.checked)
              }
            />

            Только расхождения
          </label>


          {/* 6. Таблица результатов */}

          <div className="stock-table-wrapper">

            <table className="stock-table">

              <thead>
                <tr>
                  <th>Товар</th>
                  <th>Зона</th>
                  <th>Ед.</th>
                  <th>По системе</th>
                  <th>По факту</th>
                  <th>Разница</th>
                  <th>Проверил</th>
                </tr>
              </thead>

              <tbody>

                {visibleItems.map(item => (
                  <tr key={item.id}>

                    <td>
                      <strong>{item.product_name}</strong>

                      <small>
                        {[item.brand, item.variant]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    </td>

                    <td>{locationLabels[item.location]}</td>

                    <td>{item.unit}</td>

                    <td>{item.expected_quantity}</td>

                    <td>{item.actual_quantity ?? '—'}</td>

                    <td>
  <strong className={
    item.difference < 0
      ? 'stock-total-danger'
      : item.difference > 0
        ? 'stock-total-positive'
        : ''
  }>
    {item.difference === null
      ? '—'
      : item.difference > 0
        ? `+${item.difference}`
        : item.difference}
  </strong>
</td>

                    <td>{item.counted_by_name || '—'}</td>

                  </tr>
                ))}

              </tbody>

            </table>

            {visibleItems.length === 0 && (
              <p>Нет позиций для отображения.</p>
            )}

          </div>

        </>

      )}

    </div>
  )
}

function Inventory({ profile, onPause }) {

  // 1. Состояния компонента

  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [editor, setEditor] = useState(null)
const [search, setSearch] = useState('')
const [tab, setTab] = useState('current')

  // 2. Загружаем данные при открытии страницы

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const result = await readDraft()

        if (!cancelled) {
          setData(result)
        }

      } catch (error) {
        if (!cancelled) {
          setError(error.message)
        }

      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    load()

    return () => {
      cancelled = true
    }

  }, [])


  // 3. Получаем данные из состояния

  const draft = data?.draft
  const items = data?.items || []

  const checkedCount =
    items.filter(isChecked).length

  const discrepancyCount = items.filter(
    item => isChecked(item) && item.difference !== 0
  ).length

  const progress = items.length
    ? Math.round(checkedCount / items.length * 100)
    : 0


  // 4. Проверяем полномочия на отмену

  const canCancel = draft && (
    draft.created_by === profile.id ||
    ['owner', 'art_director', 'senior_admin']
      .includes(profile.role)
  )


  // 5. Сортируем позиции

  const sortedItems = [...items].sort(
    (a, b) => Number(isChecked(a)) - Number(isChecked(b))
  )

  const filteredItems = sortedItems.filter(
  item => matchesProduct(
    {
      ...item,
      name: item.product_name
    },
    search
  )
)

  // 6. Проверяем введённое количество

  const validQuantity = editor !== null &&
    /^\d+$/.test(editor.quantity) &&
    Number(editor.quantity) <= 2147483647 

      // 1. Общая обработка серверных запросов

  async function runAction(action, successText = '') {
  if (busy) return

  setBusy(true)
  setError('')
  setMessage('')

  try {
    const result = await action()

    setEditor(null)

    setMessage(
      typeof successText === 'function'
        ? successText(result)
        : successText
    )

    // Обновляем данные после успешной операции
    try {
      const refreshedData = await readDraft()
      setData(refreshedData)
    } catch (refreshError) {
        setData(null)
      setError(
        `Операция выполнена, но данные не удалось обновить: ${refreshError.message}`
      )
    }

  } catch (error) {
    setEditor(null)
setData(null)
    setError(error.message || 'Не удалось выполнить операцию')

  } finally {
    setBusy(false)
  }
}
  // 2. Начинаем инвентаризацию

  function startInventory() {
    return runAction(async () => {
      const { error } = await supabase.rpc(
        'start_inventory'
      )

      if (error) throw error

    }, 'Инвентаризация открыта.')
  }


  // 3. Открываем редактор товарной позиции

 function openEditor(item) {
  setError('')
  setMessage('')

  setEditor({
    item,
    quantity: isChecked(item)
      ? String(item.actual_quantity)
      : ''
  })
}

  // 4. Сохраняем результат пересчёта

 function saveItem(item, quantity) {

  // Проверяем количество

  if (
    busy ||
    !item ||
    !/^\d+$/.test(String(quantity)) ||
    Number(quantity) > 2147483647
  ) return

  // Сохраняем результат в Supabase

  return runAction(async () => {
    const { error } = await supabase.rpc(
      'save_inventory_item',
      {
        p_item_id: item.id,
        p_actual_quantity: Number(quantity),
        p_seen_quantity: item.current_quantity,
        p_seen_revision: item.current_revision,
        p_seen_counted_at: item.counted_at
      }
    )

    if (error) throw error

  }, 'Результат проверки сохранён.')
}


  // 5. Завершаем инвентаризацию

  function finishInventory() {
    if (!draft || !items.length ||
        checkedCount !== items.length) return

    if (!window.confirm(
      'Завершить инвентаризацию и скорректировать остатки?'
    )) return

    return runAction(async () => {
      const { data, error } = await supabase.rpc(
        'finish_inventory',
        { p_inventory_id: draft.id }
      )

      if (error) throw error

      return data

    }, count =>
      `Инвентаризация завершена. Корректировок: ${count}.`
    )
  }


  // 6. Отменяем инвентаризацию

  function cancelInventory() {
    if (!draft || !canCancel) return

    if (!window.confirm(
      'Отменить инвентаризацию? Продолжить её будет невозможно.'
    )) return

    return runAction(async () => {
      const { error } = await supabase.rpc(
        'cancel_inventory',
        { p_inventory_id: draft.id }
      )

      if (error) throw error

    }, 'Инвентаризация отменена.')
  }


  // 7. Приостанавливаем инвентаризацию

  function pauseInventory() {
    if (busy) return

    if (editor && !window.confirm(
      'Несохранённые данные карточки будут потеряны. Продолжить?'
    )) return

    onPause()
  }

    // 1. Состояние первоначальной загрузки

  if (loading) {
    return <p>Загружаем инвентаризацию...</p>
  }

// Навигация внутри раздела

const tabs = (
  <div className="operation-tabs">

    <button
      type="button"
      className={`operation-tab ${tab === 'current' ? 'active' : ''}`}
      disabled={busy || tab === 'current'}
      onClick={() => {
        setTab('current')
        runAction(async () => {})
      }}
    >
      Текущая инвентаризация
    </button>

    <button
      type="button"
      className={`operation-tab ${tab === 'history' ? 'active' : ''}`}
      disabled={busy || !!editor || tab === 'history'}
      onClick={() => setTab('history')}
    >
      История
    </button>

  </div>
)


// Отображаем историю инвентаризаций

if (tab === 'history') {
  return (
    <section className="stock-section inventory-section">
      {tabs}
      <InventoryHistory />
    </section>
  )
}
  
  // 2. Основной интерфейс

  return (
    <section className="stock-section inventory-section">
    
    {tabs}

      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}

      {message && (
        <p className="success-message" role="status">
          {message}
        </p>
      )}

      {!data ? (

        <button
          disabled={busy}
          onClick={() => runAction(async () => {})}
        >
          Повторить загрузку
        </button>

      ) : !draft ? (

        <div>
          <h3>Нет открытой инвентаризации</h3>

          <p>
            Начните проверку фактических остатков.
          </p>

          <button
          className="app-form-submit"
            disabled={busy}
            onClick={startInventory}
          >
            {busy
              ? 'Загрузка...'
              : 'Начать инвентаризацию'}
          </button>
        </div>

      ) : (

        <>

          {/* 3. Информация об инвентаризации */}
{/* 3. Информация об инвентаризации */}

<div className="inventory-header">

  <div className="inventory-heading">
    <div>
      <span className="inventory-eyebrow">
        АКТИВНАЯ ПРОВЕРКА
      </span>

      <h3>Текущая инвентаризация</h3>

      <p className="inventory-meta">
        Начал: {draft.created_by_name}
      </p>
    </div>

    <div className="inventory-progress-summary">
      <strong>{progress}%</strong>
      <span>выполнено</span>
    </div>
  </div>

  <div className="inventory-progress-track">
    <progress value={progress} max={100} />
  </div>

  <div className="inventory-stats">

    <div className="inventory-stat">
      <span>Проверено</span>
      <strong>{checkedCount} / {items.length}</strong>
    </div>

    <div className={`inventory-stat ${discrepancyCount > 0 ? 'is-warning' : ''}`}>
      <span>Расхождений</span>
      <strong>{discrepancyCount}</strong>
    </div>

    <div className="inventory-stat">
      <span>Всего позиций</span>
      <strong>{items.length}</strong>
    </div>

  </div>

  <div className="inventory-toolbar">

    <button
      type="button"
      disabled={busy || !!editor}
      onClick={() => runAction(async () => {})}
    >
      Обновить данные
    </button>

    <button
      type="button"
      disabled={busy}
      onClick={pauseInventory}
    >
      Приостановить
    </button>

  </div>

</div>


{/* 4. Поиск товаров */}

<label htmlFor="inventory-search">
  Поиск товара
</label>

<input
  id="inventory-search"
  type="search"
  placeholder="Название, бренд, разновидность"
  value={search}
  disabled={!!editor || busy}
  onChange={event => setSearch(event.target.value)}
/>

{search.trim() && (
  <p>Найдено позиций: {filteredItems.length}</p>
)}


{/* 5. Карточки товаров */}

<div className="inventory-list">

  {filteredItems.length === 0 && (
    <p>Товары не найдены.</p>
  )}

  {filteredItems.map(item => {

    const checked = isChecked(item)

    const editing =
      editor?.item.id === item.id

    return (

      <article
        key={item.id}
         className={`inventory-card ${
    checked && !editing ? 'checked' : ''
  } ${editing ? 'editing' : ''}`}
      >

        {/* Информация о товаре */}

        <h4>{item.product_name}</h4>

        <p>
          {[item.brand, item.variant]
            .filter(Boolean)
            .join(' · ')}
        </p>

        <small>
          {groupLabels[item.product_group]}
          {' · '}
          {locationLabels[item.location]}
        </small>


        {/* Проверка актуальности товара */}

        {item.product_changed ? (

          <p className="error-message">
            Товар изменился. Необходимо начать
            инвентаризацию заново.
          </p>

        ) : checked && !editing ? (

          /* Проверенная позиция */

          <div>

            <p className="inventory-success">
              ✓ Проверено:
              {' '}{item.actual_quantity}
              {' '}{item.unit}
            </p>

            <p className={
  item.difference !== 0
    ? 'inventory-warning'
    : 'inventory-success'
}>
  Расхождение: {item.difference}
</p>

            <small>
              Проверил: {item.counted_by_name}
            </small>

            <button
              disabled={busy || !!editor}
              onClick={() => openEditor(item)}
            >
              Редактировать
            </button>

          </div>

        ) : (

          <>

            {item.needs_recount && (
              <p className="error-message">
                Остаток изменился.
                Требуется повторный пересчёт.
              </p>
            )}

            <p>
              По системе:
              {' '}{item.current_quantity}
              {' '}{item.unit}
            </p>


            {/* Действия с непроверенной позицией */}

            {!editing ? (

              <>

                <button
                className="app-form-submit"
                  disabled={busy || !!editor}
                  onClick={() =>
                    saveItem(
                      item,
                      item.current_quantity
                    )
                  }
                >
                  Остаток совпадает
                </button>

                <button
                  disabled={busy || !!editor}
                  onClick={() => openEditor(item)}
                >
                  Ввести фактический остаток
                </button>

              </>

            ) : (

              <>

                {/* Ручной ввод количества */}

                <label>
                  Фактический остаток

                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={editor.quantity}
                    disabled={busy}
                    onChange={event =>
                      setEditor(previous => ({
                        ...previous,
                        quantity: event.target.value
                      }))
                    }
                  />
                </label>

                <button
                className="app-form-submit"
                  disabled={busy || !validQuantity}
                  onClick={() =>
                    saveItem(item, editor.quantity)
                  }
                >
                  {busy
                    ? 'Сохраняем...'
                    : 'Сохранить изменения'}
                </button>

                <button
                  disabled={busy}
                  onClick={() => setEditor(null)}
                >
                  Отмена
                </button>

              </>

            )}

          </>

        )}

      </article>
    )
  })}

</div>

          {/* 7. Завершение инвентаризации */}

          <button
          className="app-form-submit"
            disabled={
              busy ||
              !!editor ||
              !items.length ||
              checkedCount !== items.length
            }
            onClick={finishInventory}
          >
            Завершить инвентаризацию
          </button>

          {canCancel && (
  <button
    type="button"
    className="inventory-cancel"
    disabled={busy || !!editor}
    onClick={cancelInventory}
  >
    Отменить инвентаризацию
  </button>
)}

        </>
      )}

    </section>
  )
}

export default Inventory