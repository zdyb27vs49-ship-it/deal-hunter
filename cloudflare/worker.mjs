import { neon } from '@neondatabase/serverless'
import { dispatchWorkflow } from './dispatch.mjs'

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
const MAX_BODY_BYTES = 16 * 1024
const rateBuckets = new Map()

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS, ...extraHeaders } })
}

function bearer(request) {
  const authorization = request.headers.get('authorization')
  const match = authorization?.match(/^Bearer\s+(.+)$/i)
  return match?.[1]?.trim() || request.headers.get('x-api-key')?.trim() || null
}

async function equalSecret(actual, expected) {
  if (!actual || !expected) return false
  const encode = (value) => new TextEncoder().encode(value)
  const [a, b] = await Promise.all([actual, expected].map(async (value) =>
    new Uint8Array(await crypto.subtle.digest('SHA-256', encode(value))),
  ))
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}

async function authorized(request, env) {
  return equalSecret(bearer(request), env.DEAL_ALERT_API_KEY)
}

function limited(request, key) {
  const ip = request.headers.get('cf-connecting-ip') || 'unknown'
  const now = Date.now()
  const bucketKey = `${key}:${ip}`
  const bucket = rateBuckets.get(bucketKey)
  if (!bucket || bucket.resetAt <= now) {
    if (rateBuckets.size > 5_000) rateBuckets.clear()
    rateBuckets.set(bucketKey, { count: 1, resetAt: now + 60_000 })
    return false
  }
  bucket.count++
  return bucket.count > 20
}

function optionalString(value, field, max, errors) {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string') {
    errors.push(`${field} must be a string`)
    return undefined
  }
  const trimmed = value.trim()
  if (trimmed.length > max) errors.push(`${field} must be at most ${max} characters`)
  return trimmed || undefined
}

function optionalPrice(value, field, errors) {
  if (value === undefined || value === null || value === '') return undefined
  const number = typeof value === 'string' ? Number(value) : value
  if (typeof number !== 'number' || !Number.isFinite(number) || number < 0 || number > 10_000_000) {
    errors.push(`${field} must be a non-negative number`)
    return undefined
  }
  return Math.round(number * 100) / 100
}

function validateAlert(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { errors: ['Body must be a JSON object'] }
  const errors = []
  const title = optionalString(input.title, 'title', 200, errors)
  if (!title) errors.push('title is required')
  const url = optionalString(input.url, 'url', 2048, errors)
  if (url) {
    try {
      const parsed = new URL(url)
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') errors.push('url must use http or https')
    } catch { errors.push('url must be a valid URL') }
  }
  const currency = (optionalString(input.currency, 'currency', 3, errors) ?? 'USD').toUpperCase()
  if (!/^[A-Z]{3}$/.test(currency)) errors.push('currency must be a 3-letter ISO code')
  const alert = {
    title: title ?? '', url,
    store: optionalString(input.store, 'store', 100, errors),
    price: optionalPrice(input.price, 'price', errors),
    originalPrice: optionalPrice(input.originalPrice, 'originalPrice', errors),
    currency,
    notes: optionalString(input.notes, 'notes', 1000, errors),
  }
  return errors.length ? { errors } : { alert }
}

function escapeHtml(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function formatMoney(amount, currency) {
  try { return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount) }
  catch { return `${amount.toFixed(2)} ${currency}` }
}

function formatMessage(alert) {
  const lines = [`<b>🔥 ${escapeHtml(alert.title)}</b>`]
  if (alert.store) lines.push(`🏬 ${escapeHtml(alert.store)}`)
  if (alert.price !== undefined) {
    let price = `💰 <b>${escapeHtml(formatMoney(alert.price, alert.currency))}</b>`
    if (alert.originalPrice !== undefined && alert.originalPrice > alert.price) {
      const discount = Math.round((1 - alert.price / alert.originalPrice) * 100)
      price += ` <s>${escapeHtml(formatMoney(alert.originalPrice, alert.currency))}</s> (−${discount}%)`
    }
    lines.push(price)
  }
  if (alert.notes) lines.push('', escapeHtml(alert.notes))
  if (alert.url) lines.push('', `<a href="${escapeHtml(alert.url)}">View deal</a>`)
  return lines.join('\n')
}

async function sendAlert(alert, env, fetcher = fetch) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return { ok: false, reason: 'not_configured' }
  try {
    const response = await fetcher(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: env.TELEGRAM_CHAT_ID,
        text: formatMessage(alert),
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: !alert.url },
      }),
      signal: AbortSignal.timeout(10_000),
    })
    const data = await response.json().catch(() => null)
    if (!response.ok || !data?.ok || !data.result) return { ok: false, reason: 'telegram_error' }
    return { ok: true, messageId: data.result.message_id }
  } catch { return { ok: false, reason: 'network_error' } }
}

