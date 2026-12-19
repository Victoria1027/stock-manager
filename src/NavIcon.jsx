// Иконки навигации STOCK MANAGER

const iconPaths = {

'Выход':
  'M10 3H4v18h6 M10 12h11 M17 8l4 4-4 4',

  'Обзор':
    'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',

  'Склад и остатки':
    'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10 M7.5 4.5l9 5',

  'Поступления':
    'M3 4h18v5H3z M5 9v12h14V9 M12 12v6 M9 15h6',

  'Складские операции':
    'M3 7h18 M17 3l4 4-4 4 M21 17H3 M7 13l-4 4 4 4',

  'Продажи':
    'M4 7h16l1 14H3L4 7z M8 9V6a4 4 0 0 1 8 0v3',

  'Аналитика':
    'M3 3v18h18 M8 16v-5 M13 16V7 M18 16V4',

  'Инвентаризация':
    'M9 4H5v18h14V4h-4 M9 2h6v5H9z M8 14l3 3 5-6',

  'Администраторы':
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M22 21v-2a4 4 0 0 0-3-4 M16 3a4 4 0 0 1 0 8'

}


// Компонент отображения иконки

function NavIcon({ name }) {

  if (!iconPaths[name]) return null

  return (
    <svg
      className="nav-icon"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={iconPaths[name]} />
    </svg>
  )
}

export default NavIcon