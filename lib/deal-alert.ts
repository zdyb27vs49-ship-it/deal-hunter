export type DealAlert = {
  title: string
  url?: string
  store?: string
  price?: number
  originalPrice?: number
  currency: string
  notes?: string
  /** Product photo shown above the alert. */
  imageUrl?: string
  /** Stock / availability text, e.g. 'Nur noch 3 auf Lager'. */
  stock?: string
}

type ValidationResult = { ok: true; alert: DealAlert } | { ok: false; errors: string[] }

const LIMITS = { title: 200, store: 100, notes: 1000, url: 2048 }

function optionalString(value: unknown, field: string, max: number, errors: string[]) {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string') {
    errors.push(`${field} must be a string`)
    return undefined
  }
  const trimmed = value.trim()
  if (trimmed.length > max) errors.push(`${field} must be at most ${max} characters`)
  return trimmed || undefined
}

function optionalPrice(value: unknown, field: string, errors: string[]) {
  if (value === undefined || value === null || value === '') return undefined
  const num = typeof value === 'string' ? Number(value) : value
  if (typeof num !== 'number' || !Number.isFinite(num) || num < 0 || num > 10_000_000) {
    errors.push(`${field} must be a non-negative number`)
    return undefined
  }
  return Math.round(num * 100) / 100
}

export function validateDealAlert(input: unknown): ValidationResult {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { ok: false, errors: ['Body must be a JSON object'] }
  }

  const body = input as Record<string, unknown>
  const errors: string[] = []

  const title = optionalString(body.title, 'title', LIMITS.title, errors)
  if (!title) errors.push('title is required')

  const url = optionalString(body.url, 'url', LIMITS.url, errors)
  if (url) {
    try {
      const parsed = new URL(url)
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        errors.push('url must use http or https')
      }
    } catch {
      errors.push('url must be a valid URL')
    }
  }

  const currencyRaw = optionalString(body.currency, 'currency', 3, errors) ?? 'USD'
  const currency = currencyRaw.toUpperCase()
  if (!/^[A-Z]{3}$/.test(currency)) errors.push('currency must be a 3-letter ISO code')

  const alert: DealAlert = {
    title: title ?? '',
    url,
    store: optionalString(body.store, 'store', LIMITS.store, errors),
    price: optionalPrice(body.price, 'price', errors),
    originalPrice: optionalPrice(body.originalPrice, 'originalPrice', errors),
    currency,
    notes: optionalString(body.notes, 'notes', LIMITS.notes, errors),
  }

  return errors.length > 0 ? { ok: false, errors } : { ok: true, alert }
}
