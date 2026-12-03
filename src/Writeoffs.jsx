
import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import ProductAutocomplete from './ProductAutocomplete'

function Writeoffs() {
  const [products, setProducts] = useState([])
  const [balances, setBalances] = useState([])

  const [selectedProduct, setSelectedProduct] = useState('')
  const [fromLocation, setFromLocation] = useState('warehouse')
  const [quantity, setQuantity] = useState('')
  const [comment, setComment] = useState('')

  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const locations = [
    { value: 'warehouse', label: 'На складе' },
    { value: 'sale', label: 'На продаже' },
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
            product_group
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

    setProducts(productsResult.data || [])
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

  // Находим выбранный товар
  const currentProduct = products.find(
    (product) => product.id === selectedProduct
  )

  // Административные товары можно списывать только со склада
  const availableLocations = locations.filter((location) => {
    if (currentProduct?.product_group === 'admins') {
      return location.value === 'warehouse'
    }

    return true
  })

  // Получаем остаток в выбранной зоне
  function getAvailableQuantity() {
    const balance = balances.find(
      (item) =>
        item.product_id === selectedProduct &&
        item.location === fromLocation
    )

    return balance ? balance.quantity : 0
  }

  // При выборе товара возвращаем исходную зону на склад
  function handleProductChange(value) {
    setSelectedProduct(value)
    setFromLocation('warehouse')
    setQuantity('')
    setError('')
    setSuccess('')
  }

  // Оформляем списание
  async function handleWriteoff(event) {
    event.preventDefault()

    setError('')
    setSuccess('')

    const amount = Number(quantity)
    const reason = comment.trim()

    if (!selectedProduct) {
      setError('Выбери товар.')
      return
    }

    if (!Number.isSafeInteger(amount) || amount <= 0) {
      setError('Количество должно быть целым числом больше нуля.')
      return
    }

    if (!reason) {
      setError('Укажи причину списания.')
      return
    }

    const available = getAvailableQuantity()

    if (amount > available) {
      setError(`Недостаточно товара. Доступно: ${available}.`)
      return
    }

    setSubmitting(true)

    const { error } = await supabase.rpc('perform_stock_movement', {
      p_product_id: selectedProduct,
      p_movement_type: 'writeoff',
      p_quantity: amount,
      p_from_location: fromLocation,
      p_to_location: null,
      p_comment: reason
    })

    setSubmitting(false)

    if (error) {
      setError(error.message)
      return
    }

    setSuccess('Списание успешно оформлено.')
    setQuantity('')
    setComment('')

    setLoading(true)
await loadData()
  }

  return (
    <div className="writeoff-section">
      <div className="writeoff-card">
        <h3>Новое списание</h3>

        <p className="writeoff-description">
          Укажи товар, количество и причину списания.
        </p>

        {loading ? (
          <p>Загружаем каталог и остатки...</p>
        ) : (
          <form onSubmit={handleWriteoff} className="writeoff-form">
            <label htmlFor="writeoff-product">Товар</label>

<ProductAutocomplete
id="writeoff-product"
  products={products}
  value={selectedProduct}
  onChange={handleProductChange}
/>

            <label htmlFor="writeoff-location">Откуда списываем</label>

            <select
              id="writeoff-location"
              value={fromLocation}
              onChange={(event) => {
                setFromLocation(event.target.value)
                setQuantity('')
                setError('')
              }}
            >
              {availableLocations.map((location) => (
                <option key={location.value} value={location.value}>
                  {location.label}
                </option>
              ))}
            </select>

            <div className="writeoff-available">
              Доступно для списания: {' '}
              <strong>
                {selectedProduct
                  ? `${getAvailableQuantity()} ${
                      currentProduct?.unit || ''
                    }`
                  : 'Выбери товар'}
              </strong>
            </div>

            <label htmlFor="writeoff-quantity">Количество</label>

            <input
              id="writeoff-quantity"
              type="number"
              min="1"
              step="1"
              max={selectedProduct ? getAvailableQuantity() : undefined}
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              placeholder="Например, 1"
              required
            />

            <label htmlFor="writeoff-comment">Причина списания</label>

            <textarea
              id="writeoff-comment"
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              placeholder="Например, повреждена упаковка"
              rows="3"
              required
            />

            {error && (
              <p className="writeoff-error">{error}</p>
            )}

            {success && (
              <p className="writeoff-success">{success}</p>
            )}

            <button
              type="submit"
              className="writeoff-submit"
              disabled={
                submitting ||
                products.length === 0 ||
                !selectedProduct
              }
            >
              {submitting ? 'Списываем...' : 'Оформить списание'}
            </button>
          </form>
        )}

        {!loading && products.length === 0 && !error && (
          <p>В каталоге пока нет активных товаров.</p>
        )}
      </div>
    </div>
  )
}

export default Writeoffs
