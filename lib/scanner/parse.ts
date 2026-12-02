import { CATEGORY_RULES, SCAN_LIMITS, USER_AGENT } from './config'

export async function fetchText(url: string, accept = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8') {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: accept, 'Accept-Language': 'de-DE,de;q=0.9,en;q=0.5' },
    redirect: 'follow',
    cache: 'no-store',
    signal: AbortSignal.timeout(SCAN_LIMITS.fetchTimeoutMs),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${new URL(url).hostname}`)
  return res.text()
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', euro: '€' }

export function decodeEntities(s: string) {
  return s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, code: string) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
      return Number.isFinite(n) ? String.fromCodePoint(n) : m
    }
    return ENTITIES[code.toLowerCase()] ?? m
  })
}

export function stripHtml(html: string) {
  return decodeEntities(html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|li|div)>/gi, '\n').replace(/<[^>]+>/g, ' '))
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*/g, '\n')
    .trim()
}

/** Parses German/EU formatted prices: "1.299,99€", "123,35 €", "1.299€", "49.99". */
export function parsePrice(input: string | number | null | undefined): number | undefined {
  if (input === null || input === undefined) return undefined
  if (typeof input === 'number') return Number.isFinite(input) && input >= 0 ? input : undefined
  const raw = input.replace(/[^\d.,]/g, '')
  if (!raw) return undefined
  let normalized: string
  if (raw.includes(',')) normalized = raw.replace(/\./g, '').replace(',', '.')
  else if (/\.\d{3}$/.test(raw)) normalized = raw.replace(/\./g, '')
  else normalized = raw
  const n = Number(normalized)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : undefined
}

const PRICE_RE = String.raw`(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)\s*(?:€|EUR|Euro)`

/** Finds a price-comparison value mentioned in deal text (idealo, Geizhals, Keepa, "PVG", "nächster Händler"). */
export function findComparisonPrice(text: string): number | undefined {
  const patterns = [
    new RegExp(String.raw`(?:preisvergleich|pvg|vergleichspreis|idealo|geizhals|nächste[rn]?\s+(?:händler|preis|anbieter)|günstigste[rn]?\s+(?:händler|anbieter))[^€\n]{0,120}?` + PRICE_RE, 'i'),
  ]
  for (const re of patterns) {
    const m = text.match(re)
    if (m) {
      const p = parsePrice(m[1])
      if (p && p > 0) return p
    }
  }
  return undefined
}

/** "statt 89,99 €" / "UVP 199 €" — these are claimed original prices, not verified market prices. */
export function findClaimedOriginalPrice(text: string): number | undefined {
  const m = text.match(new RegExp(String.raw`(?:statt|uvp|vorher|regulär|normalpreis)[:\s]*(?:ca\.\s*)?` + PRICE_RE, 'i'))
  return m ? parsePrice(m[1]) : undefined
}

export function extractAsin(text: string): string | undefined {
  const m =
    text.match(/amazon\.[a-z.]+\/(?:[^\s"'<>]*\/)?(?:dp|gp\/product|product)\/([A-Z0-9]{10})/i) ??
    text.match(/keepa\.com\/[^\s"'<>]*?(?:product\/\d+-|#!product\/\d+-)([A-Z0-9]{10})/i) ??
    text.match(/\bASIN[:\s]+([A-Z0-9]{10})\b/)
  return m ? m[1].toUpperCase() : undefined
}

export function extractEan(text: string): string | undefined {
  const m = text.match(/\b(?:EAN|GTIN)[:\s-]*(\d{13}|\d{8})\b/i)
  return m ? m[1] : undefined
}

const MODEL_STOPWORDS = /^(\d+(?:[.,]\d+)?(?:gb|tb|mb|w|kw|mah|v|hz|mm|cm|m|kg|g|l|ml|zoll|"|er|x)?|usb-?c?|wifi\d?|ddr\d|pcie\d?|4k|8k|5g|hdmi\d?)$/i

/** Best-effort model number, e.g. "WH-1000XM5", "DHP482Z", "RTX 4070" -> "rtx4070". */
export function extractModel(title: string): string | undefined {
  const tokens = title.split(/[\s|,()[\]/]+/)
  for (const token of tokens) {
    const t = token.replace(/[^A-Za-z0-9-]/g, '')
    if (t.length < 4 || t.length > 20) continue
    if (!/[A-Za-z]/.test(t) || !/\d/.test(t)) continue
    if (MODEL_STOPWORDS.test(t)) continue
    return t.toLowerCase()
  }
  return undefined
}

export function normalizeTitle(title: string) {
  return title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .slice(0, 80)
}

export function matchCategory(texts: (string | undefined)[], isTrending: boolean) {
  const haystack = texts.filter(Boolean).join(' | ')
  for (const rule of CATEGORY_RULES) if (rule.pattern.test(haystack)) return rule.name
  return isTrending ? 'Trending' : undefined
}

export function detectCondition(text: string) {
  if (/\b(refurbished|generalüberholt|renewed|wiederaufbereitet)\b/i.test(text)) return 'Refurbished'
  if (/\bb-?ware\b|\bretoure\b|\bwie neu\b|amazon warehouse|amazon resale/i.test(text)) return 'Used / B-Ware'
  if (/\bgebraucht\b|\bused\b/i.test(text)) return 'Used'
  if (/\b(neu|new|originalverpackt|unbenutzt)\b/i.test(text)) return 'New (explicitly stated)'
  return 'Unknown / not stated'
}

export function mentionsPriceError(text: string) {
  return /preisfehler|fehlerpreis|price error|preis-?bug/i.test(text)
}

/** Extracts a JSON object assigned in a script, e.g. `window.__INITIAL_STATE__ = {...};` */
export function extractAssignedJson(html: string, marker: string): unknown {
  const at = html.indexOf(marker)
  if (at < 0) return undefined
  const start = html.indexOf('{', at)
  if (start < 0) return undefined
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < html.length; i++) {
    const c = html[i]
    if (inString) {
      if (escaped) escaped = false
      else if (c === '\\') escaped = true
      else if (c === '"') inString = false
      continue
    }
    if (c === '"') inString = true
    else if (c === '{') depth++
    else if (c === '}' && --depth === 0) {
      try {
        return JSON.parse(html.slice(start, i + 1))
      } catch {
        return undefined
      }
    }
  }
  return undefined
}

export async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>) {
  const results: R[] = new Array(items.length)
  let next = 0
  async function worker() {
    while (next < items.length) {
      const index = next++
      results[index] = await fn(items[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}
