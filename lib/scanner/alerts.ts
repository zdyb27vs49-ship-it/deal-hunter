import type { PoolClient } from 'pg'
import { tg } from './watchlist'

// Every sent alert gets a "Still available?" button. The bot process answers it within
// seconds and keeps rechecking open alerts; when a deal is gone it posts a follow-up.

export type TrackedDeal = { dealUrl: string; asin?: string; title: string }
export type BuyableCheck = (deal: { dealUrl: string; asin?: string }) => Promise<boolean>
type TgMessage = { message_id: number; text?: string; caption?: string; entities?: { type: string; url?: string }[]; caption_entities?: { type: string; url?: string }[] }
type AlertRow = { id: string; message_id: string; title: string; deal_url: string; asin: string | null; gone_at: Date | null }

const RECHECK_HOURS = 48

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export async function ensureAlertSchema(client: PoolClient) {
  await client.query(`CREATE TABLE IF NOT EXISTS sent_alerts (
    id BIGSERIAL PRIMARY KEY, message_id BIGINT NOT NULL, title TEXT NOT NULL, deal_url TEXT NOT NULL, asin TEXT,
    sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), last_checked TIMESTAMPTZ, gone_at TIMESTAMPTZ)`)
}

/** Remember a sent alert and attach the "Still available?" button to it. */
export async function recordAlert(client: PoolClient, messageId: number, deal: TrackedDeal) {
  const res = await client.query(
    'INSERT INTO sent_alerts(message_id,title,deal_url,asin) VALUES($1,$2,$3,$4) RETURNING id',
    [messageId, deal.title.slice(0, 500), deal.dealUrl, deal.asin ?? null],
  )
  await tg('editMessageReplyMarkup', {
    chat_id: process.env.TELEGRAM_CHAT_ID,
    message_id: messageId,
    reply_markup: { inline_keyboard: [[{ text: '🔄 Still available?', callback_data: `chk:${res.rows[0].id}` }]] },
  })
}

async function markGone(client: PoolClient, row: AlertRow) {
  await client.query('UPDATE sent_alerts SET gone_at=NOW() WHERE id=$1', [row.id])
  await tg('sendMessage', {
    chat_id: process.env.TELEGRAM_CHAT_ID,
    text: `❌ <b>Not available anymore:</b> ${esc(row.title)}`,
    parse_mode: 'HTML',
    reply_parameters: { message_id: Number(row.message_id), allow_sending_without_reply: true },
  })
  await tg('editMessageReplyMarkup', {
    chat_id: process.env.TELEGRAM_CHAT_ID,
    message_id: Number(row.message_id),
    reply_markup: { inline_keyboard: [[{ text: '❌ Sold out / expired', callback_data: `chk:${row.id}` }]] },
  })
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
    const title = (msg.caption ?? msg.text ?? 'Deal').split('\n')[0].replace(/^🔥\s*/, '')
    const res = await client.query(
      'INSERT INTO sent_alerts(message_id,title,deal_url,asin) VALUES($1,$2,$3,$4) RETURNING *',
      [msg.message_id, title.slice(0, 500), link, link.match(/amazon\.[a-z.]+\/(?:.*\/)?dp\/([A-Z0-9]{10})/)?.[1] ?? null],
    )
    row = res.rows[0] as AlertRow
  }
  if (!row) return tg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Unknown deal' })
  if (row.gone_at) return tg('answerCallbackQuery', { callback_query_id: cb.id, text: '❌ Not available anymore', show_alert: true })
  const ok = await check({ dealUrl: row.deal_url, asin: row.asin ?? undefined })
  await client.query('UPDATE sent_alerts SET last_checked=NOW() WHERE id=$1', [row.id])
  await tg('answerCallbackQuery', {
    callback_query_id: cb.id,
    text: ok ? '✅ Still available (checked just now)' : '❌ Not available anymore',
    show_alert: true,
  })
  if (!ok) await markGone(client, row)
}

/** Recheck open alerts (oldest check first) and post a follow-up for any that are gone. */
export async function recheckAlerts(client: PoolClient, check: BuyableCheck, limit = 10) {
  const res = await client.query(
    `SELECT * FROM sent_alerts WHERE gone_at IS NULL AND sent_at > NOW() - INTERVAL '${RECHECK_HOURS} hours'
     ORDER BY last_checked NULLS FIRST LIMIT $1`,
    [limit],
  )
  for (const row of res.rows as AlertRow[]) {
    const ok = await check({ dealUrl: row.deal_url, asin: row.asin ?? undefined })
    await client.query('UPDATE sent_alerts SET last_checked=NOW() WHERE id=$1', [row.id])
    if (!ok) await markGone(client, row)
  }
}
