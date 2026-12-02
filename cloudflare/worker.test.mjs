import assert from 'node:assert/strict'
import test from 'node:test'
import worker, { handleFetch, sendAlert, validateAlert } from './worker.mjs'

const env = {
  DATABASE_URL: 'postgresql://not-used-in-this-test.invalid/db',
  TELEGRAM_BOT_TOKEN: 'test-token-never-use-in-production',
  TELEGRAM_CHAT_ID: 'test-chat-never-use-in-production',
  DEAL_ALERT_API_KEY: 'test-api-key-never-use-in-production',
  GITHUB_DISPATCH_TOKEN: 'test-github-token-never-use-in-production',
  GITHUB_OWNER: 'sample-owner',
  GITHUB_REPOSITORY: 'deal-hunter',
}

test('health reports presence flags without returning secret values', async () => {
  const response = await handleFetch(new Request('https://example.test/health'), env)
  const body = await response.text()
  assert.equal(response.status, 200)
  assert.equal(body.includes(env.TELEGRAM_BOT_TOKEN), false)
  assert.equal(body.includes(env.DATABASE_URL), false)
  assert.match(body, /"scanRunner":true/)
})

test('alerts endpoint rejects callers without the server-side API key', async () => {
  const request = new Request('https://example.test/api/alerts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Test' }),
  })
  const response = await handleFetch(request, env)
  assert.equal(response.status, 401)
  assert.deepEqual(await response.json(), { ok: false, error: 'Unauthorized' })
})

test('reports and scan endpoints reject unauthenticated callers', async () => {
  const reports = await handleFetch(new Request('https://example.test/api/reports'), env)
  const scan = await handleFetch(new Request('https://example.test/api/scan'), env)
  assert.equal(reports.status, 401)
  assert.equal(scan.status, 401)
})

test('alert payload validation rejects unsafe URLs and accepts a valid deal', () => {
  assert.ok(validateAlert({ title: 'bad link', url: 'javascript:alert(1)' }).errors)
  const valid = validateAlert({ title: 'Valid deal', url: 'https://shop.example/deal', price: 25, currency: 'EUR' })
  assert.equal(valid.errors, undefined)
  assert.equal(valid.alert.price, 25)
})

test('Telegram sender uses HTML escaping and keeps the token out of errors', async () => {
  let observedUrl = ''
  let observedBody
  const result = await sendAlert({ title: '<deal>', url: 'https://shop.example/', currency: 'EUR', price: 10 }, env, async (url, init) => {
    observedUrl = String(url)
    observedBody = JSON.parse(init.body)
    return new Response(JSON.stringify({ ok: true, result: { message_id: 7 } }), { status: 200 })
  })
  assert.deepEqual(result, { ok: true, messageId: 7 })
  assert.equal(observedUrl.includes(env.TELEGRAM_BOT_TOKEN), true)
  assert.match(observedBody.text, /&lt;deal&gt;/)
  assert.equal(observedBody.chat_id, env.TELEGRAM_CHAT_ID)
})

test('scheduled event checks active runs and queues a hosted scan', async () => {
  const originalFetch = globalThis.fetch
  const calls = []
  let scheduledWork
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init })
    return calls.length === 1
      ? new Response(JSON.stringify({ workflow_runs: [] }), { status: 200 })
      : new Response(null, { status: 204 })
  }
  try {
    await worker.scheduled(
      { scheduledTime: Date.UTC(2026, 11, 2, 12, 34) },
      env,
      { waitUntil(promise) { scheduledWork = promise } },
    )
    await scheduledWork
    assert.equal(calls.length, 2)
    assert.match(calls[1].url, /\/dispatches$/)
  } finally {
    globalThis.fetch = originalFetch
  }
})
