import { parsePrice } from './parse'

// Reads the CURRENT price on the shop page a deal links to, so an alert is never sent
// (and an alert is marked "not available") when the shop price is far above the deal price.

function num(s: string | undefined) {
  if (!s) return undefined
  const v = /^\d+(?:\.\d+)?$/.test(s.trim()) ? Number(s) : parsePrice(s)
  return v !== undefined && Number.isFinite(v) && v > 0 ? v : undefined
}

export function extractShopPrice(html: string, url: string): number | undefined {
  if (/amazon\./i.test(url)) {
    // Buy-box price only (core price block), not prices of other products on the page.
    const core = html.match(/id="(?:corePrice_feature_div|corePriceDisplay_desktop_feature_div|apex_desktop)"[\s\S]{0,4000}/)?.[0]
    const p = core?.match(/class="a-offscreen">\s*([\d.,]+)\s*(?:&nbsp;)?€/)?.[1] ?? html.match(/"priceAmount":\s*([\d.]+)/)?.[1]
    return num(p)
  }
  // Only euro prices count (game-key shops often show HUF, PLN, ...).
  const currency = html.match(/"priceCurrency"\s*:\s*"(\w{3})"|(?:product|og):price:currency"\s+content="(\w{3})"|content="(\w{3})"\s+(?:property|itemprop)="(?:product:price:currency|og:price:currency|priceCurrency)"/i)
  const cur = (currency?.[1] ?? currency?.[2] ?? currency?.[3])?.toUpperCase()
  if (cur && cur !== 'EUR') return undefined
  // Schema.org product data, then common meta tags.
  const ld = html.match(/"@type"\s*:\s*"Offer"[\s\S]{0,600}?"price"\s*:\s*"?([\d.,]+)"?/)?.[1]
    ?? html.match(/"offers"\s*:\s*\{[\s\S]{0,600}?"price"\s*:\s*"?([\d.,]+)"?/)?.[1]
  const meta = html.match(/<meta[^>]+(?:property|itemprop|name)="(?:product:price:amount|og:price:amount|price)"[^>]+content="([\d.,]+)"/i)?.[1]
    ?? html.match(/<meta[^>]+content="([\d.,]+)"[^>]+(?:property|itemprop|name)="(?:product:price:amount|og:price:amount|price)"/i)?.[1]
  return num(ld) ?? num(meta)
}

/** Shop page after redirects, or undefined when it can't be read (blocked, captcha). */
export async function getShopPage(url: string): Promise<{ html: string; url: string } | undefined> {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'de-DE,de;q=0.9',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(12_000),
    })
    if (!res.ok) return undefined
    const html = await res.text()
    if (/captcha|Robot Check/i.test(html.slice(0, 5000))) return undefined
    return { html, url: res.url }
  } catch {
    return undefined
  }
}

/** True when the shop clearly charges much more than the deal claimed (deal over or wrong).
 * 1.5x margin: variant/coupon differences stay allowed, ended deals (175 -> 1000) are caught. */
export function priceTooHigh(dealPrice: number | undefined, shopPrice: number | undefined) {
  if (!dealPrice || !shopPrice) return false
  return shopPrice > dealPrice * 1.5 && shopPrice - dealPrice > 10
}
