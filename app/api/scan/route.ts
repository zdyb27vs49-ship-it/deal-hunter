import { NextResponse } from 'next/server'
import { createHash, timingSafeEqual } from 'node:crypto'
import { extractBearerToken } from '@/lib/security'
import { runScan } from '@/lib/scanner/engine'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

function authorized(header: string | null) {
  const expected = process.env.CRON_SECRET || process.env.DEAL_ALERT_API_KEY
  const actual = extractBearerToken(header)
  if (!expected || !actual) return false
  return timingSafeEqual(createHash('sha256').update(actual).digest(), createHash('sha256').update(expected).digest())
}

export async function GET(request: Request) {
  if (!authorized(request.headers.get('authorization'))) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
  const result = await runScan('cron')
  return NextResponse.json({ ok: true, ...result }, { headers: { 'Cache-Control': 'no-store' } })
}
