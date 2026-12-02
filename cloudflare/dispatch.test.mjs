import assert from 'node:assert/strict'
import test from 'node:test'
import { dispatchWorkflow } from './dispatch.mjs'

const env = {
  GITHUB_OWNER: 'sample-owner',
  GITHUB_REPOSITORY: 'deal-hunter',
  GITHUB_WORKFLOW_FILE: 'scan.yml',
  GITHUB_REF: 'main',
  GITHUB_DISPATCH_TOKEN: 'test-token-never-use-in-production',
}

test('dispatches one scan when there is no active run', async () => {
  const calls = []
  const fetcher = async (url, init) => {
    calls.push({ url: String(url), init })
    return calls.length === 1
      ? new Response(JSON.stringify({ workflow_runs: [] }), { status: 200 })
      : new Response(null, { status: 204 })
  }

  const result = await dispatchWorkflow(env, fetcher)
  assert.deepEqual(result, { dispatched: true, reason: 'queued' })
  assert.equal(calls.length, 2)
  assert.match(calls[0].url, /actions\/workflows\/scan\.yml\/runs/)
  assert.match(calls[1].url, /actions\/workflows\/scan\.yml\/dispatches/)
  assert.equal(calls[1].init.method, 'POST')
  assert.deepEqual(JSON.parse(calls[1].init.body), { ref: 'main' })
})

test('skips dispatch while a scan is queued or running', async () => {
  let calls = 0
  const result = await dispatchWorkflow(env, async () => {
    calls++
    return new Response(JSON.stringify({ workflow_runs: [{ status: 'in_progress' }] }), { status: 200 })
  })
  assert.deepEqual(result, { dispatched: false, reason: 'scan_active' })
  assert.equal(calls, 1)
})

test('does not expose dispatch credentials in failures', async () => {
  await assert.rejects(
    dispatchWorkflow(env, async () => new Response(null, { status: 403 })),
    (error) => {
      assert.equal(error.message, 'Could not check scan status (HTTP 403)')
      assert.equal(error.message.includes(env.GITHUB_DISPATCH_TOKEN), false)
      return true
    },
  )
})
