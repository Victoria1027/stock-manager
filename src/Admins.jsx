
import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { ProfileEditor } from './Profile.jsx'

const roleLabels = {
  owner: 'Владелец',
  art_director: 'Арт-директор',
  senior_admin: 'Старший администратор',
  admin: 'Администратор'
}

function Admins({ onProfileUpdated }) {
  const [employees, setEmployees] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [hasAccess, setHasAccess] = useState(true)
  const [myUserId, setMyUserId] = useState('')
const [deletingEmployeeId, setDeletingEmployeeId] = useState('')
const [deleteError, setDeleteError] = useState('')
const [deleteSuccess, setDeleteSuccess] = useState('')
const [deactivatingEmployeeId, setDeactivatingEmployeeId] = useState('')
const [deactivateError, setDeactivateError] = useState('')
const [deactivateSuccess, setDeactivateSuccess] = useState('')
  const [myRole, setMyRole] = useState('')
  const [showInvite, setShowInvite] = useState(false)

  // Данные формы приглашения
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('admin')
  const [inviteLoading, setInviteLoading] = useState(false)
  const [inviteError, setInviteError] = useState('')
  const [inviteSuccess, setInviteSuccess] = useState('')


  useEffect(() => {
    let cancelled = false

    async function loadEmployees() {
      setLoading(true)
      setError('')

      // 1. Получаем текущего пользователя
      const { data: userData, error: userError } =
        await supabase.auth.getUser()

      if (userError || !userData.user) {
        if (!cancelled) {
          setError('Не удалось определить пользователя.')
          setLoading(false)
        }
        return
      }

      // Сохраняем ID текущего пользователя
      if (!cancelled) {
        setMyUserId(userData.user.id)
      }

      // 2. Получаем профиль и роль текущего пользователя
      const { data: myProfile, error: profileError } =
        await supabase
          .from('profiles')
          .select('role, is_active')
          .eq('id', userData.user.id)
          .maybeSingle()

      if (profileError || !myProfile) {
        if (!cancelled) {
          setError('Не удалось загрузить профиль.')
          setLoading(false)
        }
        return
      }

      // 3. Проверяем доступ к разделу
      const allowedRoles = [
        'owner',
        'art_director',
        'senior_admin'
      ]

      if (
        !myProfile.is_active ||
        !allowedRoles.includes(myProfile.role)
      ) {
        if (!cancelled) {
          setHasAccess(false)
          setLoading(false)
        }
        return
      }

      // Сохраняем роль текущего пользователя
      if (!cancelled) {
        setMyRole(myProfile.role)
      }

      // 4. Загружаем список сотрудников
      const { data, error: employeesError } =
        await supabase
          .from('profiles')
          .select('id, full_name, role, is_active, created_at')
          .order('created_at', { ascending: true })

      if (!cancelled) {
        if (employeesError) {
          setError('Не удалось загрузить список сотрудников.')
        } else {
          setEmployees(data || [])
        }

        setLoading(false)
      }
    }

    // Запускаем загрузку сотрудников
    loadEmployees()

    // Очищаем эффект при уходе со страницы
    return () => {
      cancelled = true
    }
  }, [])

  // Определяем, какие роли можно пригласить
  const availableRoles = {
    owner: [
      { value: 'admin', label: 'Администратор' },
      { value: 'senior_admin', label: 'Старший администратор' },
      { value: 'art_director', label: 'Арт-директор' }
    ],
    art_director: [
      { value: 'admin', label: 'Администратор' },
      { value: 'senior_admin', label: 'Старший администратор' }
    ],
    senior_admin: [
      { value: 'admin', label: 'Администратор' }
    ]
  }

  const roleOptions = availableRoles[myRole] || []
const manageableRoles = {
  owner: ['admin', 'senior_admin', 'art_director'],
  art_director: ['admin', 'senior_admin'],
  senior_admin: ['admin'],
  admin: []
}

function canManageEmployee(employee) {
  return (
    employee.id !== myUserId &&
    manageableRoles[myRole]?.includes(employee.role)
  )
}

  // Отправляем приглашение
  async function handleInvite(event) {
    event.preventDefault()

    setInviteError('')
    setInviteSuccess('')
    setInviteLoading(true)

    try {
      const { data, error: functionError } =
        await supabase.functions.invoke('invite-staff', {
          body: {
            full_name: fullName,
            email: email,
            role
          }
        })

      if (functionError) {
        let message = functionError.message

        // Пытаемся получить подробную ошибку от сервера
        try {
          const response = functionError.context
          const responseData = await response.json()

          if (responseData.error) {
            message = responseData.error
          }
        } catch {
          // Если подробности получить не удалось,
          // оставляем стандартное сообщение
        }

        setInviteError(message)
        return
      }

      if (!data?.success) {
        setInviteError(
          data?.error || 'Не удалось отправить приглашение.'
        )
        return
      }

      setInviteSuccess('Приглашение сотруднику отправлено!')

      // Очищаем поля формы
      setFullName('')
      setEmail('')
      setRole('admin')

      // Обновляем список сотрудников
      const { data: updatedEmployees, error: reloadError } =
        await supabase
          .from('profiles')
          .select('id, full_name, role, is_active, created_at')
          .order('created_at', { ascending: true })

      if (reloadError) {
        setInviteError(
          'Приглашение отправлено, но список сотрудников не обновился.'
        )
      } else {
        setEmployees(updatedEmployees || [])
      }
    } catch {
      setInviteError('Произошла непредвиденная ошибка.')
    } finally {
      setInviteLoading(false)
    }
  }

function handleEmployeeUpdated(updated) {
  setEmployees(current =>
    current.map(employee =>
      employee.id === updated.id
        ? updated
        : employee
    )
  )

  onProfileUpdated?.(updated)
}

async function handleEmployeeAction(employee, action) {
  if (!canManageEmployee(employee) || deletingEmployeeId || deactivatingEmployeeId) return
  const deleting = action === 'delete'
  const confirmed = window.confirm(deleting
    ? `Полностью удалить сотрудника «${employee.full_name}»? Действие необратимо.${myRole !== 'owner' ? ' При наличии истории удаление запрещено.' : ''}`
    : `Деактивировать сотрудника «${employee.full_name}»? История сохранится.`)
  if (!confirmed) return

  setDeleteError('')
  setDeleteSuccess('')
  setDeactivateError('')
  setDeactivateSuccess('')
  const setActionError = deleting ? setDeleteError : setDeactivateError
  const setActionSuccess = deleting ? setDeleteSuccess : setDeactivateSuccess
  const setBusy = deleting ? setDeletingEmployeeId : setDeactivatingEmployeeId
  setBusy(employee.id)

  try {
    const { data, error: functionError } = await supabase.functions.invoke(
      deleting ? 'hyper-service' : 'Deactivate-staff',
      { body: { employee_id: employee.id } }
    )
    if (functionError) {
      let message = functionError.message
      try {
        const responseData = await functionError.context.json()
        message = responseData.error || message
      } catch {
        // Сохраняем исходное сообщение.
      }
      setActionError(message)
      return
    }
    if (!data?.success) {
      setActionError(data?.error || 'Не удалось выполнить операцию.')
      return
    }
    setEmployees((current) => deleting
      ? current.filter((item) => item.id !== employee.id)
      : current.map((item) => item.id === employee.id ? { ...item, is_active: false } : item))
    setActionSuccess(data.message || (deleting ? 'Сотрудник удалён.' : 'Сотрудник деактивирован.'))
  } catch {
    setActionError('Произошла непредвиденная ошибка.')
  } finally {
    setBusy('')
  }
}

  // Пока загружаем данные
  if (loading) {
    return <div>Загружаем сотрудников...</div>
  }

  // Если нет доступа
  if (!hasAccess) {
    return <div>У вас нет доступа к этому разделу.</div>
  }

  // Если не удалось загрузить данные
  if (error) {
    return <div>{error}</div>
  }

  return (
  <div className="admins-page staff-page">

    <section className="staff-panel">

      <div className="staff-heading">
        <h3>Сотрудники</h3>

        <button
          type="button"
          className="staff-button staff-button-primary"
          aria-expanded={showInvite}
          disabled={inviteLoading}
          onClick={() => setShowInvite(current => !current)}
        >
          {showInvite
            ? 'Закрыть форму'
            : '+ Добавить сотрудника'}
        </button>
      </div>

      {showInvite && (
        <form
          className="app-form staff-form"
          onSubmit={handleInvite}
        >
          <fieldset disabled={
            Boolean(
              inviteLoading ||
              deletingEmployeeId ||
              deactivatingEmployeeId
            )
          }>

            <label>
              Имя сотрудника
              <input
                type="text"
                value={fullName}
                onChange={event =>
                  setFullName(event.target.value)
                }
                placeholder="Введите имя"
                required
              />
            </label>

            <label>
              Электронная почта
              <input
                type="email"
                value={email}
                onChange={event =>
                  setEmail(event.target.value)
                }
                placeholder="example@mail.com"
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
                required
              >
                {roleOptions.map(option => (
                  <option
                    key={option.value}
                    value={option.value}
                  >
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="submit"
              className="app-form-submit"
            >
              {inviteLoading
                ? 'Отправляем приглашение...'
                : 'Отправить приглашение'}
            </button>

          </fieldset>
        </form>
      )}

      {inviteError && (
        <p className="error-message">{inviteError}</p>
      )}

      {inviteSuccess && (
        <p className="success-message">{inviteSuccess}</p>
      )}

      <div className="employees-list">
        {employees.length === 0 && (
          <p>Сотрудники пока не добавлены.</p>
        )}

        {employees.map(employee => (
          <div
            className="employee-card"
            key={employee.id}
          >

            <div className="employee-identity">

              <div className="employee-avatar">
                {employee.full_name?.trim()
                  .charAt(0).toUpperCase() || 'С'}
              </div>

              <div>
                <strong>{employee.full_name}</strong>

                <p>
                  {roleLabels[employee.role]
                    || 'Неизвестная роль'}
                </p>
              </div>

            </div>

            <span className={
              `employee-status ${
                employee.is_active
                  ? 'is-active'
                  : 'is-inactive'
              }`
            }>
              {employee.is_active
                ? 'Активен'
                : 'Неактивен'}
            </span>

            <div className="employee-actions">

              {myRole === 'owner' && (
                <ProfileEditor
                  employee={employee}
                  onSaved={handleEmployeeUpdated}
                  disabled={Boolean(
                    inviteLoading ||
                    deletingEmployeeId ||
                    deactivatingEmployeeId
                  )}
                />
              )}

              {canManageEmployee(employee) &&
                employee.is_active && (
                  <button
                    type="button"
                    className="staff-button"
                    onClick={() =>
                      handleEmployeeAction(
                        employee, 'deactivate'
                      )
                    }
                    disabled={Boolean(
                      deletingEmployeeId ||
                      deactivatingEmployeeId ||
                      inviteLoading
                    )}
                  >
                    {deactivatingEmployeeId === employee.id
                      ? 'Деактивируем...'
                      : 'Деактивировать'}
                  </button>
                )}

              {canManageEmployee(employee) && (
                <button
                  type="button"
                  className="staff-button staff-button-danger"
                  onClick={() =>
                    handleEmployeeAction(employee, 'delete')
                  }
                  disabled={Boolean(
                    deletingEmployeeId ||
                    deactivatingEmployeeId ||
                    inviteLoading
                  )}
                >
                  {deletingEmployeeId === employee.id
                    ? 'Удаляем...'
                    : 'Удалить'}
                </button>
              )}

            </div>
          </div>
        ))}
      </div>

      {deactivateError && (
        <p className="error-message">{deactivateError}</p>
      )}

      {deactivateSuccess && (
        <p className="success-message">{deactivateSuccess}</p>
      )}

      {deleteError && (
        <p className="error-message">{deleteError}</p>
      )}

      {deleteSuccess && (
        <p className="success-message">{deleteSuccess}</p>
      )}

    </section>
  </div>
)
}

export default Admins
