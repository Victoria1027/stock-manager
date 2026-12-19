import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import ProductAutocomplete from './ProductAutocomplete'
import NavIcon from './NavIcon'

const labels = { warehouse: 'Склад', sale: 'На продаже', in_use: 'В работу' }
const titles = { receipt: 'Поступление', transfer: 'Перемещение', writeoff: 'Списание', sale: 'Продажа' }
const actions = { receipt: 'Оформить поступление', transfer: 'Переместить товар', writeoff: 'Списать товар', sale: 'Зафиксировать продажу' }

function sourceLocations(product, type) {
  if (!product) return []
  if (type === 'sale') return product.sale > 0 ? ['sale'] : []
  const locations = product.product_group === 'admins' ? ['warehouse'] : ['warehouse', 'sale']
  return locations.filter(location => product[location] > 0)
}

function destinations(product, from) {
  if (!product || !from) return []
  return ['in_use', 'warehouse', 'sale'].filter(location =>
    location !== from && (location !== 'sale' || product.allows_sale)
  )
}

// Три пункта меню используют одну форму. Вкладки есть только у складских операций.
function StockOperations({ mode = 'operations' }) {
  const [operationType, setOperationType] = useState('transfer')
  const type = mode === 'receipt' ? 'receipt' : mode === 'sale' ? 'sale' : operationType
  const isReceipt = type === 'receipt'
  const [products, setProducts] = useState([])
  const [productId, setProductId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [comment, setComment] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const [productResult, balanceResult] = await Promise.all([
          supabase.from('products').select('id, name, brand, variant, unit, product_group, allows_sale').eq('is_active', true).order('name'),
          // Для поступления текущие остатки не нужны.
          mode === 'receipt'
            ? Promise.resolve({ data: [], error: null })
            : supabase.from('stock_balances').select('product_id, location, quantity').in('location', ['warehouse', 'sale'])
        ])
        if (productResult.error) throw productResult.error
        if (balanceResult.error) throw balanceResult.error
        const balances = new Map((balanceResult.data || []).map(item => [`${item.product_id}:${item.location}`, Number(item.quantity)]))
        if (!cancelled) {
          setProducts((productResult.data || []).map(item => ({
            ...item,
            warehouse: balances.get(`${item.id}:warehouse`) ?? 0,
            sale: balances.get(`${item.id}:sale`) ?? 0
          })))
          setLoadError('')
        }
      } catch (err) {
        if (!cancelled) setLoadError(err.message || 'Не удалось загрузить товары')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [revision, mode])

  const eligible = products.filter(product => {
    if (isReceipt) return true
    if (type !== 'writeoff' && product.product_group !== 'barbers') return false
    if (type === 'sale' && !product.allows_sale) return false
    return sourceLocations(product, type).length > 0
  })
  const selected = eligible.find(product => product.id === productId)
  const sources = sourceLocations(selected, type)
  const targets = type === 'transfer' ? destinations(selected, from) : []
  const available = sources.includes(from) ? selected[from] : 0
  const amount = Number(quantity)
  // PostgreSQL integer: не превышаем допустимый диапазон.
  const validAmount = Number.isSafeInteger(amount) && amount > 0 && amount <= 2147483647
  const valid = !!selected && validAmount &&
    (isReceipt || (sources.includes(from) && amount <= available)) &&
    (type !== 'transfer' || targets.includes(to)) &&
    (type !== 'writeoff' || !!comment.trim())

  function clearSelection() {
    setProductId('')
    setFrom('')
    setTo('')
    setQuantity('1')
    setComment('')
  }

  function refresh() {
    clearSelection()
    setLoading(true)
    setLoadError('')
    setRevision(value => value + 1)
  }

  function changeType(next) {
    if (mode !== 'operations' || next === type || saving) return
    setOperationType(next)
    clearSelection()
    setError('')
    setSuccess('')
  }

  function chooseProduct(id) {
    const product = eligible.find(item => item.id === id)
    const source = isReceipt ? '' : sourceLocations(product, type)[0] || ''
    setProductId(id)
    setFrom(source)
    setTo(type === 'transfer' ? destinations(product, source)[0] || '' : '')
    setQuantity('1')
    setComment('')
    setError('')
    setSuccess('')
  }

  function changeSource(source) {
    setFrom(source)
    setTo(type === 'transfer' ? destinations(selected, source)[0] || '' : '')
    setQuantity('1')
    setError('')
  }

  async function submit(event) {
    event.preventDefault()
    if (saving || loading || loadError || !valid) return
    if (type === 'writeoff' && !window.confirm(`Списать ${amount} ${selected.unit} товара «${[selected.brand, selected.name, selected.variant].filter(Boolean).join(' ')}»?`)) return
    setSaving(true)
    setError('')
    setSuccess('')
    try {
      const { error: rpcError } = await supabase.rpc('perform_stock_movement', {
        p_product_id: productId,
        p_movement_type: type,
        p_quantity: amount,
        p_from_location: isReceipt ? null : from,
        p_to_location: isReceipt ? 'warehouse' : type === 'transfer' ? to : null,
        p_comment: comment.trim() || null
      })
      if (rpcError) throw rpcError
      setSuccess('Операция успешно зарегистрирована!')
      refresh()
    } catch (err) {
      setError(`${err.message || 'Не удалось сохранить операцию'}. Перед повторной попыткой проверьте историю операций.`)
      refresh()
    } finally {
      setSaving(false)
    }
  }

  return (
      <section className="operation-section">
      {mode === 'operations' && (
  <div className="operation-tabs">

    {['transfer', 'writeoff'].map(item => (

      <button
        type="button"
        key={item}
        disabled={saving}
        className={`operation-tab${type === item ? ' active' : ''}`}
        aria-pressed={type === item}
        onClick={() => changeType(item)}
      >
        {item === 'transfer' ? 'Перемещения' : 'Списания'}
      </button>

    ))}

  </div>
)}
      <div className="operation-heading">

  <h3>{titles[type]} товара</h3>

  <button
    type="button"
    className="operation-refresh"
    onClick={refresh}
    disabled={loading || saving}
  >
    <NavIcon name="Обновить" />

    {isReceipt
      ? 'Обновить каталог'
      : 'Обновить остатки'}
  </button>

</div>
      {loading && <p>Загружаем товары...</p>}
      {loadError && <p className="error-message">{loadError}</p>}
      {!loading && !loadError && !eligible.length && <p>{isReceipt ? 'В каталоге пока нет активных товаров.' : 'Нет товаров с доступным остатком для этой операции.'}</p>}
      <form className="app-form" onSubmit={submit}>

  <fieldset
    className="operation-fields"
    disabled={loading || saving || !!loadError}
  >
          <div>
            <label htmlFor="operation-product">Товар</label>
            <ProductAutocomplete key={type} id="operation-product" products={eligible} value={productId} onChange={chooseProduct} />
          </div>
          {!isReceipt && type !== 'sale' && (
            <div>
              <label htmlFor="operation-from">Откуда</label>
              <select id="operation-from" value={from} disabled={!selected} onChange={event => changeSource(event.target.value)} required>
                {!from && <option value="">Выберите товар</option>}
                {sources.map(location => <option key={location} value={location}>{labels[location]}</option>)}
              </select>
            </div>
          )}
          {type === 'transfer' && (
            <div>
              <label htmlFor="operation-to">Куда</label>
              <select id="operation-to" value={to} disabled={!selected} onChange={event => setTo(event.target.value)} required>
                {!to && <option value="">Выберите товар</option>}
                {targets.map(location => <option key={location} value={location}>{location === 'sale' ? 'На продажу' : labels[location]}</option>)}
              </select>
            </div>
          )}
          {isReceipt ? (
  <p className="app-form-note">
    Место поступления: <strong>Основной склад</strong>
  </p>
) : selected && (
  <p className="app-form-note">
    Доступно: <strong>{available} {selected.unit}</strong>
  </p>
)}
          {!isReceipt && selected && validAmount && amount <= available && (

  <p className="app-form-note">
    Остаток в зоне-источнике после операции:
    {' '}
    <strong>{available - amount} {selected.unit}</strong>
  </p>

)}

{/* Количество товара */}

<div>
  <label htmlFor="operation-quantity">Количество</label>

  <input
    id="operation-quantity"
    type="number"
    min="1"
    max={isReceipt ? 2147483647 : available}
    step="1"
    value={quantity}
    onChange={event => setQuantity(event.target.value)}
    required
    disabled={!selected}
  />
</div>


{/* Остаток после операции */}

{!isReceipt && selected && validAmount && amount <= available && (
  <p className="app-form-note">
    Остаток в зоне-источнике после операции:
    {' '}
    <strong>{available - amount} {selected.unit}</strong>
  </p>
)}


{/* Комментарий или причина списания */}

<div>
  <label htmlFor="operation-comment">
    {type === 'writeoff'
      ? 'Причина списания (обязательно)'
      : 'Комментарий (необязательно)'}
  </label>

  <textarea
    id="operation-comment"
    value={comment}
    onChange={event => setComment(event.target.value)}
    required={type === 'writeoff'}
  />
</div>

          <button
  type="submit"
  className="app-form-submit"
  disabled={!valid || saving}
>{saving ? 'Сохраняем...' : actions[type]}</button>
        </fieldset>
      </form>
      {error && <p className="error-message">{error}</p>}
      {success && <p className="success-message">{success}</p>}
    </section>
  )
}

export default StockOperations
