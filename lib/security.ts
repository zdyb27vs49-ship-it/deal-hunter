import 'server-only'

import { createHash, timingSafeEqual } from 'node:crypto'

export function isValidApiKey(provided: string | null | undefined) {
  const expected = process.env.DEAL_ALERT_API_KEY
  if (!expected || !provided) return false

  // Hash both sides so the comparison is constant-time regardless of length.
  const a = createHash('sha256').update(provided).digest()
  const b = createHash('sha256').update(expected).digest()
  return timingSafeEqual(a, b)
}

export function extractBearerToken(header: string | null) {
  if (!header) return null
  const match = header.match(/^Bearer\s+(.+)$/i)
  return match ? match[1].trim() : null
}

const WINDOW_MS = 60_000
const MAX_REQUESTS = 20
const buckets = new Map<string, { count: number; resetAt: number }>()

// Best-effort, per-instance limiter. Use Upstash Redis for a shared limit across instances.
export function rateLimit(key: string) {
  const now = Date.now()
  const bucket = buckets.get(key)

  if (!bucket || bucket.resetAt <= now) {
    if (buckets.size > 5_000) buckets.clear()
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS })
    return { allowed: true, retryAfter: 0 }
  }

  bucket.count += 1
  if (bucket.count > MAX_REQUESTS) {
    return { allowed: false, retryAfter: Math.ceil((bucket.resetAt - now) / 1000) }
  }
  return { allowed: true, retryAfter: 0 }
}

export function clientIp(headers: Headers) {
  return headers.get('x-forwarded-for')?.split(',')[0]?.trim() || headers.get('x-real-ip') || 'unknown'
}
