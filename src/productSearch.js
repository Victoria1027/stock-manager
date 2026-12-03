function normalizeText(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .trim()
}

export function matchesProduct(product, search) {
  const text = normalizeText(
    [
      product.name,
      product.brand,
      product.variant
    ].filter(Boolean).join(' ')
  )

  const words = normalizeText(search)
    .split(/\s+/)
    .filter(Boolean)

  return words.every(word => text.includes(word))
}