import type { PriceHistory } from '@/lib/db/schema'

import { SCAN_LIMITS } from './config'

const KEEPA_DOMAIN_DE = 3
const PRICE_TYPES = [0, 1] // 0 = Amazon itself, 1 = new (marketplace)

type KeepaStats = {
  current?: number[]
  avg90?: number[]
  minInInterval?: ([number, number] | null)[]
  maxInInterval?: ([number, number] | null)[]
}

function cents(value: number | undefined) {
  return typeof value === 'number' && value > 0 ? value / 100 : undefined
}

export function keepaConfigured() {
  return Boolean(process.env.KEEPA_API_KEY)
}

/** 90-day Amazon.de price history for one ASIN. Costs ~1 Keepa token. */
export async function getKeepaHistory(asin: string): Promise<PriceHistory | undefined> {
  const params = new URLSearchParams({
    key: process.env.KEEPA_API_KEY ?? '',
    domain: String(KEEPA_DOMAIN_DE),
    asin,
    stats: '90',
  })
  const res = await fetch(`https://api.keepa.com/product?${params}`, {
    signal: AbortSignal.timeout(SCAN_LIMITS.fetchTimeoutMs),
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`Keepa HTTP ${res.status}`)
  const data = (await res.json()) as { products?: { stats?: KeepaStats }[]; error?: { message?: string } }
  if (data.error) throw new Error(`Keepa: ${data.error.message ?? 'error'}`)

  const stats = data.products?.[0]?.stats
  if (!stats) return undefined

  for (const type of PRICE_TYPES) {
    const avg90 = cents(stats.avg90?.[type])
    if (!avg90) continue
    return {
      source: 'keepa',
      current: cents(stats.current?.[type]),
      avg90,
      min90: cents(stats.minInInterval?.[type]?.[1]),
      max90: cents(stats.maxInInterval?.[type]?.[1]),
    }
  }
  return undefined
}
