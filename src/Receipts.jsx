
import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import ProductAutocomplete from './ProductAutocomplete'

function Receipts() {
  const [products, setProducts] = useState([])
  const [selectedProduct, setSelectedProduct] = useState('')
  const [quantity, setQuantity] = useState('')
  const [comment, setComment] = useState('')

  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  // Загружаем активные товары из каталога
  useEffect(() => {
    let cancelled = false

    async function loadProducts() {
      setLoading(true)
      setError('')

      const { data, error } = await supabase
        .from('products')
        .select('id, name, brand, variant, unit')
        .eq('is_active', true)
        .order('name')

      if (cancelled) return

      if (error) {
        setError(error.message)
      } else {
        setProducts(data || [])
      }

      setLoading(false)
    }

    loadProducts()

    return () => {
      cancelled = true
    }
  }, [])

  function handleProductChange(value) {
  setSelectedProduct(value)
  setQuantity('')
  setError('')
  setSuccess('')
}

  // Оформляем поступление
  async function handleReceipt(event) {
    event.preventDefault()

    setError('')
    setSuccess('')

    const amount = Number(quantity)

    if (!selectedProduct) {
      setError('Выбери товар.')
      return
    }

    if (!Number.isSafeInteger(amount) || amount <= 0) {
      setError('Количество должно быть целым числом больше нуля.')
      return
    }

    setSubmitting(true)

    const { error } = await supabase.rpc('perform_stock_movement', {
      p_product_id: selectedProduct,
      p_movement_type: 'receipt',
      p_quantity: amount,
      p_from_location: null,
      p_to_location: 'warehouse',
      p_comment: comment.trim() || null
    })

    setSubmitting(false)

    if (error) {
      setError(error.message)
      return
    }

    setSuccess('Поступление успешно оформлено.')
    setQuantity('')
    setComment('')
  }

  return (
    <div className="receipt-section">
      <div className="receipt-card">
        <h3>Новое поступление</h3>

        <p className="receipt-description">
          Добавь поступивший товар на склад.
        </p>

        {loading ? (
          <p>Загружаем каталог товаров...</p>
        ) : (
          <form onSubmit={handleReceipt} className="receipt-form">
            <label htmlFor="receipt-product">Товар</label>

          <ProductAutocomplete
           id="receipt-product"
  products={products}
  value={selectedProduct}
  onChange={handleProductChange}
/>

            <label htmlFor="receipt-quantity">Количество</label>

            <input
              id="receipt-quantity"
              type="number"
              min="1"
              step="1"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              placeholder="Например, 10"
              required
            />

            <label htmlFor="receipt-comment">
              Комментарий
              <span className="receipt-optional"> (необязательно)</span>
            </label>

            <textarea
              id="receipt-comment"
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              placeholder="Например, поставка от поставщика"
              rows="3"
            />

            <div className="receipt-location">
              Место поступления: <strong>Основной склад</strong>
            </div>

            {error && (
              <p className="receipt-error">{error}</p>
            )}

            {success && (
              <p className="receipt-success">{success}</p>
            )}

            <button
              type="submit"
              className="receipt-submit"
              disabled={
  submitting ||
  products.length === 0 ||
  !selectedProduct
}
            >
              {submitting ? 'Оформляем...' : 'Оформить поступление'}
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

export default Receipts
