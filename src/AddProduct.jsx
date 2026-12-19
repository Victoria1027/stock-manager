import { useState } from 'react'
import { supabase } from './supabase'

function AddProduct({ onAdded }) {
  const [group, setGroup] = useState('barbers')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event) {
    event.preventDefault()

    if (saving) return

    const form = new FormData(event.currentTarget)

    setSaving(true)
    setError('')

    try {
      const { error } = await supabase.rpc(
        'add_product',
        {
          p_name: form.get('name').trim(),
          p_brand: form.get('brand').trim(),
          p_variant: form.get('variant').trim(),
          p_unit: form.get('unit'),
          p_product_group: group,
          p_min_stock: Number(form.get('minStock')),
          p_allows_sale:
            group === 'barbers' &&
            form.get('allowsSale') === 'on'
        }
      )

      if (error) throw error

      onAdded()
    } catch (error) {
      setError(
        error.message || 'Не удалось добавить товар'
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
  className="app-form product-create-form"
  onSubmit={handleSubmit}
>

<div className="product-create-heading">
  <h3>Новый товар</h3>
  <p>Заполните информацию о товарной позиции</p>
</div>

      <label>
        Название товара
        <input name="name" required />
      </label>

      <label>
        Бренд
        <input name="brand" />
      </label>

      <label>
        Разновидность
        <input name="variant" />
      </label>

      <label>
        Группа товаров
        <select
          value={group}
          onChange={e => setGroup(e.target.value)}
        >
          <option value="barbers">Барберы</option>
          <option value="admins">Администраторы</option>
        </select>
      </label>

      <label>
        Единица измерения
        <select name="unit">
          <option value="шт.">Штуки</option>
          <option value="упак.">Упаковки</option>
          <option value="бут.">Бутылки</option>
          <option value="рул.">Рулоны</option>
        </select>
      </label>

      <label>
        Минимальный остаток
        <input
          name="minStock"
          type="number"
          min="0"
          step="1"
          defaultValue="0"
          required
        />
      </label>

      {group === 'barbers' && (
        <label className="app-form-checkbox">
          <input
            name="allowsSale"
            type="checkbox"
          />
          Разрешена продажа
        </label>
      )}

      <button
  type="submit"
  className="app-form-submit"
  disabled={saving}
>
        {saving ? 'Добавляем...' : 'Добавить товар'}
      </button>

      {error && (
        <p className="stock-error">{error}</p>
      )}
    </form>
  )
}

export default AddProduct