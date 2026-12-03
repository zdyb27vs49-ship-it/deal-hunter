import type { PoolClient } from 'pg'
import type { RawDeal } from './types'

// Watchlist: the user sends /watch <keyword> [max price] to the bot. Every scan reads new
// bot messages, then alerts on any live deal whose title contains all words of a keyword,
// at any discount.

const JUNK_RE = /leasing|leasen|jahresabo|\babo\b|e-paper|zeitschrift|handyvertrag|tarif|kreuzfahrt|reise|hotel|flug|urlaub/i
const FRESH_MS = 6 * 3600_000
const MAX_WATCH_ALERTS_PER_SCAN = 5

export type WatchEntry = { keyword: string; maxPrice: number | null }

async function tg(method: string, body: Record<string, unknown>) {
  const token = process.env.TELEGRAM_BOT_TOKEN
  if (!token) return null
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    })
    const data = (await res.json().catch(() => null)) as { ok: boolean; result?: unknown; description?: string } | null
    if (!data?.ok) console.error(`[watchlist] ${method} failed:`, data?.description ?? res.status)
    return data
  } catch {
    return null
  }
}
function reply(text: string) {
  return tg('sendMessage', { chat_id: process.env.TELEGRAM_CHAT_ID, text, parse_mode: 'HTML' })
}

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export async function ensureWatchSchema(client: PoolClient) {
  await client.query(`CREATE TABLE IF NOT EXISTS watchlist (
    keyword TEXT PRIMARY KEY, max_price NUMERIC(12,2), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`)
  await client.query(`CREATE TABLE IF NOT EXISTS watch_alerts (
    deal_key TEXT PRIMARY KEY, keyword TEXT NOT NULL, sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`)
  await client.query(`CREATE TABLE IF NOT EXISTS bot_state (key TEXT PRIMARY KEY, value TEXT NOT NULL)`)
}

const HELP = [
  '<b>Watchlist commands</b>',
  '/watch beamer: alert on any live deal with "beamer" in the title',
  '/watch lego technic max 80: only when the price is at most 80 €',
  '/unwatch beamer: remove a keyword',
  '/list: show your keywords',
].join('\n')

/** Read new bot messages from the owner's chat and apply watchlist commands. */
export async function processBotCommands(client: PoolClient) {
  const chatId = process.env.TELEGRAM_CHAT_ID
  if (!process.env.TELEGRAM_BOT_TOKEN || !chatId) return

  const state = await client.query("SELECT value FROM bot_state WHERE key='update_offset'")
  const offset = Number(state.rows[0]?.value ?? 0)
  const data = await tg('getUpdates', { offset, timeout: 0, allowed_updates: ['message'] })
  const updates = (data?.result ?? []) as { update_id: number; message?: { chat?: { id: number }; text?: string } }[]
  if (!updates.length) return

  for (const u of updates) {
    const msg = u.message
    if (!msg?.text || String(msg.chat?.id) !== String(chatId)) continue
    const text = msg.text.trim()
    const [cmdRaw, ...rest] = text.split(/\s+/)
    const cmd = cmdRaw.toLowerCase().replace(/@\w+$/, '')
    let args = rest.join(' ').trim().toLowerCase()

    if (cmd === '/watch' || cmd === '/add') {
      let maxPrice: number | null = null
      // Price limit only with 'max' or a euro sign, so '/watch iphone 15' keeps the 15.
      const priceMatch = args.match(/\s+(?:max\.?\s*(\d+(?:[.,]\d{1,2})?)\s*(?:€|eur|euro)?|(\d+(?:[.,]\d{1,2})?)\s*(?:€|eur|euro))$/)
      if (priceMatch) {
        maxPrice = Number((priceMatch[1] ?? priceMatch[2]).replace(',', '.'))
        args = args.slice(0, priceMatch.index).trim()
      }
      if (!args) { await reply(HELP); continue }
      await client.query(
        'INSERT INTO watchlist(keyword,max_price) VALUES($1,$2) ON CONFLICT(keyword) DO UPDATE SET max_price=EXCLUDED.max_price',
        [args, maxPrice],
      )
      await reply(`👀 Watching <b>${esc(args)}</b>${maxPrice !== null ? ` up to ${maxPrice} €` : ''}. You'll get an alert for every live deal that matches, at any discount.`)
    } else if (cmd === '/unwatch' || cmd === '/remove') {
      const del = await client.query('DELETE FROM watchlist WHERE keyword=$1', [args])
      await reply(del.rowCount ? `🗑 Removed <b>${esc(args)}</b>.` : `"${esc(args)}" isn't on your watchlist. Send /list to see it.`)
    } else if (cmd === '/list' || cmd === '/watchlist') {
      const list = await client.query('SELECT keyword, max_price FROM watchlist ORDER BY keyword')
      await reply(list.rowCount
        ? `<b>Your watchlist</b>\n${list.rows.map((r) => `• ${esc(r.keyword)}${r.max_price !== null ? ` (max ${Number(r.max_price)} €)` : ''}`).join('\n')}`
        : 'Your watchlist is empty. Example: /watch beamer')
    } else if (cmd === '/start' || cmd === '/help') {
      await reply(HELP)
    }
  }

  const next = updates[updates.length - 1].update_id + 1
  await client.query(
    "INSERT INTO bot_state(key,value) VALUES('update_offset',$1) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value",
    [String(next)],
  )
}

export async function loadWatchlist(client: PoolClient): Promise<WatchEntry[]> {
  const res = await client.query('SELECT keyword, max_price FROM watchlist')
  return res.rows.map((r) => ({ keyword: r.keyword, maxPrice: r.max_price === null ? null : Number(r.max_price) }))
}

function normalize(s: string) {
  return s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
}

/** The first watch entry the deal matches, if it looks live and isn't junk. */
export function matchWatch(deal: RawDeal, list: WatchEntry[]): WatchEntry | undefined {
  if (!list.length || JUNK_RE.test(deal.title)) return
  if (/used|gebraucht|refurb|b-ware/i.test(deal.condition ?? '')) return
  // Expired/old posts are skipped; the final stillBuyable check runs before sending.
  if (deal.isLive === false) return
  if (deal.publishedAt ? Date.now() - deal.publishedAt.getTime() > FRESH_MS : deal.isLive !== true) return
  const title = normalize(deal.title)
  return list.find((w) => {
    if (w.maxPrice !== null && (deal.price === undefined || deal.price > w.maxPrice)) return false
    return normalize(w.keyword).split(/\s+/).every((word) => title.includes(word))
  })
}

export const watchAlertLimit = MAX_WATCH_ALERTS_PER_SCAN
