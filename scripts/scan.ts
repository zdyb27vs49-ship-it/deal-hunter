import { runScan } from '../lib/scanner/engine'
import { pool } from '../lib/db'

async function main() {
  try {
    const result = await runScan('cloud-runner')
    console.log('[deal-scan]', JSON.stringify({
      scanId: result.scanId,
      status: result.status,
      itemsSeen: result.itemsSeen,
      newItems: result.newItems,
      qualifying: result.qualifying,
      alertsSent: result.alertsSent,
      errors: result.errors,
    }))
    if (result.status !== 'complete') process.exitCode = 1
  } catch (error) {
    console.error('[deal-scan] failed:', error instanceof Error ? error.name : 'unknown error')
    process.exitCode = 1
  } finally {
    await pool.end().catch(() => undefined)
  }
}

void main()
