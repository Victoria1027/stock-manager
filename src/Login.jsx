import { useState } from 'react'
import { supabase } from './supabase'
import './Login.css'

function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [loading, setLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

  // Режим восстановления пароля
  const [resetMode, setResetMode] = useState(false)

  // Переключение между входом и восстановлением
  function switchMode() {
    setResetMode(value => !value)
    setPassword('')
    setShowPassword(false)
    setError('')
    setSuccess('')
  }

  // Функция входа
  async function handleLogin(event) {
    event.preventDefault()

    setError('')
    setSuccess('')
    setLoading(true)

    try {
      const { error } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password
        })

      if (error) throw error

    } catch (error) {
      setError(
        error.code === 'invalid_credentials'
          ? 'Неверная почта или пароль.'
          : 'Не удалось войти. Попробуй ещё раз.'
      )

    } finally {
      setLoading(false)
    }
  }

  // Восстановление пароля
  async function handleResetPassword(event) {
    event.preventDefault()

    setError('')
    setSuccess('')
    setLoading(true)

    try {
      const { error } =
        await supabase.auth.resetPasswordForEmail(
          email.trim(),
          {
            redirectTo:
              `${window.location.origin}/set-password`
          }
        )

      if (error) throw error

      setSuccess(
        'Если аккаунт существует, на указанную почту будет отправлена ссылка для восстановления пароля.'
      )

    } catch {
      setError(
        'Не удалось отправить запрос. Попробуй позже.'
      )

    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-page">
      <form
        className="login-card"
        onSubmit={
          resetMode
            ? handleResetPassword
            : handleLogin
        }
      >
        <header className="login-brand">
  <h1>STOCK MANAGER</h1>
  <p>Управление складом</p>
</header>

<h2 className="login-form-title">
  {resetMode
    ? 'Восстановление пароля'
    : 'Вход в аккаунт'}
</h2>
        {resetMode && (
          <p className="login-reset-description">
            Введи электронную почту,
            привязанную к аккаунту.
          </p>
        )}

        <label htmlFor="login-email">
          Электронная почта
        </label>

        <input
          id="login-email"
          type="email"
          value={email}
          onChange={event => {
            setEmail(event.target.value)
            setError('')
            setSuccess('')
          }}
          placeholder="Введите почту"
          autoComplete="email"
          disabled={loading}
          required
        />

        {!resetMode && (
          <>
            <label htmlFor="login-password">
              Пароль
            </label>

            <div className="login-password-field">
  <input
    id="login-password"
    type={showPassword ? 'text' : 'password'}
    value={password}
    onChange={event =>
      setPassword(event.target.value)
    }
    placeholder="Введите пароль"
    autoComplete="current-password"
    disabled={loading}
    required
  />

  <button
    type="button"
    className="login-password-toggle"
    aria-controls="login-password"
    disabled={loading}
    onClick={() =>
      setShowPassword(current => !current)
    }
  >
    {showPassword ? 'Скрыть' : 'Показать'}
  </button>
</div>
          </>
        )}

        {error && (
          <div className="login-error" role="alert">
            {error}
          </div>
        )}

        {success && (
          <div className="login-success" role="status">
            {success}
          </div>
        )}

        <button type="submit" disabled={loading}>
          {loading
            ? resetMode
              ? 'Отправляем...'
              : 'Входим...'
            : resetMode
              ? 'Отправить ссылку'
              : 'Войти'}
        </button>

        <button
          type="button"
          className="login-reset-button"
          onClick={switchMode}
          disabled={loading}
        >
          {resetMode
            ? 'Вернуться ко входу'
            : 'Забыли пароль?'}
        </button>
      </form>
    </div>
  )
}

export default Login