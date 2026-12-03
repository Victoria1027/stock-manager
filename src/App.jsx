
import { useEffect, useState, lazy, Suspense } from 'react'
import { supabase } from './supabase'
import { matchesProduct } from './productSearch'
import Login from './Login'
import SetPassword from './SetPassword'
import ProductAutocomplete from './ProductAutocomplete'
import './App.css'

const Receipts = lazy(() => import('./Receipts'))
const Transfers = lazy(() => import('./Transfers'))
const Writeoffs = lazy(() => import('./Writeoffs'))
const Admins = lazy(() => import('./Admins'))
const Analytics = lazy(() => import('./Analytics'))
const AddProduct = lazy(() => import('./AddProduct'))

function App() {
  const [activePage, setActivePage] = useState('Обзор')
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)

  const [stockItems, setStockItems] = useState([])
  const [stockSearch, setStockSearch] = useState('')
  const [showAddProduct, setShowAddProduct] = useState(false)
  const [stockRevision, setStockRevision] = useState(0)
  const [stockLoading, setStockLoading] = useState(true)
  const [stockError, setStockError] = useState('')
  const [deactivating, setDeactivating] = useState(false)
  const [actionError, setActionError] = useState('')

const canDeactivateProduct = [
  'owner',
  'art_director',
  'senior_admin'
].includes(profile?.role)

  const menuItems = [
    'Обзор',
    'Склад и остатки',
    'Поступления',
    'Перемещения',
    'Списания',
    'Аналитика',
    'Администраторы'
  ]

  const [isSetPasswordPage, setIsSetPasswordPage] = useState(
  () => window.location.pathname === '/set-password'
)

useEffect(() => {
  let mounted = true

  const {
    data: { subscription }
  } = supabase.auth.onAuthStateChange(
    (event, currentSession) => {
  if (!mounted) return

  setSession(currentSession)

  if (event === 'PASSWORD_RECOVERY' && currentSession) {
    window.history.replaceState(
      null,
      '',
      '/set-password'
    )

    setIsSetPasswordPage(true)
  }

  if (!currentSession) {
    setProfile(null)
    setLoading(false)
  }
}
  )

  return () => {
    mounted = false
    subscription.unsubscribe()
  }
}, [])

  // Загружаем профиль пользователя
  useEffect(() => {
    if (!session?.user?.id) return

    let cancelled = false

    async function loadProfile() {
      setLoading(true)

      const { data, error } = await supabase
        .from('profiles')
        .select('full_name, role, is_active')
        .eq('id', session.user.id)
        .single()

      if (cancelled) return

      if (error || !data || !data.is_active) {
        setProfile(null)
        setLoading(false)
        await supabase.auth.signOut()
        return
      }

      setProfile(data)
      setLoading(false)
    }

    loadProfile()

    return () => {
      cancelled = true
    }
  }, [session?.user?.id])

  // Загружаем товары и остатки со склада
  useEffect(() => {
if (
  !profile ||
  (activePage !== 'Склад и остатки' &&
   activePage !== 'Обзор')
) return

    let cancelled = false

    async function loadStock() {
  setStockLoading(true)
  setStockError('')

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
            allows_sale,
            min_stock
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

    const products = productsResult.data || []
    const balances = balancesResult.data || []

    const balanceMap = new Map(
      balances.map(balance => [
        `${balance.product_id}:${balance.location}`,
        balance.quantity
      ])
    )

    const items = products.map(product => ({
      ...product,

      warehouse:
        balanceMap.get(`${product.id}:warehouse`) ?? 0,

      sale:
  balanceMap.get(`${product.id}:sale`) ?? 0
    }))

    if (!cancelled) {
      setStockItems(items)
    }

  } catch (error) {
    if (!cancelled) {
      setStockError(
        error.message || 'Ошибка загрузки склада'
      )
    }
  } finally {
    if (!cancelled) {
      setStockLoading(false)
    }
  }
}

    loadStock()

    return () => {
      cancelled = true
    }
  }, [activePage, profile, stockRevision])

