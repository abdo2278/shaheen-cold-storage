/**
 * The recorded baseline, and the findings of the run that is going on.
 *
 * The first run is the baseline: every serious or critical axe violation and
 * every horizontal page scroll that exists today is written to
 * web/qa/baseline.json (read by the suite) and web/qa/BASELINE.md (read by
 * people). `npm run qa:ui` then fails only on a finding that is not in that
 * list, so the suite is green on today's state and red on a regression, and the
 * debt it holds is written down instead of being fixed in the same breath.
 *
 * Findings are collected per worker in `.artifacts/findings/*.jsonl` and merged
 * by global-teardown.ts when the run was started with `--update`.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))

export const QA_DIR = here
export const SCREENSHOT_DIR = path.join(here, 'screenshots')
export const BASELINE_JSON = path.join(here, 'baseline.json')
export const BASELINE_MD = path.join(here, 'BASELINE.md')
export const FINDINGS_DIR = path.join(here, '.artifacts', 'findings')

export type FindingKind = 'axe' | 'hscroll'

export interface Finding {
  kind: FindingKind
  /** The screen's tab id, or `<role>/<tab>` when the role is not the admin. */
  screen: string
  role: string
  viewport: string
  lang: string
  skin: string
  /** axe rule id, for kind 'axe'. */
  rule?: string
  /** axe impact, for kind 'axe'. */
  impact?: string
  /** One line a person can act on: node counts, selectors, pixel widths. */
  detail: string
}

export interface BaselineEntry {
  key: string
  kind: FindingKind
  screen: string
  rule?: string
  impact?: string
  detail: string
  /** Where it was first seen, so a person can go and look at it. */
  first: string
}

/**
 * What makes two findings the same finding.
 *
 * An axe rule is recorded per screen: it is the same defect whether it shows at
 * 360 or 1366, in Arabic or in English, so a fix clears it everywhere at once.
 * A horizontal scroll is recorded per screen and viewport, because that is the
 * condition that causes it.
 */
export function keyOf(finding: Finding): string {
  return finding.kind === 'axe'
    ? `${finding.screen}|axe|${finding.rule ?? ''}`
    : `${finding.screen}|hscroll|${finding.viewport}`
}

export function isUpdateMode(): boolean {
  return process.env.QA_UI_UPDATE === '1'
}

export function screenLabel(role: string, tab: string): string {
  return role === 'admin' ? tab : `${role}/${tab}`
}

let cached: Map<string, BaselineEntry> | null = null

/** The recorded baseline, read once per worker. */
export function readBaseline(): Map<string, BaselineEntry> {
  if (cached !== null) return cached
  const entries = new Map<string, BaselineEntry>()
  if (fs.existsSync(BASELINE_JSON)) {
    const body = JSON.parse(fs.readFileSync(BASELINE_JSON, 'utf8')) as { entries?: BaselineEntry[] }
    for (const entry of body.entries ?? []) entries.set(entry.key, entry)
  }
  cached = entries
  return entries
}

/** One line per finding, appended to this worker's file. */
export function recordFinding(finding: Finding): void {
  fs.mkdirSync(FINDINGS_DIR, { recursive: true })
  const worker = process.env.TEST_WORKER_INDEX ?? '0'
  fs.appendFileSync(path.join(FINDINGS_DIR, `worker-${worker}.jsonl`), `${JSON.stringify(finding)}\n`)
}

export function readFindings(): Finding[] {
  if (!fs.existsSync(FINDINGS_DIR)) return []
  const findings: Finding[] = []
  for (const name of fs.readdirSync(FINDINGS_DIR)) {
    if (!name.endsWith('.jsonl')) continue
    const body = fs.readFileSync(path.join(FINDINGS_DIR, name), 'utf8')
    for (const line of body.split('\n')) {
      if (line.trim() !== '') findings.push(JSON.parse(line) as Finding)
    }
  }
  return findings
}

/** The screenshots directory, created on first use. */
export function screenshotDir(): string {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
  return SCREENSHOT_DIR
}