async function postAlert(request, env) {
  if (limited(request, 'alerts')) return json({ ok: false, error: 'Too many requests' }, 429, { 'Retry-After': '60' })
  if (!env.DEAL_ALERT_API_KEY) return json({ ok: false, error: 'Service not configured' }, 503)
  if (!(await authorized(request, env))) return json({ ok: false, error: 'Unauthorized' }, 401, { 'WWW-Authenticate': 'Bearer' })
  if (!request.headers.get('content-type')?.includes('application/json')) return json({ ok: false, error: 'Content-Type must be application/json' }, 415)
  const raw = await request.text()
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) return json({ ok: false, error: 'Payload too large' }, 413)
  let payload
  try { payload = JSON.parse(raw) } catch { return json({ ok: false, error: 'Invalid JSON' }, 400) }
  const validation = validateAlert(payload)
  if (validation.errors) return json({ ok: false, error: 'Validation failed', details: validation.errors }, 422)
  const result = await sendAlert(validation.alert, env)
  if (!result.ok) return json({ ok: false, error: result.reason === 'not_configured' ? 'Service not configured' : 'Failed to deliver alert' }, result.reason === 'not_configured' ? 503 : 502)
  return json({ ok: true, messageId: result.messageId })
}

async function getReports(request, env) {
  if (!(await authorized(request, env))) return json({ ok: false, error: 'Unauthorized' }, 401)
  if (!env.DATABASE_URL) return json({ ok: false, error: 'Database not configured' }, 503)
  try {
    const sql = neon(env.DATABASE_URL)
    const [verified, unverified, scans] = await Promise.all([
      sql`SELECT DISTINCT ON (dedupe_key) id,title,deal_url,merchant,price,market_price,discount_pct,market_source,ships_to_germany,verification_status,qualifies,alerted_at,first_seen_at FROM deals WHERE verification_status='verified' ORDER BY dedupe_key,first_seen_at DESC LIMIT 100`,
      sql`SELECT DISTINCT ON (dedupe_key) id,title,deal_url,merchant,price,market_price,discount_pct,verification_status,verification_notes,qualifies,first_seen_at FROM deals WHERE verification_status='unverified' ORDER BY dedupe_key,first_seen_at DESC LIMIT 100`,
      sql`SELECT id,trigger,status,started_at,finished_at,items_seen,new_items,qualifying,alerts_sent,errors,error FROM scans ORDER BY started_at DESC LIMIT 25`,
    ])
    return json({ ok: true, verified, unverified, scans })
  } catch (error) {
    console.error('[reports] query failed:', error instanceof Error ? error.name : 'unknown')
    return json({ ok: false, error: 'Reports unavailable' }, 503)
  }
}

async function queueScan(request, env) {
  if (!(await authorized(request, env))) return json({ ok: false, error: 'Unauthorized' }, 401)
  try {
    const result = await dispatchWorkflow(env)
    return json({ ok: true, ...result }, result.dispatched ? 202 : 200)
  } catch (error) {
    console.error('[scan] dispatch failed:', error instanceof Error ? error.message : 'unknown')
    return json({ ok: false, error: 'Scan could not be queued' }, 502)
  }
}

async function handleFetch(request, env) {
  const url = new URL(request.url)
  if (url.pathname === '/health' && request.method === 'GET') {
    const configured = {
      database: Boolean(env.DATABASE_URL),
      telegramBot: Boolean(env.TELEGRAM_BOT_TOKEN),
      telegramChat: Boolean(env.TELEGRAM_CHAT_ID),
      apiKey: Boolean(env.DEAL_ALERT_API_KEY),
      scanRunner: Boolean(env.GITHUB_DISPATCH_TOKEN && env.GITHUB_OWNER && env.GITHUB_REPOSITORY),
    }
    return json({ ok: Object.values(configured).every(Boolean), configured }, Object.values(configured).every(Boolean) ? 200 : 503)
  }
  if (url.pathname === '/api/alerts' && request.method === 'POST') return postAlert(request, env)
  if (url.pathname === '/api/alerts' && request.method === 'GET') return json({ ok: false, error: 'Method not allowed' }, 405, { Allow: 'POST' })
  if (url.pathname === '/api/scan' && request.method === 'GET') return queueScan(request, env)
  if (url.pathname === '/api/reports' && request.method === 'GET') return getReports(request, env)
  return json({ ok: false, error: 'Not found' }, 404)
}

export default {
  async fetch(request, env) {
    return handleFetch(request, env)
  },
  async scheduled(controller, env, ctx) {
    ctx.waitUntil((async () => {
      try {
        const result = await dispatchWorkflow(env)
        console.log('[scheduler]', result.dispatched ? 'scan queued' : 'scan already active', new Date(controller.scheduledTime).toISOString())
      } catch (error) {
        console.error('[scheduler] dispatch failed:', error instanceof Error ? error.message : 'unknown')
        throw error
      }
    })())
  },
}

export { dispatchWorkflow, handleFetch, sendAlert, validateAlert }
