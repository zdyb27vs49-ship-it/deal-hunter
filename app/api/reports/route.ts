import { NextResponse } from 'next/server'
import { isValidApiKey, extractBearerToken } from '@/lib/security'
import { pool } from '@/lib/db'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const token = extractBearerToken(request.headers.get('authorization'))
  if (!isValidApiKey(token)) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
  if (!process.env.DATABASE_URL) return NextResponse.json({ ok: false, error: 'Database not configured' }, { status: 503 })
  const [verified, unverified, scans] = await Promise.all([
    pool.query(`SELECT DISTINCT ON (dedupe_key) id,title,deal_url,merchant,price,market_price,discount_pct,market_source,ships_to_germany,verification_status,qualifies,alerted_at,first_seen_at FROM deals WHERE verification_status='verified' ORDER BY dedupe_key,first_seen_at DESC LIMIT 100`),
    pool.query(`SELECT DISTINCT ON (dedupe_key) id,title,deal_url,merchant,price,market_price,discount_pct,verification_status,verification_notes,qualifies,first_seen_at FROM deals WHERE verification_status='unverified' ORDER BY dedupe_key,first_seen_at DESC LIMIT 100`),
    pool.query(`SELECT id,trigger,status,started_at,finished_at,items_seen,new_items,qualifying,alerts_sent,errors,error FROM scans ORDER BY started_at DESC LIMIT 25`),
  ])
  return NextResponse.json({ ok: true, verified: verified.rows, unverified: unverified.rows, scans: scans.rows }, { headers: { 'Cache-Control': 'no-store' } })
}
