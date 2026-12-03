import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import ProductAutocomplete from './ProductAutocomplete'
import { matchesProduct } from './productSearch'

// Храним выполненные и выполняющиеся запросы в кэше.
function cachedRequest(cache, key, request) {
  if (!cache.has(key)) {
    const pending = Promise.resolve()
      .then(request)
      .then(result => {
        if (result.error) throw result.error
        return result
      })
      .catch(error => {
        cache.delete(key)
        throw error
      })

    cache.set(key, pending)
  }

  return cache.get(key)
}

function Analytics() {
  const [activeTab, setActiveTab] = useState('overview')
  const [analyticsSearch, setAnalyticsSearch] = useState('')
  const [refreshRevision, setRefreshRevision] = useState(0)
  const cacheRef = useRef(null)

const [forecast, setForecast] = useState([])
const [restock, setRestock] = useState([])
const [movements, setMovements] = useState([])
const [movementCount, setMovementCount] = useState(0)
const [periodStats, setPeriodStats] = useState([])
const [dateFrom, setDateFrom] = useState(() => {
  const date = new Date()
  date.setDate(date.getDate() - 30)
  return date.toLocaleDateString('sv-SE')
})

const [dateTo, setDateTo] = useState(() =>
  new Date().toLocaleDateString('sv-SE')
)

const [loading, setLoading] = useState(true)
const [error, setError] = useState('')
const tabs = [
  { id: 'overview', label: 'Обзор' },
  { id: 'purchases', label: 'Закупки' },
  { id: 'consumption', label: 'Расход товаров' },
  { id: 'history', label: 'История операций' }
]
// При ручном обновлении сбрасываем кэш и перечитываем данные.
function refreshAnalytics() {
  cacheRef.current = null
  setLoading(true)
  setRefreshRevision(value => value + 1)
}

useEffect(() => {
  let cancelled = false
  const periodKey = `${dateFrom}:${dateTo}`
  const previous = cacheRef.current

  // При смене периода сохраняем только независимые от дат данные.
  const cache = previous?.periodKey === periodKey
    ? previous
    : {
        periodKey,
        period: new Map(),
        restock: previous?.restock || new Map()
      }

  cacheRef.current = cache

  const needsPurchases =
    activeTab === 'overview' || activeTab === 'purchases'

  const needsPeriodSummary =
    activeTab === 'overview' ||
    activeTab === 'consumption' ||
    activeTab === 'history'

  const needsHistory = activeTab === 'history'

  async function loadAnalytics() {
    try {
      const [forecastResult, restockResult, movementsResult, periodResult] =
        await Promise.all([
          needsPurchases
            ? cachedRequest(cache.period, 'forecast', () =>
                supabase.rpc('get_stock_purchase_forecast', {
                  p_date_from: dateFrom,
                  p_date_to: dateTo
                })
              )
            : null,

          needsPurchases
            ? cachedRequest(cache.restock, 'restock', () =>
                supabase.rpc('get_restock_recommendations')
              )
            : null,

          needsHistory
            ? cachedRequest(cache.period, 'history', () =>
                supabase
                  .from('stock_movements')
                  .select(
                    'id, product_id, created_at, movement_type, quantity, from_location, to_location, performed_by_name, performed_by_email, comment, warehouse_quantity_after, sale_quantity_after',
                    { count: 'exact' }
                  )
                  .eq('is_test', false)
                  .gte('created_at', `${dateFrom}T00:00:00+03:00`)
                  .lte('created_at', `${dateTo}T23:59:59.999999+03:00`)
                  .order('created_at', { ascending: false })
                  .limit(100)
              )
            : null,

          needsPeriodSummary
            ? cachedRequest(cache.period, 'summary', () =>
                supabase.rpc('get_stock_period_summary', {
                  p_date_from: dateFrom,
                  p_date_to: dateTo
                })
              )
            : null
        ])

      if (cancelled) return

      if (forecastResult) setForecast(forecastResult.data || [])

      if (restockResult) {
        setRestock(
          (restockResult.data || []).filter(
            item => item.restock_method === 'time'
          )
        )
      }

      if (movementsResult) {
        setMovements(movementsResult.data || [])
        setMovementCount(movementsResult.count ?? 0)
      }

      if (periodResult) setPeriodStats(periodResult.data || [])

      setError('')
    } catch (err) {
      if (!cancelled) {
        setError(err.message || 'Не удалось загрузить аналитику')
      }
    } finally {
      if (!cancelled) setLoading(false)
    }
  }

  loadAnalytics()

  return () => {
    cancelled = true
  }
}, [activeTab, dateFrom, dateTo, refreshRevision])

const purchaseItems = [
  ...forecast.map(item => ({
    id: item.product_id,
    name: item.product_name,
    brand: item.brand,
    variant: item.variant,
    unit: item.unit,
    stock: item.available_stock,
    quantity: item.recommended_quantity,
    status: item.forecast_status,
    nextDate: item.next_restock_date
  })),

  ...restock.map(item => ({
    id: item.product_id,
    name: item.product_name,
    brand: null,
    variant: null,
    unit: item.unit,
    stock: item.current_stock,
    quantity:
      ['required', 'soon'].includes(item.restock_status)
        ? item.recommended_order_qty
        : item.restock_status === 'normal'
          ? 0
          : null,
    status: item.restock_status,
    nextDate: item.next_restock_date
  }))
]

const urgentPurchases = purchaseItems.filter(
  item => item.status === 'required'
)

const upcomingPurchases = purchaseItems.filter(
  item => item.status === 'soon'
)

const purchaseGroups = [
  {
    id: 'urgent',
    title: 'Необходимо заказать',
    items: urgentPurchases
  },
  {
    id: 'upcoming',
    title: 'Скоро понадобится',
    items: upcomingPurchases
  }
]

const statusLabels = {
  insufficient_data: 'Накапливаем статистику',
 no_consumption: 'Расход не зафиксирован',
  calculated: 'Прогноз рассчитан',
  required: 'Пора заказать',
  soon: 'Скоро понадобится',
  normal: 'Достаточно',
  setup_required: 'Не указана дата закупки'
}

const totals = periodStats.reduce(
  (result, item) => ({
    receipts: result.receipts + Number(item.receipt_count),
    transfers: result.transfers + Number(item.transfer_count),
    sales: result.sales + Number(item.sale_count),
    writeoffs: result.writeoffs + Number(item.writeoff_count)
  }),
  {
    receipts: 0,
    transfers: 0,
    sales: 0,
    writeoffs: 0
  }
)

const consumptionRows = periodStats
  .map(item => ({
    ...item,
    total:
      Number(item.used_quantity) +
      Number(item.sold_quantity) +
      Number(item.written_off_quantity)
  }))
  .filter(item => item.total > 0)

const productNames = new Map(
  periodStats.map(item => [
    item.product_id,
    [
      item.brand,
      item.product_name,
      item.variant
    ].filter(Boolean).join(' ')
  ])
)

const periodProducts = periodStats.map(item => ({
  id: item.product_id,
  name: item.product_name,
  brand: item.brand,
  variant: item.variant
}))

const periodProductMap = new Map(
  periodProducts.map(product => [
    product.id,
    product
  ])
)

const consumptionProducts = consumptionRows.map(item => ({
  id: item.product_id,
  name: item.product_name,
  brand: item.brand,
  variant: item.variant
}))

const historyProducts = [
  ...new Set(movements.map(item => item.product_id))
]
  .map(id => periodProductMap.get(id))
  .filter(Boolean)

const searchProducts =
  activeTab === 'purchases'
    ? purchaseItems
    : activeTab === 'consumption'
      ? consumptionProducts
      : historyProducts

const filteredPurchaseItems = purchaseItems.filter(
  item => matchesProduct(item, analyticsSearch)
)

const filteredConsumptionRows = consumptionRows.filter(
  item => matchesProduct({
    name: item.product_name,
    brand: item.brand,
    variant: item.variant
  }, analyticsSearch)
)

const filteredMovements = movements.filter(item => {
  if (!analyticsSearch.trim()) return true

  const product = periodProductMap.get(item.product_id)

  return product
    ? matchesProduct(product, analyticsSearch)
    : false
})

const movementLabels = {
  receipt: 'Поступление',
  transfer: 'Перемещение',
  sale: 'Продажа',
  writeoff: 'Списание'
}

const locationLabels = {
  warehouse: 'Склад',
  sale: 'На продажу',
  in_use: 'В работе'
}

return (
  <div className="analytics-section">
    <h3>Аналитика складских операций</h3>

    <div className="analytics-tabs">
      {tabs.map(tab => (
        <button
          key={tab.id}
          className={
            activeTab === tab.id
              ? 'analytics-tab active'
              : 'analytics-tab'
          }
          onClick={() => {
            if (activeTab === tab.id) return
            setLoading(true)
            setActiveTab(tab.id)
            setAnalyticsSearch('')
          }}
        >
          {tab.label}
        </button>
      ))}
    </div>

    <div className="analytics-filters">
      <label>
        Дата начала
        <input
          type="date"
          value={dateFrom}
          max={dateTo}
          onChange={e => {
            if (e.target.value &&
                e.target.value <= dateTo &&
                e.target.value !== dateFrom) {
              setLoading(true)
              setDateFrom(e.target.value)
            }
          }}
        />
      </label>

      <label>
        Дата окончания
        <input
          type="date"
          value={dateTo}
          min={dateFrom}
          max={new Date().toLocaleDateString('sv-SE')}
          onChange={e => {
            if (e.target.value &&
                e.target.value >= dateFrom &&
                e.target.value <= new Date().toLocaleDateString('sv-SE') &&
                e.target.value !== dateTo) {
              setLoading(true)
              setDateTo(e.target.value)
            }
          }}
        />
      </label>

      <button
        type="button"
        className="analytics-tab"
        onClick={refreshAnalytics}
        disabled={loading}
      >
        Обновить данные
      </button>
    </div>

    {loading ? (
      <p>Загружаем аналитику...</p>
    ) : error ? (
      <p>{error}</p>
    ) : (
      <>
      {activeTab !== 'overview' && (
  <div style={{ maxWidth: 420, marginBottom: 16 }}>
    <ProductAutocomplete
      key={activeTab}
      id={`analytics-${activeTab}-search`}
      mode="filter"
      products={searchProducts}
      filterText={analyticsSearch}
      onFilterChange={setAnalyticsSearch}
    />
  </div>
)}
        {activeTab === 'overview' && (
  <div>
    <h3>Общая статистика</h3>

    <p>Товаров для анализа закупок: {purchaseItems.length}</p>

    <p>
      Складские операции: {
        totals.receipts + totals.transfers + totals.sales + totals.writeoffs
      }
    </p>

    <p>Поступления: {totals.receipts}</p>

    <p>Перемещения: {totals.transfers}</p>

    <p>Продажи: {totals.sales}</p>

    <p>Списания: {totals.writeoffs}</p>
  </div>
)}

        {activeTab === 'purchases' && (
          <div>
            <h3>Рекомендации по закупкам</h3>
            <div className="purchase-summary">
  {purchaseGroups.map(group => (
    <div
      key={group.id}
      className={`purchase-counter ${group.id}`}
    >
      <h4>{group.title}</h4>
      <strong>{group.items.length}</strong>
      <p>Наименований</p>
    </div>
  ))}
</div>

{purchaseGroups.map(group => (
  <section
    key={group.id}
    className="purchase-panel"
  >
    <h3>{group.title}</h3>

    {group.items.length === 0 ? (
      <p>Таких товаров пока нет</p>
    ) : (
      group.items.map(item => (
        <div
          className="purchase-row"
          key={item.id}
        >
          <div>
            <strong>
              {[
                item.brand,
                item.name,
                item.variant
              ].filter(Boolean).join(' ')}
            </strong>

            <p>
              Остаток: {item.stock} {item.unit}
            </p>

            {item.nextDate && (
              <p>Ориентир закупки: {item.nextDate}</p>
            )}
          </div>

          <div className="purchase-quantity">
            {item.quantity != null &&
             Number(item.quantity) > 0 ? (
              <>
                <small>Заказать</small>
                <strong>
                  {item.quantity} {item.unit}
                </strong>
              </>
            ) : (
              <small>
                Количество уточняется
              </small>
            )}
          </div>
        </div>
      ))
    )}
  </section>
))}

            <p>
              Рекомендации учитывают текущие остатки
              и историю расхода товаров.
              Количество к заказу рассчитывается
              при наличии достаточной статистики.
            </p>

            <div style={{ overflowX: 'auto' }}>
              <table>
                <thead>
                  <tr>
                    <th>Товар</th>
                    <th>Остаток</th>
                    <th>Заказать</th>
                    <th>Ориентир закупки</th>
                    <th>Статус</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredPurchaseItems.map(item => (
                    <tr key={item.id}>
                      <td>
                        {[
                          item.brand,
                          item.name,
                          item.variant
                        ].filter(Boolean).join(' ')}
                      </td>

                      <td>
                        {item.stock} {item.unit}
                      </td>

                      <td>
                        {item.quantity == null
                          ? '—'
                          : `${item.quantity} ${item.unit}`}
                      </td>

                      <td>
                        {item.nextDate || '—'}
                      </td>

                      <td>
                        {statusLabels[item.status]
                          || item.status}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'consumption' && (
  <div>
    <h3>Расход товаров за период</h3>

    {filteredConsumptionRows.length === 0 ? (
      <p>
  {analyticsSearch.trim()
    ? 'Товары не найдены'
    : 'За выбранный период расхода не зафиксировано.'}
</p>
    ) : (
      <div style={{ overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Товар</th>
              <th>Передано в работу</th>
              <th>Продано</th>
              <th>Списано из запаса</th>
              <th>Общий расход запаса</th>
            </tr>
          </thead>

          <tbody>
            {filteredConsumptionRows.map(item => (
              <tr key={item.product_id}>
                <td>
                  {productNames.get(item.product_id) || 'Товар не найден'}
                </td>

                <td>{item.used_quantity} {item.unit}</td>

                <td>{item.sold_quantity} {item.unit}</td>

                <td>{item.written_off_quantity} {item.unit}</td>

                <td>{item.total} {item.unit}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </div>
)}

        {activeTab === 'history' && (
  <div>
    <h3>История операций</h3>

    <p>Всего операций: {movementCount}</p>

    {filteredMovements.length === 0 ? (
      <p>
        {analyticsSearch.trim()
          ? 'Подходящие операции среди загруженных не найдены.'
          : 'За выбранный период операций нет.'}
      </p>
    ) : (
      <div style={{ overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Дата и время</th>
              <th>Товар</th>
              <th>Операция</th>
              <th>Количество</th>
              <th>Остаток склада после операции</th>
              <th>Остаток на продаже после операции</th>
              <th>Откуда</th>
              <th>Куда</th>
              <th>Сотрудник</th>
              <th>Комментарий</th>
            </tr>
          </thead>

          <tbody>
            {filteredMovements.map(item => (
              <tr key={item.id}>
                <td>
                  {new Date(item.created_at).toLocaleString(
                    'ru-RU',
                    { timeZone: 'Europe/Moscow' }
                  )}
                </td>

                <td>
                  {productNames.get(item.product_id) || 'Товар не найден'}
                </td>

                <td>
                  {item.movement_type === 'transfer' &&
                    item.to_location === 'in_use'
                      ? 'Выдача в работу'
                      : movementLabels[item.movement_type] ||
                        item.movement_type}
                </td>

                <td>{item.quantity}</td>
                <td>{item.warehouse_quantity_after ?? '—'}</td>
                <td>{item.sale_quantity_after ?? '—'}</td>

                <td>
                  {locationLabels[item.from_location] || '—'}
                </td>

                <td>
                  {locationLabels[item.to_location] || '—'}
                </td>

                <td>
                  {item.performed_by_name ||
                    item.performed_by_email ||
                    'Не указан'}
                </td>

                <td>{item.comment || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}

    {movementCount > movements.length && (
      <p>
        Показаны последние {movements.length} операций
        из {movementCount}.
      </p>
    )}
  </div>
)}
      </>
    )}
  </div>
)
}

export default Analytics
