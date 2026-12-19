import { useEffect, useState, lazy, Suspense } from 'react'
import { supabase } from './supabase'
import { matchesProduct } from './productSearch'
import Login from './Login'
import SetPassword from './SetPassword'
import ProductAutocomplete from './ProductAutocomplete'
import NavIcon from './NavIcon'
import './App.css'

const StockOperations = lazy(() => import('./StockOperations'))
const Overview = lazy(() => import('./Overview'))
const Admins = lazy(() => import('./Admins'))
const Profile = lazy(() => import('./Profile'))
const Analytics = lazy(() => import('./Analytics'))
const Inventory = lazy(() => import('./Inventory'))
const InventoryReminder = lazy(
  () => import('./InventoryReminder')
)
const AddProduct = lazy(() => import('./AddProduct'))
const MANAGER_ROLES = ['owner', 'art_director', 'senior_admin']

const topbarRoleLabels = {
  owner: 'Владелец',
  art_director: 'Арт-директор',
  senior_admin: 'Старший администратор',
  admin: 'Администратор'
}

function App() {
  const [activePage, setActivePage] = useState('Обзор')
  const [analyticsInitialTab, setAnalyticsInitialTab] = useState('overview')
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [avatar, setAvatar] = useState(null)
  const [avatarRevision, setAvatarRevision] = useState(0)
  const [loading, setLoading] = useState(true)
  const [isSetPasswordPage, setIsSetPasswordPage] = useState(
    () => window.location.pathname === '/set-password'
  )

  const [stockItems, setStockItems] = useState([])
  const [stockSearch, setStockSearch] = useState('')
  const [showAddProduct, setShowAddProduct] = useState(false)
  const [stockRevision, setStockRevision] = useState(0)
  const [stockLoading, setStockLoading] = useState(true)
  const [stockError, setStockError] = useState('')
  const [deactivating, setDeactivating] = useState(false)
  const [actionError, setActionError] = useState('')

  const userId = session?.user?.id
  const avatarUserId =
  profile?.id === userId &&
  profile?.is_active &&
  !isSetPasswordPage
    ? userId
    : null

const currentAvatar =
  avatar?.userId === avatarUserId &&
  avatar?.revision === avatarRevision
    ? avatar
    : null

const avatarUrl = currentAvatar?.url || ''
const avatarLoading = Boolean(avatarUserId && !currentAvatar)
const avatarError = currentAvatar?.error || ''
  const canManageStaff = MANAGER_ROLES.includes(profile?.role)
  const canDeactivateProduct = canManageStaff
  const menuItems = [
    'Обзор', 'Склад и остатки', 'Поступления', 'Складские операции',
    'Продажи', 'Аналитика', 'Инвентаризация', ...(canManageStaff ? ['Администраторы'] : [])
  ]

  // Подписка на вход, выход и восстановление пароля.
  useEffect(() => {
    let mounted = true
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, currentSession) => {
        if (!mounted) return
        setSession(currentSession)
        if (event === 'PASSWORD_RECOVERY' && currentSession) {
          window.history.replaceState(null, '', '/set-password')
          setIsSetPasswordPage(true)
        }
        if (!currentSession) {
          setProfile(null)
          setAvatar(null)
          setStockItems([])
          setStockLoading(true)
          setActivePage('Обзор')
          setShowAddProduct(false)
          setStockSearch('')
          setActionError('')
          setLoading(false)
        }
      }
    )
    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  // Профиль загружаем отдельно от Auth, как в исходной версии.
  useEffect(() => {
    if (!userId) return
    let cancelled = false
    async function loadProfile() {
      setLoading(true)
      const { data, error } = await supabase.from('profiles')
        .select('id, full_name, role, is_active').eq('id', userId).single()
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
    return () => { cancelled = true }
  }, [userId])

// Загружаем фотографию текущего сотрудника
useEffect(() => {
  if (!avatarUserId) return

  let cancelled = false
  let objectUrl = ''

  async function loadAvatar() {
    try {
      const bucket = supabase.storage
        .from('staff-avatars')

      const { data: files, error: listError } =
        await bucket.list(avatarUserId, {
          search: 'avatar'
        })

      if (listError) throw listError
      if (cancelled) return

      if (files?.some(file => file.name === 'avatar')) {
        const { data, error } = await bucket.download(
          `${avatarUserId}/avatar`
        )

        if (error) throw error
        if (cancelled) return

        objectUrl = URL.createObjectURL(data)
      }

      setAvatar({
        userId: avatarUserId,
        revision: avatarRevision,
        url: objectUrl,
        error: ''
      })

    } catch (error) {
      if (!cancelled) {
        setAvatar({
          userId: avatarUserId,
          revision: avatarRevision,
          url: '',
          error: error.message ||
            'Не удалось загрузить фотографию.'
        })
      }
    }
  }

  loadAvatar()

  return () => {
    cancelled = true

    if (objectUrl) {
      URL.revokeObjectURL(objectUrl)
    }
  }
}, [avatarUserId, avatarRevision])

  // Остатки нужны только для обзора и страницы склада.
  useEffect(() => {
    if (!profile || profile.id !== userId || !['Обзор', 'Склад и остатки'].includes(activePage)) return
    let cancelled = false
    async function loadStock() {
      setStockLoading(true)
      setStockError('')
      try {
        const [productsResult, balancesResult] = await Promise.all([
          supabase.from('products')
            .select('id, name, brand, variant, unit, product_group, allows_sale, min_stock')
            .eq('is_active', true).order('name'),
          supabase.from('stock_balances').select('product_id, location, quantity')
            .in('location', ['warehouse', 'sale'])
        ])
        if (productsResult.error) throw productsResult.error
        if (balancesResult.error) throw balancesResult.error
        const balances = new Map((balancesResult.data || []).map(item => [
          `${item.product_id}:${item.location}`, Number(item.quantity)
        ]))
        const items = (productsResult.data || []).map(product => {
          const warehouse = balances.get(`${product.id}:warehouse`) ?? 0
          const sale = balances.get(`${product.id}:sale`) ?? 0
          return { ...product, warehouse, sale, total: warehouse + sale }
        })
        if (!cancelled) setStockItems(items)
      } catch (error) {
        if (!cancelled) setStockError(error.message || 'Ошибка загрузки склада')
      } finally {
        if (!cancelled) setStockLoading(false)
      }
    }
    loadStock()
    return () => { cancelled = true }
  }, [activePage, profile, userId, stockRevision])

  function openPage(page, tab = 'overview') {
    if (page === 'Администраторы' && !canManageStaff) return
    if (page === activePage) return
    if (page === 'Обзор' || page === 'Склад и остатки') setStockLoading(true)
    setAnalyticsInitialTab(tab)
    setActivePage(page)
  }

  async function handleDeactivateProduct(product) {
    if (!canDeactivateProduct || deactivating || product.total > 0) return
    if (!window.confirm(`Деактивировать товар «${product.name}»?`)) return
    setDeactivating(true)
    setActionError('')
    try {
      const { error } = await supabase.rpc('deactivate_product', { p_product_id: product.id })
      if (error) throw error
      setStockItems(items => items.filter(item => item.id !== product.id))
    } catch (error) {
      setActionError(error.message || 'Не удалось деактивировать товар')
    } finally {
      setDeactivating(false)
    }
  }

function handleAvatarChanged() {
  setAvatarRevision(value => value + 1)
}

function handleProfileUpdated(updated) {
  if (updated.id !== userId) return

  setProfile(current =>
    current?.id === updated.id
      ? {
          ...current,
          full_name: updated.full_name,
          role: updated.role
        }
      : current
  )

  if (
    updated.role !== 'owner' &&
    activePage === 'Администраторы'
  ) {
    setActivePage('Личный кабинет')
  }
}

  async function handleLogout() {
    await supabase.auth.signOut()
  }

  if (isSetPasswordPage) return <SetPassword />
  if (loading || (session && profile && profile.id !== userId)) {
    return <div className="loading-screen">Загрузка...</div>
  }
  if (!session || !profile) return <Login />

  const filteredStock = stockItems.filter(product => matchesProduct(product, stockSearch))
  let pageContent
  switch (activePage) {
    case 'Обзор':
  pageContent = (
    <>

      <InventoryReminder
        onOpenInventory={() =>
          openPage('Инвентаризация')
        }
      />

      <Overview
        stockItems={stockItems}
        stockLoading={stockLoading}
        stockError={stockError}
        onOpenPurchases={() =>
          openPage('Аналитика', 'purchases')
        }
        onOpenStock={() =>
          openPage('Склад и остатки')
        }
      />

    </>
  )
  break
    case 'Склад и остатки':
      pageContent = (
        <div className="stock-section">
          {stockLoading ? <p>Загружаем товары...</p> : stockError ? (
            <p className="stock-error">Ошибка загрузки: {stockError}</p>
          ) : (
            <>
              <p>Всего товаров: {stockItems.length}</p>
              <ProductAutocomplete id="stock-product-search" mode="filter" products={stockItems}
                filterText={stockSearch} onFilterChange={setStockSearch} />
              {stockSearch.trim() && <p>Найдено товаров: {filteredStock.length}</p>}
              <button
  type="button"
  className="stock-add-button"
  onClick={() => setShowAddProduct(value => !value)}
>
                {showAddProduct ? 'Закрыть форму' : '+ Добавить товар'}
              </button>
              {showAddProduct && <AddProduct onAdded={() => {
                setShowAddProduct(false)
                setStockLoading(true)
                setStockRevision(value => value + 1)
              }} />}
              {actionError && <p className="stock-error">{actionError}</p>}
              <div className="stock-table-wrapper">
                <table className="stock-table">
                  <thead>
                    <tr>
                      <th>Товар</th><th>Ед.</th><th>На складе</th><th>На продаже</th><th>Всего</th>
                      {canDeactivateProduct && <th>Действия</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredStock.map(product => (
                      <tr key={product.id}>
                        <td>
                          <strong>{product.name}</strong>
                          {(product.brand || product.variant) && <small>{[product.brand, product.variant].filter(Boolean).join(' · ')}</small>}
                        </td>
                        <td>{product.unit}</td>
                        <td>{product.warehouse}</td>
                        <td>{product.product_group === 'admins' ? '—' : product.sale}</td>
                        <td>
  <strong className={`stock-total ${
    product.total === 0
      ? 'stock-total-danger'
      : product.total <= Number(product.min_stock)
        ? 'stock-total-warning'
        : ''
  }`}>
    {product.total}
  </strong>
</td>
                        {canDeactivateProduct && <td>
                          <button className="deactivate-product-button" disabled={deactivating || product.total > 0}
                            onClick={() => handleDeactivateProduct(product)}>Деактивировать</button>
                        </td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )
      break
    case 'Поступления':
  pageContent = <StockOperations key="receipts" mode="receipt" />
  break
    case 'Складские операции':
      pageContent = <StockOperations key="operations" />
      break
    case 'Продажи':
  pageContent = <StockOperations key="sales" mode="sale" />
  break
    case 'Аналитика':
      pageContent = <Analytics initialTab={analyticsInitialTab} />
      break
    case 'Инвентаризация':
  pageContent = (
    <Inventory
      profile={profile}
      onPause={() => openPage('Обзор')}
    />
  )
  break
    case 'Личный кабинет':
  pageContent = (
    <Profile
      key={userId}
      profile={profile}
      email={session.user.email}
      onLogout={handleLogout}
      onProfileUpdated={handleProfileUpdated}
       avatarUrl={avatarUrl}
      avatarLoading={avatarLoading}
      avatarError={avatarError}
      onAvatarChanged={handleAvatarChanged}
    />
  )
  break
   case 'Администраторы':
  pageContent = canManageStaff ? (
    <Admins
      key={`${userId}:${profile.role}`}
      onProfileUpdated={handleProfileUpdated}
    />
  ) : (
    <p>У вас нет доступа к этому разделу.</p>
  )
  break
    default:
      pageContent = <p>Раздел пока недоступен.</p>
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <h1>STOCK MANAGER</h1>
          <p>Управление складом</p>
        </div>
        <nav className="sidebar-nav">

  {menuItems.map(item => (

    <button
      key={item}
      type="button"
      className={`nav-button ${
        activePage === item ? 'active' : ''
      }`}
      aria-current={
        activePage === item ? 'page' : undefined
      }
      onClick={() => openPage(item)}
    >

      <NavIcon name={item} />

      <span>{item}</span>

    </button>

  ))}

</nav>
        <div className="sidebar-footer">Система учёта расходных материалов</div>
      </aside>
      <div className="workspace">
        <header className="topbar">

  {/* Название текущего раздела */}

  <div className="topbar-location">
    <span>Рабочее пространство</span>
    <strong>{activePage}</strong>
  </div>


  {/* Профиль сотрудника и выход */}

  <div className="topbar-actions">

    <button
      type="button"
      className="topbar-profile"
      onClick={() => openPage('Личный кабинет')}
      title="Открыть личный кабинет"
    >

      {/* Аватар сотрудника */}

      {avatarUrl ? (
        <img
          className="topbar-avatar"
          src={avatarUrl}
          alt=""
        />
      ) : (
        <span className="topbar-avatar-placeholder">
          {profile.full_name?.trim().charAt(0).toUpperCase() || 'С'}
        </span>
      )}


      {/* Имя и должность */}

      <span className="topbar-profile-info">

        <span className="topbar-profile-name">
          {profile.full_name || 'Сотрудник'}
        </span>

        <span className="topbar-profile-role">
          {topbarRoleLabels[profile.role] || 'Сотрудник'}
        </span>

      </span>

    </button>


    {/* Разделительная линия */}

    <span
      className="topbar-divider"
      aria-hidden="true"
    />


    {/* Выход из аккаунта */}

    <button
      type="button"
      className="topbar-logout"
      onClick={handleLogout}
      title="Выйти из аккаунта"
      aria-label="Выйти из аккаунта"
    >
      <NavIcon name="Выход" />
    </button>

  </div>

</header>
        <main className="page-content">
          <h2>{activePage}</h2>
          <Suspense fallback={<div className="loading-screen">Загрузка раздела...</div>}>
            {pageContent}
          </Suspense>
        </main>
      </div>
    </div>
  )
}

export default App