async function handleDeactivateProduct(product) {
  if (!canDeactivateProduct || deactivating) return

  const confirmed = window.confirm(
    `Деактивировать товар «${product.name}»?`
  )

  if (!confirmed) return

  setDeactivating(true)
  setActionError('')

  try {
    const { error } = await supabase.rpc(
      'deactivate_product',
      {
        p_product_id: product.id
      }
    )

    if (error) throw error

    setStockItems(items =>
      items.filter(item => item.id !== product.id)
    )
  } catch (error) {
    setActionError(
      error.message || 'Не удалось деактивировать товар'
    )
  } finally {
    setDeactivating(false)
  }
}

  // Выход из аккаунта
  async function handleLogout() {
    await supabase.auth.signOut()
  }

  if (isSetPasswordPage) {
  return <SetPassword />
  }

  if (loading) {
    return <div className="loading-screen">Загрузка...</div>
  }

  if (!session || !profile) {
    return <Login />
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <h1>STOCK MANAGER</h1>
          <p>Управление складом</p>
        </div>

        <nav className="sidebar-nav">
          {menuItems.map((item) => (
            <button
              key={item}
              className={`nav-button ${
                activePage === item ? 'active' : ''
              }`}
              onClick={() => setActivePage(item)}
            >
              {item}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          Система учёта расходных материалов
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <span>Рабочее пространство</span>

          <div>
            <span>{profile.full_name || 'Сотрудник'}</span>
            <button onClick={handleLogout}>Выйти</button>
          </div>
        </header>

        <main className="page-content">
          <h2>{activePage}</h2>
          <Suspense fallback={
  <div className="loading-screen">
    Загрузка раздела...
  </div>
}>
          {activePage === 'Обзор' ? (
            <div className="stats">
              <div className="stat-card">
                <h3>Всего позиций</h3>
                <p>
                  
  {stockLoading || stockError
    ? '—'
    : stockItems.length}
</p>
              </div>

              <div className="stat-card">
                <h3>Низкий остаток</h3>
                <p>
  {stockLoading || stockError
    ? '—'
    : stockItems.filter(item =>
        Number(item.warehouse) +
        Number(item.sale) <= Number(item.min_stock)
      ).length}
</p>
              </div>
            </div>
            ) : activePage === 'Склад и остатки' ? (
            <div className="stock-section">
              {stockLoading ? (
                <p>Загружаем товары...</p>
              ) : stockError ? (
                <p className="stock-error">
                  Ошибка загрузки: {stockError}
                </p>
              ) : (
                <>
                  <p>Всего товаров: {stockItems.length}</p>
                  <ProductAutocomplete
  id="stock-product-search"
  mode="filter"
  products={stockItems}
  filterText={stockSearch}
  onFilterChange={setStockSearch}
/>

{stockSearch.trim() && (
  <p>
    Найдено товаров: {
      stockItems.filter(product =>
        matchesProduct(product, stockSearch)
      ).length
    }
  </p>
)}
                  <button
  onClick={() =>
    setShowAddProduct(value => !value)
  }
>
  {showAddProduct
    ? 'Закрыть форму'
    : '+ Добавить товар'}
</button>

{showAddProduct && (
  <AddProduct
    onAdded={() => {
      setShowAddProduct(false)
      setStockLoading(true)
      setStockRevision(value => value + 1)
    }}
  />
)}
                  {actionError && (
  <p className="stock-error">
    {actionError}
  </p>
)}
                  <div className="stock-table-wrapper">
                    <table className="stock-table">
                      <thead>
                        <tr>
                          <th>Товар</th>
                          <th>Ед.</th>
                          <th>На складе</th>
                          <th>На продаже</th>
                          <th>Всего</th>
                          {canDeactivateProduct && (
                           <th>Действия</th>
                          )}
                        </tr>
                      </thead>

                      <tbody>
                        {stockItems
  .filter(product =>
    matchesProduct(product, stockSearch)
  )
  .map((product) => (
                          <tr key={product.id}>
                            <td>
                              <strong>{product.name}</strong>
                              {product.brand && (
                                <small>{product.brand}</small>
                              )}
                            </td>

                            <td>{product.unit}</td>
                            <td>{product.warehouse}</td>

                            <td>
                              {product.product_group === 'admins'
                                ? '—'
                                : product.sale}
                            </td>

                            <td>
  <strong>
    {Number(product.warehouse) +
     Number(product.sale)}
  </strong>
</td>
                            {canDeactivateProduct && (
  <td>
    <button
      className="deactivate-product-button"
      disabled={
        deactivating ||
        Number(product.warehouse) +
        Number(product.sale) > 0
      }
      onClick={() =>
        handleDeactivateProduct(product)
      }
    >
      Деактивировать
    </button>
  </td>
)}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          ) : activePage === 'Поступления' ? (
  <Receipts />
) : activePage === 'Перемещения' ? (
  <Transfers />
) : activePage === 'Списания' ? (
  <Writeoffs />
) : activePage === 'Аналитика' ? (
  <Analytics />
) : activePage === 'Администраторы' ? (
  <Admins />
) : (
  <div className="empty-state">
    <h3>{activePage}</h3>
    <p>Этот раздел мы разработаем на следующих этапах.</p>
  </div>
)}
</Suspense>
        </main>
      </div>
    </div>
  )
}

export default App
