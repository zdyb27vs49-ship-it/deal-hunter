'use server'

import { headers } from 'next/headers'

import { validateDealAlert } from '@/lib/deal-alert'
import { clientIp, isValidApiKey, rateLimit } from '@/lib/security'
import { sendDealAlert } from '@/lib/telegram'

export type TestAlertState = { status: 'idle' | 'success' | 'error'; message: string }

export async function sendTestAlert(_prev: TestAlertState, formData: FormData): Promise<TestAlertState> {
  const limit = rateLimit(`test:${clientIp(await headers())}`)
  if (!limit.allowed) {
    return { status: 'error', message: `Too many attempts. Try again in ${limit.retryAfter}s.` }
  }

  if (!isValidApiKey(formData.get('apiKey')?.toString())) {
    return { status: 'error', message: 'Invalid API key.' }
  }

  const validation = validateDealAlert({
    title: formData.get('title'),
    url: formData.get('url'),
    store: formData.get('store'),
    price: formData.get('price'),
    originalPrice: formData.get('originalPrice'),
    currency: formData.get('currency'),
    notes: formData.get('notes'),
  })

  if (!validation.ok) return { status: 'error', message: validation.errors.join('. ') }

  const result = await sendDealAlert(validation.alert)
  if (!result.ok) {
    return {
      status: 'error',
      message:
        result.reason === 'not_configured'
          ? 'Telegram is not configured. Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID.'
          : 'Telegram rejected the message. Check your bot token, chat ID, and that you started a chat with the bot.',
    }
  }

  return { status: 'success', message: 'Test alert sent to Telegram.' }
}
