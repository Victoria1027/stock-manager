import { useEffect, useState } from 'react'
import { buildPurchaseItems, defaultPeriod, purchaseGroups, requestForecast, requestRestock } from './purchaseData'
import NavIcon from './NavIcon'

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

// Количество товаров, которых нет в наличии

const outOfStock = stockItems.filter(
  item => item.total === 0
).length

const stockUnavailable = stockLoading || stockError

 return (
  <div className="overview">

    <p className="overview-description">
      Текущее состояние складских запасов
    </p>


    {/* 1. Основные показатели */}

    <div className="overview-stats">

      <div className="overview-stat">
        <div className="overview-stat-heading">
          <h3>Всего позиций</h3>
          <NavIcon name="Склад и остатки" />
        </div>

        <strong className="overview-stat-value">
          {stockUnavailable ? '—' : stockItems.length}
        </strong>

        <span>Активные товары</span>
      </div>


      <div className="overview-stat">
        <div className="overview-stat-heading">
          <h3>Низкий остаток</h3>
          <NavIcon name="Аналитика" />
        </div>

        <strong className="overview-stat-value">
          {stockUnavailable ? '—' : lowStock.length}
        </strong>

        <span>Включая нулевые остатки</span>
      </div>


      <div className="overview-stat overview-stat-urgent">
        <div className="overview-stat-heading">
          <h3>Нет в наличии</h3>
          <NavIcon name="Нет в наличии" />
        </div>

        <strong className="overview-stat-value">
          {stockUnavailable ? '—' : outOfStock}
        </strong>

        <span>Товары закончились</span>
      </div>

    </div>


    {/* 2. Основные панели обзора */}

    <div className="overview-panels">


      {/* 3. Товары с низким остатком */}

      <section className="overview-panel">

        <div className="overview-panel-heading">
          <NavIcon name="Склад и остатки" />

          <div>
            <h3>Низкие остатки</h3>
            <p>Товары, требующие внимания</p>
          </div>
        </div>

        {stockLoading ? (
          <p>Загружаем остатки...</p>
        ) : stockError ? (
          <p className="overview-error">{stockError}</p>
        ) : lowStock.length === 0 ? (
          <p className="overview-empty">
            Нет товаров с низким остатком.
          </p>
        ) : (
          <>
            {lowStock.slice(0, LIMIT).map(item => (

              <div className="overview-row" key={item.id}>

                <div className="overview-product">

                  <strong>
                    {[item.brand, item.name, item.variant]
                      .filter(Boolean).join(' ')}
                  </strong>

                  <p>
                    {item.total === 0
                      ? 'Закончился'
                      : 'Низкий остаток'}

                    {' · Минимум: '}

                    {item.min_stock} {item.unit}
                  </p>

                </div>

                <span className={`overview-quantity ${
                  item.total === 0
                    ? 'overview-quantity-danger'
                    : 'overview-quantity-warning'
                }`}>
                  {item.total} {item.unit}
                </span>

              </div>

            ))}

            {lowStock.length > LIMIT && (
              <p className="overview-count">
                Показано {LIMIT} из {lowStock.length}
              </p>
            )}
          </>
        )}

        <button
          type="button"
          className="overview-button"
          onClick={onOpenStock}
        >
          Перейти на склад
        </button>

      </section>


      {/* 4. Рекомендации к закупкам */}

      <section className="overview-panel">

        <div className="overview-panel-heading">
          <NavIcon name="Поступления" />

          <div>
            <h3>Рекомендации к закупкам</h3>
            <p>Прогноз и плановые сроки</p>
          </div>
        </div>

        <p className="overview-panel-description">
          Прогноз по последним 30 дням и плановым срокам закупок.
        </p>

        <button
          type="button"
          className="overview-refresh"
          onClick={() => {
            setLoading(true)
            setRevision(value => value + 1)
          }}
          disabled={loading}
        >
          <NavIcon name="Обновить" />

          {loading
            ? 'Обновляем...'
            : 'Обновить рекомендации'}
        </button>


        {/* 5. Группы рекомендаций */}

        {loading ? (
          <p>Загружаем рекомендации...</p>
        ) : error ? (
          <p className="overview-error">{error}</p>
        ) : purchaseGroups(purchases).map(group => (

          <section
            className="overview-purchase-group"
            key={group.id}
          >

            <div className="overview-group-heading">
              <h4>{group.title}</h4>
              <span>{group.items.length}</span>
            </div>

            {group.items.length === 0 && (
              <p className="overview-empty">
                Таких товаров пока нет.
              </p>
            )}

            {group.items.slice()
              .sort((a, b) =>
                (a.nextDate || '9999')
                  .localeCompare(b.nextDate || '9999')
              )
              .slice(0, LIMIT)
              .map(item => (

                <div className="overview-row" key={item.id}>

                  <div className="overview-product">

                    <strong>
                      {[item.brand, item.name, item.variant]
                        .filter(Boolean).join(' ')}
                    </strong>

                    <p>
                      Остаток: {item.stock} {item.unit}
                    </p>

                    {item.nextDate && (
                      <p>
                        Ориентир закупки: {item.nextDate}
                      </p>
                    )}

                  </div>

                  <span className="overview-quantity">
                    {Number(item.quantity) > 0
                      ? `Заказать: ${item.quantity} ${item.unit}`
                      : 'Количество уточняется'}
                  </span>

                </div>

              ))}

            {group.items.length > LIMIT && (
              <p className="overview-count">
                Показано {LIMIT} из {group.items.length}
              </p>
            )}

          </section>

        ))}

        <button
          type="button"
          className="overview-button"
          onClick={onOpenPurchases}
        >
          Все рекомендации
        </button>

      </section>

    </div>

  </div>
)
}

export default Overview
