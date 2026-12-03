import { useId, useState } from 'react'
import { matchesProduct } from './productSearch'

function ProductAutocomplete({
  products,
  value,
  onChange,
  id,
  mode = 'select',
  filterText = '',
  onFilterChange
}) {
  const generatedId = useId()
  const inputId = id || generatedId
  const listId = `${inputId}-suggestions`

  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)

  const isFilter = mode === 'filter'

  function getProductName(product, separator = ' — ') {
    return [
      product.name,
      product.brand,
      product.variant
    ].filter(Boolean).join(separator)
  }

  const selectedProduct = products.find(
    product => product.id === value
  )

  const selectedName = selectedProduct
    ? getProductName(selectedProduct)
    : ''

  const searchQuery = isFilter ? filterText : query

  const filteredProducts = products.filter(
    product => matchesProduct(product, searchQuery)
  )

  function openSearch() {
    if (!isFilter) setQuery('')
    setOpen(true)
    setActiveIndex(-1)
  }

  function selectProduct(product) {
    if (isFilter) {
      onFilterChange(getProductName(product, ' '))
    } else {
      onChange(product.id)
      setQuery('')
    }

    setOpen(false)
    setActiveIndex(-1)
  }

  function handleInputChange(event) {
    const text = event.target.value

    if (isFilter) {
      onFilterChange(text)
    } else {
      setQuery(text)

      if (value) onChange('')
    }

    setActiveIndex(-1)
    setOpen(true)
  }

  function handleKeyDown(event) {
    if (event.key === 'Escape') {
      setOpen(false)
      return
    }

    if (!open) {
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        openSearch()
      }
      return
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex(index =>
        Math.min(index + 1, filteredProducts.length - 1)
      )
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex(index =>
        Math.max(index - 1, 0)
      )
    }

    if (event.key === 'Enter') {
      event.preventDefault()

      const product =
        filteredProducts[Math.max(activeIndex, 0)]

      if (product) selectProduct(product)
    }
  }

  return (
    <div className="product-autocomplete">
      <input
        id={inputId}
        className="product-search"
        type="text"
        role="combobox"
        autoComplete="off"
        aria-label="Поиск товара"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={
          open && filteredProducts[activeIndex]
            ? `${listId}-${activeIndex}`
            : undefined
        }
        placeholder="Найти товар..."
        value={
          isFilter
            ? filterText
            : open
              ? query
              : selectedName
        }
        onFocus={openSearch}
        onClick={() => {
          if (!open) openSearch()
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={handleKeyDown}
        onChange={handleInputChange}
      />

      {open && (
        <div
          id={listId}
          className="product-suggestions"
          role="listbox"
        >
          {filteredProducts.length === 0 ? (
            <div className="product-no-results">
              Товары не найдены
            </div>
          ) : (
            filteredProducts.map((product, index) => (
              <div
                id={`${listId}-${index}`}
                key={product.id}
                role="option"
                aria-selected={
                  isFilter
                    ? filterText === getProductName(product, ' ')
                    : product.id === value
                }
                className={
                  `product-suggestion ${
                    index === activeIndex
                      ? 'highlighted'
                      : ''
                  }`
                }
                onMouseDown={event =>
                  event.preventDefault()
                }
                onClick={() => selectProduct(product)}
              >
                <span>{getProductName(product)}</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}

export default ProductAutocomplete