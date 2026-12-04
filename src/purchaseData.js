import { supabase } from './supabase'

// The database and movement history use Moscow calendar dates.
export function moscowToday() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date())
}

export function defaultPeriod() {
  const to = moscowToday()
  const from = new Date(`${to}T00:00:00Z`)
  from.setUTCDate(from.getUTCDate() - 30)
  return { from: from.toISOString().slice(0, 10), to }
}

export function requestForecast(from, to) {
  return supabase.rpc('get_stock_purchase_forecast', {
    p_date_from: from, p_date_to: to
  })
}

export function requestRestock() {
  return supabase.rpc('get_restock_recommendations')
}

// One mapping for the dashboard and the full analytics page.
// Time-based recommendations take precedence over a duplicate forecast.
export function buildPurchaseItems(forecast, restock) {
  const items = new Map(forecast.map(item => [item.product_id, {
    id: item.product_id,
    name: item.product_name,
    brand: item.brand,
    variant: item.variant,
    unit: item.unit,
    stock: item.available_stock,
    quantity: item.recommended_quantity,
    status: item.forecast_status,
    nextDate: item.next_restock_date
  }]))

  for (const item of restock) {
    if (item.restock_method !== 'time') continue
    const previous = items.get(item.product_id)
    items.set(item.product_id, {
      id: item.product_id,
      name: item.product_name,
      brand: previous?.brand ?? null,
      variant: previous?.variant ?? null,
      unit: item.unit,
      stock: item.current_stock,
      quantity: ['required', 'soon'].includes(item.restock_status)
        ? item.recommended_order_qty
        : item.restock_status === 'normal' ? 0 : null,
      status: item.restock_status,
      nextDate: item.next_restock_date
    })
  }
  return [...items.values()]
}

export function purchaseGroups(items) {
  return [
    { id: 'urgent', title: 'Необходимо заказать', items: items.filter(item => item.status === 'required') },
    { id: 'upcoming', title: 'Скоро понадобится', items: items.filter(item => item.status === 'soon') }
  ]
}
