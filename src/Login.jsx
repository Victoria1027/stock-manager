import { useState } from 'react'
import { supabase } from './supabase'
import './Login.css'

function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [loading, setLoading] = useState(false)

  // Режим восстановления пароля
  const [resetMode, setResetMode] = useState(false)

  // Переключение между входом и восстановлением
  function switchMode() {
    setResetMode(value => !value)
    setPassword('')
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
        <h1>STOCK MANAGER</h1>

        <p>
          {resetMode
            ? 'Восстановление пароля'
            : 'Управление складом'}
        </p>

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

            <input
              id="login-password"
              type="password"
              value={password}
              onChange={event =>
                setPassword(event.target.value)
              }
              placeholder="Введите пароль"
              autoComplete="current-password"
              disabled={loading}
              required
            />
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