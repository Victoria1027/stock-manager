import { useEffect, useState } from 'react'
import { buildPurchaseItems, defaultPeriod, purchaseGroups, requestForecast, requestRestock } from './purchaseData'

const LIMIT = 5

function Overview({ stockItems, stockLoading, stockError, onOpenPurchases, onOpenStock }) {
  const [purchases, setPurchases] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const { from, to } = defaultPeriod()
        const [forecast, restock] = await Promise.all([
          requestForecast(from, to), requestRestock()
        ])
        if (forecast.error) throw forecast.error
        if (restock.error) throw restock.error
        if (!cancelled) {
          setPurchases(buildPurchaseItems(forecast.data || [], restock.data || []))
          setError('')
        }
      } catch (err) {
        if (!cancelled) setError(err.message || 'Не удалось загрузить рекомендации')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [revision])

  const lowStock = stockItems.filter(item => item.total <= Number(item.min_stock))
    .sort((a, b) => Number(b.total === 0) - Number(a.total === 0) || a.total / Math.max(1, Number(a.min_stock)) - b.total / Math.max(1, Number(b.min_stock)))

  return (
    <div>
      <div className="stats">
        <div className="stat-card">
          <h3>Всего позиций</h3>
          <p>{stockLoading || stockError ? '—' : stockItems.length}</p>
        </div>
        <div className="stat-card">
          <h3>Низкий остаток</h3>
          <p>{stockLoading || stockError ? '—' : lowStock.length}</p>
        </div>
      </div>

      <section className="purchase-panel">
        <h3>Товары с низким остатком</h3>
        {stockLoading ? <p>Загружаем остатки...</p> : stockError ? (
          <p className="stock-error">{stockError}</p>
        ) : lowStock.length === 0 ? <p>Нет товаров с низким остатком.</p> : (
          <>
            {lowStock.slice(0, LIMIT).map(item => (
              <div className="purchase-row" key={item.id}>
                <div>
                  <strong>{[item.brand, item.name, item.variant].filter(Boolean).join(' ')}</strong>
                  <p>{item.total === 0 ? 'Закончился' : 'Низкий остаток'} · Минимум: {item.min_stock} {item.unit}</p>
                </div>
                <strong>{item.total} {item.unit}</strong>
              </div>
            ))}
            {lowStock.length > LIMIT && <p>Показано {LIMIT} из {lowStock.length}</p>}
          </>
        )}
        <button type="button" onClick={onOpenStock}>Склад и остатки</button>
      </section>

      <section className="analytics-section">
        <h3>Рекомендации к закупкам</h3>
        <p>Прогноз по последним 30 дням и плановым срокам закупок.</p>
        <button type="button" onClick={() => {
          setLoading(true)
          setRevision(value => value + 1)
        }} disabled={loading}>Обновить рекомендации</button>
        {loading ? <p>Загружаем рекомендации...</p> : error ? (
          <p className="stock-error">{error}</p>
        ) : purchaseGroups(purchases).map(group => (
          <section className="purchase-panel" key={group.id}>
            <h4>{group.title} ({group.items.length})</h4>
            {group.items.length === 0 && <p>Таких товаров пока нет.</p>}
            {group.items.slice().sort((a, b) => (a.nextDate || '9999').localeCompare(b.nextDate || '9999')).slice(0, LIMIT).map(item => (
              <div className="purchase-row" key={item.id}>
                <div>
                  <strong>{[item.brand, item.name, item.variant].filter(Boolean).join(' ')}</strong>
                  <p>Остаток: {item.stock} {item.unit}</p>
                  {item.nextDate && <p>Ориентир закупки: {item.nextDate}</p>}
                </div>
                <div className="purchase-quantity">
                  {Number(item.quantity) > 0 ? `Заказать: ${item.quantity} ${item.unit}` : 'Количество уточняется'}
                </div>
              </div>
            ))}
            {group.items.length > LIMIT && <p>Показано {LIMIT} из {group.items.length}</p>}
          </section>
        ))}
        <button type="button" onClick={onOpenPurchases}>Все рекомендации</button>
      </section>
    </div>
  )
}

export default Overview
