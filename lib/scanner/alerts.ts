import type { PoolClient } from 'pg'
import { tg } from './watchlist'

// Every sent alert gets a "Still available?" button. The bot process answers it within
// seconds and keeps rechecking open alerts; when a deal is gone it posts a follow-up.

export type TrackedDeal = { dealUrl: string; asin?: string; title: string; price?: number; productUrl?: string }
export type BuyableCheck = (deal: { dealUrl: string; asin?: string; productUrl?: string; price?: number }) => Promise<boolean>
type TgMessage = { message_id: number; text?: string; caption?: string; entities?: { type: string; url?: string }[]; caption_entities?: { type: string; url?: string }[] }
type AlertRow = { id: string; message_id: string; title: string; deal_url: string; asin: string | null; price: string | null; shop_url: string | null; gone_at: Date | null }
const toDeal = (r: AlertRow) => ({ dealUrl: r.deal_url, asin: r.asin ?? undefined, productUrl: r.shop_url ?? undefined, price: r.price === null ? undefined : Number(r.price) })

const RECHECK_HOURS = 48

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export async function ensureAlertSchema(client: PoolClient) {
  await client.query(`CREATE TABLE IF NOT EXISTS sent_alerts (
    id BIGSERIAL PRIMARY KEY, message_id BIGINT NOT NULL, title TEXT NOT NULL, deal_url TEXT NOT NULL, asin TEXT,
    sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), last_checked TIMESTAMPTZ, gone_at TIMESTAMPTZ)`)
  await client.query('ALTER TABLE sent_alerts ADD COLUMN IF NOT EXISTS price NUMERIC(12,2), ADD COLUMN IF NOT EXISTS shop_url TEXT')
}

/** Remember a sent alert and attach the "Still available?" button to it. */
export async function recordAlert(client: PoolClient, messageId: number, deal: TrackedDeal) {
  const res = await client.query(
    'INSERT INTO sent_alerts(message_id,title,deal_url,asin,price,shop_url) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',
    [messageId, deal.title.slice(0, 500), deal.dealUrl, deal.asin ?? null, deal.price ?? null, deal.productUrl ?? null],
  )
  await tg('editMessageReplyMarkup', {
    chat_id: process.env.TELEGRAM_CHAT_ID,
    message_id: messageId,
    reply_markup: { inline_keyboard: [[{ text: '🔄 Still available?', callback_data: `chk:${res.rows[0].id}` }]] },
  })
}

const now = () => new Date().toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' })

function setButton(row: AlertRow, text: string) {
  return tg('editMessageReplyMarkup', {
    chat_id: process.env.TELEGRAM_CHAT_ID,
    message_id: Number(row.message_id),
    reply_markup: { inline_keyboard: [[{ text, callback_data: `chk:${row.id}` }]] },
  })
}

/** notify=true (automatic recheck) posts one follow-up; a button check only updates the button. */
async function markGone(client: PoolClient, row: AlertRow, notify = true) {
  await client.query('UPDATE sent_alerts SET gone_at=NOW() WHERE id=$1', [row.id])
  if (notify) {
    await tg('sendMessage', {
      chat_id: process.env.TELEGRAM_CHAT_ID,
      text: `❌ <b>Not available anymore</b> (sold out, expired or price went up): ${esc(row.title)}`,
      parse_mode: 'HTML',
      reply_parameters: { message_id: Number(row.message_id), allow_sending_without_reply: true },
    })
  }
  await setButton(row, `❌ Not available anymore · ${now()}`)
}

/** Button press: check the deal right now and answer with a popup. */
export async function handleCallback(
  client: PoolClient,
  cb: { id: string; data?: string; message?: TgMessage },
  check: BuyableCheck,
) {
  const id = cb.data?.match(/^chk:(\d+)$/)?.[1]
  let row = id ? ((await client.query('SELECT * FROM sent_alerts WHERE id=$1', [id])).rows[0] as AlertRow | undefined) : undefined
  // Alerts sent without a stored record: take the deal link from the message and start tracking it.
  const msg = cb.message
  const link = [...(msg?.caption_entities ?? []), ...(msg?.entities ?? [])].find((e) => e.type === 'text_link')?.url
  if (!row && msg && link) {
    const body = msg.caption ?? msg.text ?? 'Deal'
    const title = body.split('\n')[0].replace(/^🔥\s*/, '')
    const price = body.match(/💰\s*€([\d,]+(?:\.\d{1,2})?)/)?.[1]?.replace(/,/g, '')
    const res = await client.query(
      'INSERT INTO sent_alerts(message_id,title,deal_url,asin,price) VALUES($1,$2,$3,$4,$5) RETURNING *',
      [msg.message_id, title.slice(0, 500), link, link.match(/amazon\.[a-z.]+\/(?:.*\/)?dp\/([A-Z0-9]{10})/)?.[1] ?? null, price ?? null],
    )
    row = res.rows[0] as AlertRow
  }
  if (!row) return tg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Unknown deal' })
  if (row.gone_at) return tg('answerCallbackQuery', { callback_query_id: cb.id, text: '❌ Not available anymore', show_alert: true })
  // Telegram wants an answer within seconds; the shop check can take longer, so answer first.
  await tg('answerCallbackQuery', { callback_query_id: cb.id, text: '🔎 Checking the shop…' })
  const ok = await check(toDeal(row))
  await client.query('UPDATE sent_alerts SET last_checked=NOW() WHERE id=$1', [row.id])
  // Result goes onto the button itself: no extra chat message.
  if (!ok) return markGone(client, row, false)
  await setButton(row, `✅ Still available · checked ${now()} (tap to recheck)`)
}

/** Recheck open alerts (oldest check first) and post a follow-up for any that are gone. */
export async function recheckAlerts(client: PoolClient, check: BuyableCheck, limit = 10) {
  const res = await client.query(
    `SELECT * FROM sent_alerts WHERE gone_at IS NULL AND sent_at > NOW() - INTERVAL '${RECHECK_HOURS} hours'
     ORDER BY last_checked NULLS FIRST LIMIT $1`,
    [limit],
  )
  for (const row of res.rows as AlertRow[]) {
    const ok = await check(toDeal(row))
    await client.query('UPDATE sent_alerts SET last_checked=NOW() WHERE id=$1', [row.id])
    if (!ok) await markGone(client, row)
  }
}
