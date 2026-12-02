import { XMLParser } from 'fast-xml-parser'

import {
  detectCondition,
  extractAsin,
  extractEan,
  fetchText,
  findClaimedOriginalPrice,
  findComparisonPrice,
  parsePrice,
  stripHtml,
} from '../parse'
import type { DealSource, RawDeal } from '../types'

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  isArray: (name) => name === 'item' || name === 'category',
})

type DealDoktorItem = {
  title?: string
  link?: string
  pubDate?: string
  guid?: string | { '#text'?: string }
  category?: string[]
  description?: string
  'content:encoded'?: string
}

const OFFER_PRICE_RE =
  /(?:für|nur|ab|um|jetzt)\s+(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)\s*(?:€|EUR|Euro)/i

const MERCHANT_RE =
  /\b(?:bei|via|von)\s+(Amazon|eBay|MediaMarkt|Media Markt|Saturn|OTTO|Otto|Kaufland|Alternate|Lidl|Aldi|Netto|Galaxus|Cyberport|notebooksbilliger|Proshop|Mindfactory|Tink|Tchibo|Penny|Rewe|Douglas|Zalando)\b/i

export const dealDoktorSource: DealSource = {
  id: 'dealdoktor',
  async fetchDeals() {
    const xml = await fetchText('https://www.dealdoktor.de/feed/', 'application/rss+xml,application/xml;q=0.9')
    const items: DealDoktorItem[] = parser.parse(xml)?.rss?.channel?.item ?? []
    const deals: RawDeal[] = []

    for (const item of items) {
      const title = item.title ? stripHtml(item.title) : undefined
      const link = item.link?.trim()
      const guid = typeof item.guid === 'string' ? item.guid : item.guid?.['#text']
      const id = guid?.match(/[?&]p=(\d+)/)?.[1] ?? link
      if (!title || !link || !id) continue

      const html = item['content:encoded'] ?? item.description ?? ''
      const text = `${title}\n${stripHtml(html)}\n${html.match(/https?:\/\/[^\s"'<>]+/g)?.join('\n') ?? ''}`
      const price = parsePrice(title.match(OFFER_PRICE_RE)?.[1] ?? text.match(OFFER_PRICE_RE)?.[1])
      const comparison = findComparisonPrice(text)
      const claimed = comparison ? undefined : findClaimedOriginalPrice(title) ?? findClaimedOriginalPrice(text)
      const asin = extractAsin(text)
      const merchant = text.match(MERCHANT_RE)?.[1]
      const image = html.match(/<img[^>]+src="([^"]+)"/i)?.[1]

      deals.push({
        source: 'dealdoktor',
        sourceId: id,
        title,
        dealUrl: link,
        productUrl: asin ? `https://www.amazon.de/dp/${asin}` : link,
        imageUrl: image,
        sourceCategories: item.category ?? [],
        merchant,
        seller: merchant,
        price,
        marketPrice: comparison ?? claimed,
        marketSource: comparison ? 'price_comparison_in_post' : claimed ? 'claimed_original_price' : undefined,
        text,
        asin,
        ean: extractEan(text),
        availability: 'Not confirmed',
        shipsToGermany: 'unknown',
        condition: detectCondition(text),
        publishedAt: item.pubDate ? new Date(item.pubDate) : undefined,
        notes: [],
      })
    }
    return deals
  },
}
