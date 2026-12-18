/**
 * Clears the per-worker findings of the previous run, and in check mode refuses
 * to start without a recorded baseline: a suite that silently passes because it
 * has nothing to compare against would be worse than no suite.
 */
import fs from 'node:fs'
import { BASELINE_JSON, FINDINGS_DIR, isUpdateMode } from './baseline'

export default async function globalSetup(): Promise<void> {
  fs.rmSync(FINDINGS_DIR, { recursive: true, force: true })
  if (!isUpdateMode() && !fs.existsSync(BASELINE_JSON)) {
    throw new Error(
      'web/qa/baseline.json is missing. Run `npm run qa:ui:update` once to record the current state as the baseline.',
    )
  }
}
