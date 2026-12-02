import { NextResponse, type NextRequest } from 'next/server'

import { validateDealAlert } from '@/lib/deal-alert'
import { clientIp, extractBearerToken, isValidApiKey, rateLimit } from '@/lib/security'
import { sendDealAlert } from '@/lib/telegram'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_BODY_BYTES = 16 * 1024
const NO_STORE = { 'Cache-Control': 'no-store' }

function json(body: unknown, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { ...NO_STORE, ...headers } })
}

export async function POST(request: NextRequest) {
  const limit = rateLimit(`alerts:${clientIp(request.headers)}`)
  if (!limit.allowed) {
    return json({ ok: false, error: 'Too many requests' }, 429, { 'Retry-After': String(limit.retryAfter) })
  }

  if (!process.env.DEAL_ALERT_API_KEY) {
    return json({ ok: false, error: 'Service not configured' }, 503)
  }

  const token = extractBearerToken(request.headers.get('authorization')) ?? request.headers.get('x-api-key')
  if (!isValidApiKey(token)) {
    return json({ ok: false, error: 'Unauthorized' }, 401, { 'WWW-Authenticate': 'Bearer' })
  }

  if (!request.headers.get('content-type')?.includes('application/json')) {
    return json({ ok: false, error: 'Content-Type must be application/json' }, 415)
  }

  const raw = await request.text()
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
    return json({ ok: false, error: 'Payload too large' }, 413)
  }

  let payload: unknown
  try {
    payload = JSON.parse(raw)
  } catch {
    return json({ ok: false, error: 'Invalid JSON' }, 400)
  }

  const validation = validateDealAlert(payload)
  if (!validation.ok) {
    return json({ ok: false, error: 'Validation failed', details: validation.errors }, 422)
  }

  const result = await sendDealAlert(validation.alert)
  if (!result.ok) {
    const status = result.reason === 'not_configured' ? 503 : 502
    const error = result.reason === 'not_configured' ? 'Service not configured' : 'Failed to deliver alert'
    return json({ ok: false, error }, status)
  }

  return json({ ok: true, messageId: result.messageId }, 200)
}

export function GET() {
  return json({ ok: false, error: 'Method not allowed' }, 405, { Allow: 'POST' })
}
