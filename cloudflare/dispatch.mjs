const API_VERSION = '2026-03-10'

function apiUrl(env, suffix) {
  const owner = env.GITHUB_OWNER
  const repository = env.GITHUB_REPOSITORY
  const workflow = env.GITHUB_WORKFLOW_FILE || 'scan.yml'
  if (!owner || !repository || !env.GITHUB_DISPATCH_TOKEN) {
    throw new Error('GitHub dispatch configuration is incomplete')
  }
  return `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/actions/workflows/${encodeURIComponent(workflow)}${suffix}`
}

function headers(env) {
  return {
    Authorization: `Bearer ${env.GITHUB_DISPATCH_TOKEN}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': API_VERSION,
    'User-Agent': 'deal-hunter-scheduler',
  }
}

/** Avoid dispatching overlapping scans. fetcher is injectable for deterministic tests. */
export async function dispatchWorkflow(env, fetcher = fetch) {
  const runsUrl = `${apiUrl(env, '/runs')}?per_page=10`
  const runsResponse = await fetcher(runsUrl, {
    headers: headers(env),
    signal: AbortSignal.timeout(10_000),
  })
  if (!runsResponse.ok) throw new Error(`Could not check scan status (HTTP ${runsResponse.status})`)

  const runData = await runsResponse.json()
  const active = (runData.workflow_runs ?? []).some((run) => run.status === 'queued' || run.status === 'in_progress')
  if (active) return { dispatched: false, reason: 'scan_active' }

  const dispatchResponse = await fetcher(apiUrl(env, '/dispatches'), {
    method: 'POST',
    headers: { ...headers(env), 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref: env.GITHUB_REF || 'main' }),
    signal: AbortSignal.timeout(10_000),
  })
  if (!dispatchResponse.ok) throw new Error(`GitHub did not accept the scan (HTTP ${dispatchResponse.status})`)
  return { dispatched: true, reason: 'queued' }
}
