import 'server-only'

import type { DealAlert } from '@/lib/deal-alert'

const TELEGRAM_TIMEOUT_MS = 10_000

export type SendResult =
  | { ok: true; messageId: number }
  | { ok: false; reason: 'not_configured' | 'telegram_error' | 'network_error' }

export function getTelegramConfigStatus() {
  return {
    botToken: Boolean(process.env.TELEGRAM_BOT_TOKEN),
    chatId: Boolean(process.env.TELEGRAM_CHAT_ID),
    apiKey: Boolean(process.env.DEAL_ALERT_API_KEY),
  }
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function formatMoney(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount)
  } catch {
    return `${amount.toFixed(2)} ${currency}`
  }
}

export function formatDealMessage(alert: DealAlert) {
  const lines: string[] = [`<b>🔥 ${escapeHtml(alert.title)}</b>`]

  if (alert.store) lines.push(`🏬 ${escapeHtml(alert.store)}`)

  if (alert.price !== undefined) {
    let priceLine = `💰 <b>${escapeHtml(formatMoney(alert.price, alert.currency))}</b>`
    if (alert.originalPrice !== undefined && alert.originalPrice > alert.price) {
      const discount = Math.round((1 - alert.price / alert.originalPrice) * 100)
      priceLine += ` <s>${escapeHtml(formatMoney(alert.originalPrice, alert.currency))}</s> (−${discount}%)`
    }
    lines.push(priceLine)
  }

  if (alert.stock) lines.push(`📦 ${escapeHtml(alert.stock)}`)

  if (alert.notes) lines.push('', escapeHtml(alert.notes))

  if (alert.url) lines.push('', `<a href="${escapeHtml(alert.url)}">View deal</a>`)

  return lines.join('\n')
}

export async function sendDealAlert(alert: DealAlert): Promise<SendResult> {
  const token = process.env.TELEGRAM_BOT_TOKEN
  const chatId = process.env.TELEGRAM_CHAT_ID

  if (!token || !chatId) return { ok: false, reason: 'not_configured' }

  const text = formatDealMessage(alert)

  // Photo first (caption max 1024 chars); fall back to a text message if Telegram
  // can't load the image or the caption is too long.
  if (alert.imageUrl && /^https?:\/\//.test(alert.imageUrl) && text.length <= 1024) {
    const photo = await callTelegram(token, 'sendPhoto', {
      chat_id: chatId,
      photo: alert.imageUrl,
      caption: text,
      parse_mode: 'HTML',
    })
    if (photo.ok) return photo
  }

  return callTelegram(token, 'sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: !alert.url },
  })
}

async function callTelegram(token: string, method: string, body: Record<string, unknown>): Promise<SendResult> {
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TELEGRAM_TIMEOUT_MS),
      cache: 'no-store',
    })

    const data = (await response.json().catch(() => null)) as
      | { ok: boolean; result?: { message_id: number }; description?: string }
      | null

    if (!response.ok || !data?.ok || !data.result) {
      // Log only Telegram's description; the request URL contains the bot token.
      console.error(`[telegram] ${method} failed:`, response.status, data?.description ?? 'unknown')
      return { ok: false, reason: 'telegram_error' }
    }

    return { ok: true, messageId: data.result.message_id }
  } catch (error) {
    console.error('[telegram] network error:', error instanceof Error ? error.name : 'unknown')
    return { ok: false, reason: 'network_error' }
  }
}
