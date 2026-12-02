import { SCAN_LIMITS, SCAN_RULES } from '../config'
import { detectCondition } from '../parse'
import type { DealSource, RawDeal } from '../types'

const QUERIES = [
  'Grafikkarte',
  'NVMe SSD',
  'Akkuschrauber',
  'Systemkamera',
  'Saugroboter',
  'Kaffeevollautomat',
  'LEGO Set',
  'Pokemon Display',
  'Kopfhörer',
]

type EbayItem = {
  itemId: string
  title: string
  itemWebUrl: string
  image?: { imageUrl?: string }
  price?: { value?: string; currency?: string }
  marketingPrice?: { originalPrice?: { value?: string }; discountPercentage?: string }
  condition?: string
  seller?: { username?: string; feedbackPercentage?: string }
  shippingOptions?: { shippingCost?: { value?: string } }[]
  categories?: { categoryName?: string }[]
  epid?: string
  itemCreationDate?: string
}

let cachedToken: { value: string; expiresAt: number } | undefined

async function getToken() {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value
  const credentials = Buffer.from(`${process.env.EBAY_CLIENT_ID}:${process.env.EBAY_CLIENT_SECRET}`).toString('base64')
  const res = await fetch('https://api.ebay.com/identity/v1/oauth2/token', {
    method: 'POST',
    headers: { Authorization: `Basic ${credentials}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials&scope=https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope',
    signal: AbortSignal.timeout(SCAN_LIMITS.fetchTimeoutMs),
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`eBay OAuth failed (HTTP ${res.status})`)
  const data = (await res.json()) as { access_token: string; expires_in: number }
  cachedToken = { value: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 }
  return data.access_token
}

export const ebaySource: DealSource = {
  id: 'ebay',
  missingConfig: () =>
    process.env.EBAY_CLIENT_ID && process.env.EBAY_CLIENT_SECRET
      ? undefined
      : 'Missing EBAY_CLIENT_ID and EBAY_CLIENT_SECRET (free eBay developer account)',
  async fetchDeals(ctx) {
    const token = await getToken()
    const deals: RawDeal[] = []
    let failures = 0

    for (const q of QUERIES) {
      if (Date.now() > ctx.deadline) break
      const params = new URLSearchParams({
        q,
        limit: '50',
        filter: 'buyingOptions:{FIXED_PRICE},conditions:{NEW},deliveryCountry:DE,priceCurrency:EUR',
      })
      const res = await fetch(`https://api.ebay.com/buy/browse/v1/item_summary/search?${params}`, {
        headers: { Authorization: `Bearer ${token}`, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_DE' },
        signal: AbortSignal.timeout(SCAN_LIMITS.fetchTimeoutMs),
        cache: 'no-store',
      })
      if (!res.ok) {
        failures++
        ctx.logError('ebay', 'fetch_error', `Query "${q}" failed (HTTP ${res.status})`)
        continue
      }
      const data = (await res.json()) as { itemSummaries?: EbayItem[] }
      for (const item of data.itemSummaries ?? []) {
        const discount = Number(item.marketingPrice?.discountPercentage)
        if (!Number.isFinite(discount) || discount < SCAN_RULES.minDiscountPct) continue
        const price = Number(item.price?.value)
        const original = Number(item.marketingPrice?.originalPrice?.value)
        const shippingCost = Number(item.shippingOptions?.[0]?.shippingCost?.value)
        deals.push({
          source: 'ebay',
          sourceId: item.itemId,
          title: item.title,
          dealUrl: item.itemWebUrl,
          productUrl: item.itemWebUrl,
          imageUrl: item.image?.imageUrl,
          sourceCategories: [q, ...(item.categories ?? []).map((c) => c.categoryName ?? '')],
          merchant: 'eBay',
          seller: item.seller?.username
            ? `${item.seller.username}${item.seller.feedbackPercentage ? ` (${item.seller.feedbackPercentage}% positive)` : ''}`
            : undefined,
          price: Number.isFinite(price) ? price : undefined,
          marketPrice: Number.isFinite(original) ? original : undefined,
          marketSource: 'listing_original_price',
          text: item.title,
          isLive: true,
          availability: 'Listed (eBay API)',
          shipping: Number.isFinite(shippingCost)
            ? shippingCost === 0
              ? 'Free shipping'
              : `Shipping €${shippingCost.toFixed(2)}`
            : undefined,
          shipsToGermany: 'yes',
          condition: item.condition ?? detectCondition(item.title),
          publishedAt: item.itemCreationDate ? new Date(item.itemCreationDate) : undefined,
          detailChecked: true,
          notes: ['Original price is the seller-provided reference, not a market price'],
        })
      }
    }

    if (failures === QUERIES.length) throw new Error('All eBay queries failed')
    return deals
  },
}
