
import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import ProductAutocomplete from './ProductAutocomplete'

function Transfers() {
  const [products, setProducts] = useState([])
  const [balances, setBalances] = useState([])

  const [selectedProduct, setSelectedProduct] = useState('')
  const [fromLocation, setFromLocation] = useState('warehouse')
  const [toLocation, setToLocation] = useState('in_use')
  const [quantity, setQuantity] = useState('')
  const [comment, setComment] = useState('')

  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const locations = [
    { value: 'warehouse', label: 'На складе' },
    { value: 'sale', label: 'На продаже' },
    { value: 'in_use', label: 'В работу' }
  ]

  // Загружаем товары и остатки
  async function loadData() {
  try {
    const [productsResult, balancesResult] =
      await Promise.all([
        supabase
          .from('products')
          .select(`
            id,
            name,
            brand,
            variant,
            unit,
            product_group,
            allows_sale
          `)
          .eq('is_active', true)
          .order('name'),

        supabase
          .from('stock_balances')
          .select('product_id, location, quantity')
      ])

    if (productsResult.error) {
      throw productsResult.error
    }

    if (balancesResult.error) {
      throw balancesResult.error
    }

    setProducts(
      (productsResult.data || []).filter(
        product => product.product_group !== 'admins'
      )
    )

    setBalances(balancesResult.data || [])

  } catch (error) {
    setError(
      error.message || 'Не удалось загрузить данные'
    )
  } finally {
    setLoading(false)
  }
}

  useEffect(() => {
  const timer = setTimeout(() => {
    loadData()
  }, 0)

  return () => clearTimeout(timer)
}, [])

  // Находим остаток выбранного товара в определённой зоне
  function getAvailableQuantity(location) {
    const balance = balances.find(
      (item) =>
        item.product_id === selectedProduct &&
        item.location === location
    )

    return balance ? balance.quantity : 0
  }

  // Доступные зоны назначения
  const availableLocations = locations.filter((location) => {
    if (location.value === fromLocation) return false

    const product = products.find(
      (item) => item.id === selectedProduct
    )

    if (
      location.value === 'sale' &&
      product &&
      !product.allows_sale
    ) {
      return false
    }

    return true
  })

  // Оформляем перемещение
  async function handleTransfer(event) {
    event.preventDefault()

    setError('')
    setSuccess('')

    const amount = Number(quantity)

    if (!selectedProduct) {
      setError('Выбери товар.')
      return
    }

    if (fromLocation === toLocation) {
      setError('Выбери разные зоны перемещения.')
      return
    }

    if (!Number.isSafeInteger(amount) || amount <= 0) {
      setError('Количество должно быть целым числом больше нуля.')
      return
    }

    const available = getAvailableQuantity(fromLocation)

    if (amount > available) {
      setError(`Недостаточно товара. Доступно: ${available}.`)
      return
    }

    setSubmitting(true)

    const { error } = await supabase.rpc('perform_stock_movement', {
      p_product_id: selectedProduct,
      p_movement_type: 'transfer',
      p_quantity: amount,
      p_from_location: fromLocation,
      p_to_location: toLocation,
      p_comment: comment.trim() || null
    })

    setSubmitting(false)

    if (error) {
      setError(error.message)
      return
    }

    setSuccess('Перемещение успешно оформлено.')
    setQuantity('')
    setComment('')

    setLoading(true)
await loadData()
  }

  // Если товар или исходная зона изменились,
  // проверяем, подходит ли выбранная зона назначения
  function handleProductChange(value) {
    setSelectedProduct(value)
    setFromLocation('warehouse')
    setToLocation('in_use')
    setQuantity('')
    setError('')
    setSuccess('')
  }

  function handleFromLocationChange(value) {
    setFromLocation(value)

    const product = products.find(
      (item) => item.id === selectedProduct
    )

    const nextLocations = locations.filter((location) => {
      if (location.value === value) return false

      if (
        location.value === 'sale' &&
        product &&
        !product.allows_sale
      ) {
        return false
      }

      return true
    })

    setToLocation(nextLocations[0]?.value || '')
    setQuantity('')
    setError('')
    setSuccess('')
  }

  return (
    <div className="transfer-section">
      <div className="transfer-card">
        <h3>Новое перемещение</h3>

        <p className="transfer-description">
          Перемести товар между зонами хранения.
        </p>

        {loading ? (
          <p>Загружаем каталог и остатки...</p>
        ) : (
          <form onSubmit={handleTransfer} className="transfer-form">
            <label htmlFor="transfer-product">Товар</label>

<ProductAutocomplete
id="transfer-product"
  products={products}
  value={selectedProduct}
  onChange={handleProductChange}
/>

            <label htmlFor="transfer-from">Откуда перемещаем</label>

            <select
              id="transfer-from"
              value={fromLocation}
              onChange={(event) =>
                handleFromLocationChange(event.target.value)
              }
            >
              {locations
  .filter(location => location.value !== 'in_use')
  .map((location) => (
                <option key={location.value} value={location.value}>
                  {location.label}
                </option>
              ))}
            </select>

            <label htmlFor="transfer-to">Куда перемещаем</label>

            <select
              id="transfer-to"
              value={toLocation}
              onChange={(event) => setToLocation(event.target.value)}
              required
            >
              {availableLocations.map((location) => (
                <option key={location.value} value={location.value}>
                  {location.label}
                </option>
              ))}
            </select>

            <div className="transfer-available">
              Доступно в выбранной зоне: {' '}
              <strong>
                {selectedProduct
                  ? `${getAvailableQuantity(fromLocation)} ${
                      products.find((item) => item.id === selectedProduct)?.unit || ''
                    }`
                  : 'Выбери товар'}
              </strong>
            </div>

            <label htmlFor="transfer-quantity">Количество</label>

            <input
              id="transfer-quantity"
              type="number"
              min="1"
              step="1"
              max={selectedProduct
                ? getAvailableQuantity(fromLocation)
                : undefined}
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              placeholder="Например, 2"
              required
            />

            <label htmlFor="transfer-comment">
              Комментарий
              <span className="transfer-optional"> (необязательно)</span>
            </label>

            <textarea
              id="transfer-comment"
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              placeholder="Причина или примечание"
              rows="3"
            />

            {error && (
              <p className="transfer-error">{error}</p>
            )}

            {success && (
              <p className="transfer-success">{success}</p>
            )}

            <button
              type="submit"
              className="transfer-submit"
              disabled={
                submitting ||
                products.length === 0 ||
                !selectedProduct ||
                availableLocations.length === 0
              }
            >
              {submitting ? 'Перемещаем...' : 'Оформить перемещение'}
            </button>
          </form>
        )}

        {!loading && products.length === 0 && !error && (
          <p>Нет товаров, доступных для перемещения.</p>
        )}
      </div>
    </div>
  )
}

export default Transfers
