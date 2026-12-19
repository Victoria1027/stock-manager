import { useState } from 'react'
import { supabase } from './supabase'

const roleLabels = {
  owner: 'Владелец',
  art_director: 'Арт-директор',
  senior_admin: 'Старший администратор',
  admin: 'Администратор'
}

export function ProfileEditor({
  employee,
  onSaved,
  disabled = false
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [fullName, setFullName] = useState('')
  const [role, setRole] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')



  function openEditor() {
    setFullName(employee.full_name)
    setRole(employee.role)
    setError('')
    setSuccess('')
    setIsOpen(true)
  }

  async function handleSave(event) {
    event.preventDefault()

    if (saving || disabled) return

    const name = fullName.trim()

    setError('')
    setSuccess('')

    if (!name || name.length > 120) {
      setError('Введите корректное имя.')
      return
    }

    if (role !== employee.role) {
      const confirmed = window.confirm(
        `Изменить роль на «${roleLabels[role]}»?`
      )

      if (!confirmed) return
    }

    setSaving(true)

    try {
      const { error } = await supabase.rpc(
        'update_staff_profile',
        {
          p_employee_id: employee.id,
          p_full_name: name,
          p_role: role
        }
      )

      if (error) throw error

      onSaved({
        ...employee,
        full_name: name,
        role
      })

      setSuccess('Изменения сохранены.')
      setIsOpen(false)

    } catch (error) {
      setError(
        error.message ||
        'Не удалось сохранить изменения.'
      )
    } finally {
      setSaving(false)
    }
  }

  return (
  <div className={`staff-editor ${isOpen ? 'is-open' : ''}`}>

      {!isOpen ? (
        <button
        className="staff-button"
          type="button"
          disabled={disabled}
          onClick={openEditor}
        >
          Редактировать профиль
        </button>
      ) : (
        <form
  className="app-form staff-form"
  onSubmit={handleSave}
>
          <fieldset disabled={saving || disabled}>

            <label>
              Имя сотрудника
              <input
                type="text"
                value={fullName}
                maxLength={120}
                onChange={event =>
                  setFullName(event.target.value)
                }
                required
              />
            </label>

            <label>
              Роль сотрудника
              <select
                value={role}
                onChange={event =>
                  setRole(event.target.value)
                }
              >
                {Object.entries(roleLabels).map(
                  ([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  )
                )}
              </select>
            </label>

            <button type="submit"
              className="app-form-submit"
            >
              {saving
                ? 'Сохраняем...'
                : 'Сохранить изменения'}
            </button>

            <button
              type="button"
              className="staff-button"
              onClick={() => setIsOpen(false)}
            >
              Отмена
            </button>

          </fieldset>
        </form>
      )}

      {error && (
        <p className="error-message">{error}</p>
      )}

      {success && (
        <p className="success-message">{success}</p>
      )}

    </div>
  )
}

// Основной компонент личного кабинета
function Profile({
  profile,
  email,
  onLogout,
  onProfileUpdated,
  avatarUrl,
  avatarLoading,
  avatarError,
  onAvatarChanged
}) {
  const [newEmail, setNewEmail] = useState('')
  const [openForm, setOpenForm] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')


  function start(action) {
    setBusy(action)
    setError('')
    setSuccess('')
  }

function toggleForm(form) {
  if (busy) return

  setOpenForm(current =>
    current === form ? '' : form
  )

  setNewEmail('')
  setError('')
  setSuccess('')
}

async function changeAvatar(event) {
  const file = event.target.files?.[0]
  event.target.value = ''

  if (!file || busy || avatarLoading) return

  setError('')
  setSuccess('')

  const allowedTypes = [
    'image/jpeg',
    'image/png',
    'image/webp'
  ]

  if (!allowedTypes.includes(file.type)) {
    setError('Выберите изображение JPG, PNG или WebP.')
    return
  }

  if (file.size > 2 * 1024 * 1024) {
    setError('Размер фотографии не должен превышать 2 МБ.')
    return
  }

  start('avatar')

  try {
    const { error } = await supabase.storage
      .from('staff-avatars')
      .upload(`${profile.id}/avatar`, file, {
        upsert: true,
        contentType: file.type,
        cacheControl: '0'
      })

    if (error) throw error

    onAvatarChanged()

    setSuccess('Фотография успешно изменена.')

  } catch (error) {
    setError(
      error.message || 'Не удалось загрузить фотографию.'
    )
  } finally {
    setBusy('')
  }
}

async function deleteAvatar() {
  if (busy || avatarLoading || !avatarUrl) return

  const confirmed = window.confirm(
    'Удалить фотографию профиля?'
  )

  if (!confirmed) return

  start('deleteAvatar')

  try {
    const { data, error } = await supabase.storage
      .from('staff-avatars')
      .remove([`${profile.id}/avatar`])

    if (error) throw error

    if (!data?.length) {
      throw new Error('Не удалось подтвердить удаление фотографии.')
    }

   onAvatarChanged()

    setSuccess('Фотография успешно удалена.')

  } catch (error) {
    setError(
      error.message || 'Не удалось удалить фотографию.'
    )
  } finally {
    setBusy('')
  }
}

  async function changeEmail(event) {
    event.preventDefault()
    if (busy) return
    const next = newEmail.trim()
    if (!next || next.toLowerCase() === email?.toLowerCase()) {
      setError('Укажите новый адрес электронной почты.')
      setSuccess('')
      return
    }
    start('email')
    try {
      const { data, error } = await supabase.auth.updateUser(
        { email: next },
        { emailRedirectTo: `${window.location.origin}/` }
      )
      if (error) throw error
      setNewEmail('')
      setOpenForm('')
      setSuccess(data.user?.email === next
        ? 'Электронная почта изменена.'
        : 'Запрос на смену почты принят. Подтвердите изменение по ссылкам в письмах. До подтверждения используйте прежний адрес.')
    } catch (error) {
      setError(error.message || 'Не удалось изменить почту.')
    } finally {
      setBusy('')
    }
  }

async function resetPassword() {
  if (busy || !email) return

  start('password')

  try {
    const { error } =
      await supabase.auth.resetPasswordForEmail(
        email,
        {
          redirectTo: `${window.location.origin}/set-password`
        }
      )

    if (error) throw error

    setOpenForm('')
    setSuccess(
      'Запрос на восстановление пароля принят. Проверьте электронную почту.'
    )

  } catch (error) {
    setError(
      error.message ||
      'Не удалось отправить ссылку.'
    )
  } finally {
    setBusy('')
  }
}

  return (
  <section className="profile-page staff-page">

    <div className="staff-panel">

      <div className="profile-identity">

        {avatarLoading ? (
          <div className="profile-photo-placeholder">
            ...
          </div>
        ) : avatarUrl ? (
          <img
            className="profile-photo"
            src={avatarUrl}
            alt="Аватар сотрудника"
          />
        ) : (
          <div className="profile-photo-placeholder">
            {profile.full_name?.trim()
              .charAt(0).toUpperCase() || 'С'}
          </div>
        )}

        <div className="profile-identity-text">
          <h3>{profile.full_name}</h3>
          <p>
            {roleLabels[profile.role]
              || 'Неизвестная роль'}
          </p>
        </div>

      </div>

      <div className="profile-photo-actions">

        <label className={
          `staff-button staff-upload ${
            busy || avatarLoading ? 'is-disabled' : ''
          }`
        }>
          {busy === 'avatar'
            ? 'Загружаем...'
            : 'Изменить фотографию'}

          <input
            id="avatar-file"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={changeAvatar}
            disabled={!!busy || avatarLoading}
          />
        </label>

        {avatarUrl && (
          <button
            type="button"
            className="staff-button staff-button-danger"
            onClick={deleteAvatar}
            disabled={!!busy || avatarLoading}
          >
            {busy === 'deleteAvatar'
              ? 'Удаляем...'
              : 'Удалить фотографию'}
          </button>
        )}

      </div>

      {avatarError && (
        <p className="error-message">{avatarError}</p>
      )}

      {profile.role === 'owner' && (
        <ProfileEditor
          employee={profile}
          onSaved={onProfileUpdated}
          disabled={!!busy || avatarLoading}
        />
      )}

    </div>

    <div className="staff-panel">

      <h3>Электронная почта</h3>

      <div className="profile-email">
        <span>Текущий адрес</span>
        <strong>{email || 'Не указан'}</strong>
      </div>

      <button
        type="button"
        className="staff-button"
        disabled={!!busy}
        aria-expanded={openForm === 'email'}
        onClick={() => toggleForm('email')}
      >
        {openForm === 'email'
          ? 'Закрыть форму'
          : 'Изменить почту'}
      </button>

      {openForm === 'email' && (
        <form
          className="app-form staff-form"
          onSubmit={changeEmail}
        >
          <fieldset disabled={!!busy}>

            <label htmlFor="profile-email">
              Новая почта
            </label>

            <input
              id="profile-email"
              type="email"
              autoComplete="email"
              value={newEmail}
              onChange={event =>
                setNewEmail(event.target.value)
              }
              required
            />

            <button
              type="submit"
              className="app-form-submit"
            >
              {busy === 'email'
                ? 'Отправляем...'
                : 'Подтвердить изменение'}
            </button>

          </fieldset>
        </form>
      )}

    </div>

    <div className="staff-panel">

      <h3>Безопасность аккаунта</h3>

      <button
        type="button"
        className="staff-button"
        disabled={!!busy}
        aria-expanded={openForm === 'password'}
        onClick={() => toggleForm('password')}
      >
        {openForm === 'password'
          ? 'Закрыть форму'
          : 'Восстановить пароль'}
      </button>

      {openForm === 'password' && (
        <div className="profile-reset-form">

          <p>
            На почту {email} будет отправлена
            ссылка для установки нового пароля.
          </p>

          <button
            type="button"
            className="app-form-submit"
            disabled={!!busy || !email}
            onClick={resetPassword}
          >
            {busy === 'password'
              ? 'Отправляем...'
              : 'Отправить ссылку'}
          </button>

        </div>
      )}

      <button
        type="button"
        className="staff-button staff-button-danger"
        disabled={!!busy}
        onClick={onLogout}
      >
        Выйти из аккаунта
      </button>

    </div>

    {error && (
      <p className="error-message" role="alert">
        {error}
      </p>
    )}

    {success && (
      <p className="success-message" role="status">
        {success}
      </p>
    )}

  </section>
)
}

export default Profile
