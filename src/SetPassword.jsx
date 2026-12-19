import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import './Login.css'

function SetPassword() {
  const [session, setSession] = useState(null)
  const [checking, setChecking] = useState(true)
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  // Проверяем, удалось ли Supabase восстановить сессию
  // после перехода по ссылке из приглашения
  useEffect(() => {
    let mounted = true

    async function checkSession() {
      const { data, error } = await supabase.auth.getSession()

      if (!mounted) return

      if (error || !data.session) {
        setError(
          'Ссылка приглашения недействительна или устарела. Попросите владельца отправить новое приглашение.'
        )
      } else {
        setSession(data.session)
      }

      setChecking(false)
    }

    checkSession()

    return () => {
      mounted = false
    }
  }, [])

  // Сохраняем новый пароль
  async function handleSubmit(event) {
    event.preventDefault()
    setError('')

    if (!session) {
      setError('Сессия не найдена. Откройте ссылку из приглашения ещё раз.')
      return
    }

    if (password.length < 8) {
      setError('Пароль должен содержать не менее 8 символов.')
      return
    }

    if (password !== confirmPassword) {
      setError('Введённые пароли не совпадают.')
      return
    }

    setLoading(true)

    const { error } = await supabase.auth.updateUser({
      password: password
    })

    if (error) {
      setError(error.message)
      setLoading(false)
      return
    }

    // Пароль сохранён — переходим на главную страницу
    window.location.replace('/')
  }

  if (checking) {
    return (
      <div className="login-page">
        <div className="login-card">
          <h1>STOCK MANAGER</h1>
          <p>Проверяем приглашение...</p>
        </div>
      </div>
    )
  }

  if (!session) {
    return (
      <div className="login-page">
        <div className="login-card">
          <h1>STOCK MANAGER</h1>
          <p>Не удалось подтвердить приглашение.</p>

          {error && <div className="login-error">{error}</div>}

          <button
            type="button"
            onClick={() => window.location.replace('/')}
          >
            Перейти ко входу
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={handleSubmit}>
        <header className="login-brand">
  <h1>STOCK MANAGER</h1>
  <p>Управление складом</p>
</header>

<h2 className="login-form-title">
  Установка пароля
</h2>

<p className="login-reset-description">
  Придумайте пароль длиной не менее 8 символов.
</p>

        <label htmlFor="new-password">
  Новый пароль
</label>

<div className="login-password-field">
  <input
    id="new-password"
    type={showPassword ? 'text' : 'password'}
    value={password}
    onChange={event =>
      setPassword(event.target.value)
    }
    placeholder="Придумайте пароль"
    autoComplete="new-password"
    disabled={loading}
    required
  />

  <button
    type="button"
    className="login-password-toggle"
    aria-controls="new-password"
    disabled={loading}
    onClick={() =>
      setShowPassword(current => !current)
    }
  >
    {showPassword ? 'Скрыть' : 'Показать'}
  </button>
</div>

<label htmlFor="confirm-password">
  Повторите пароль
</label>

<div className="login-password-field">
  <input
    id="confirm-password"
    type={showConfirmPassword ? 'text' : 'password'}
    value={confirmPassword}
    onChange={event =>
      setConfirmPassword(event.target.value)
    }
    placeholder="Введите пароль ещё раз"
    autoComplete="new-password"
    disabled={loading}
    required
  />

  <button
    type="button"
    className="login-password-toggle"
    aria-controls="confirm-password"
    disabled={loading}
    onClick={() =>
      setShowConfirmPassword(current => !current)
    }
  >
    {showConfirmPassword ? 'Скрыть' : 'Показать'}
  </button>
</div>

        {error && <div className="login-error">{error}</div>}

        <button type="submit" disabled={loading}>
          {loading ? 'Сохраняем...' : 'Сохранить пароль'}
        </button>
      </form>
    </div>
  )
}

export default SetPassword