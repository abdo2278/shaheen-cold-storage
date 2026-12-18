/**
 * Writes the baseline after a `--update` run, and says what happened after any
 * run.
 *
 * The two files it writes are the two audiences of the same list: baseline.json
 * is what the suite reads back, BASELINE.md is what a person reads.
 */
import fs from 'node:fs'
import {
  BASELINE_JSON,
  BASELINE_MD,
  isUpdateMode,
  keyOf,
  readFindings,
  type BaselineEntry,
  type Finding,
} from './baseline'
import { LANGS, ROLES, SKINS, VIEWPORTS, screensFor, variantsFor } from './screens'

function combinations(): number {
  // A screen that draws several sections behind a picker (the reports page) is
  // walked once per section, so it counts once per section here too.
  const screens = ROLES.reduce(
    (total, role) =>
      total + screensFor(role).reduce((count, screen) => count + variantsFor(screen.tab).length, 0),
    0,
  )
  return screens * VIEWPORTS.length * LANGS.length * SKINS.length
}

function merge(findings: Finding[]): BaselineEntry[] {
  const ordered = [...findings].sort((a, b) => {
    const left = keyOf(a)
    const right = keyOf(b)
    if (left !== right) return left < right ? -1 : 1
    return `${a.viewport}${a.lang}${a.skin}` < `${b.viewport}${b.lang}${b.skin}` ? -1 : 1
  })
  const entries = new Map<string, BaselineEntry>()
  for (const finding of ordered) {
    const key = keyOf(finding)
    if (entries.has(key)) continue
    entries.set(key, {
      key,
      kind: finding.kind,
      screen: finding.screen,
      ...(finding.rule === undefined ? {} : { rule: finding.rule }),
      ...(finding.impact === undefined ? {} : { impact: finding.impact }),
      detail: finding.detail,
      first: `${finding.viewport} · ${finding.lang} · ${finding.skin}`,
    })
  }
  return [...entries.values()]
}

function markdown(entries: BaselineEntry[], total: number): string {
  const axe = entries.filter((entry) => entry.kind === 'axe')
  const scroll = entries.filter((entry) => entry.kind === 'hscroll')
  const lines: string[] = []
  lines.push('# UI baseline: screenshots, accessibility and sideways scroll')
  lines.push('')
  lines.push(
    `Recorded by \`npm run qa:ui:update\` on ${new Date().toISOString().slice(0, 10)} from ${total} combinations ` +
      `(${ROLES.map((role) => `${role} ${screensFor(role).length}`).join(', ')} screens × ` +
      `${VIEWPORTS.map((viewport) => viewport.id).join(', ')} × ${LANGS.join('/')} × ${SKINS.join('/')}).`,
  )
  lines.push('')
  lines.push(
    '`npm run qa:ui` fails on a serious or critical axe violation, and on a page that scrolls sideways, ' +
      'unless it is listed below. This list is known debt, not permission: fix a finding, run ' +
      '`npm run qa:ui:update`, and it disappears from here. A new finding that is not on this list fails the run.',
  )
  lines.push('')
  lines.push(`## Accessibility: serious and critical (${axe.length})`)
  lines.push('')
  if (axe.length === 0) {
    lines.push('None recorded.')
  } else {
    lines.push('| Screen | Rule | Impact | First seen | Detail |')
    lines.push('| --- | --- | --- | --- | --- |')
    for (const entry of axe) {
      lines.push(
        `| ${entry.screen} | \`${entry.rule ?? ''}\` | ${entry.impact ?? ''} | ${entry.first} | ${entry.detail.replace(/\|/g, '\\|')} |`,
      )
    }
  }
  lines.push('')
  lines.push(`## Page scrolls sideways (${scroll.length})`)
  lines.push('')
  if (scroll.length === 0) {
    lines.push('None recorded.')
  } else {
    lines.push('| Screen | Width | First seen | Detail |')
    lines.push('| --- | --- | --- | --- |')
    for (const entry of scroll) {
      lines.push(`| ${entry.screen} | ${entry.first.split(' · ')[0]} | ${entry.first} | ${entry.detail.replace(/\|/g, '\\|')} |`)
    }
  }
  lines.push('')
  lines.push('## Not covered yet')
  lines.push('')
  lines.push(
    '- Only the mock mode (`?mock=1`) is walked: real data, real empty states and the sign-in screen are not.',
  )
  lines.push(
    '- Only the top of each screen is asserted; dialogs, the More sheet and the print previews are not opened.',
  )
  lines.push('- Colour contrast on the printed sheets (print.css) is not measured.')
  lines.push('')
  return lines.join('\n')
}

export default async function globalTeardown(): Promise<void> {
  const findings = readFindings()
  const entries = merge(findings)
  const total = combinations()
  if (isUpdateMode()) {
    fs.writeFileSync(
      BASELINE_JSON,
      `${JSON.stringify({ generatedAt: new Date().toISOString(), combinations: total, entries }, null, 2)}\n`,
    )
    fs.writeFileSync(BASELINE_MD, markdown(entries, total))
    console.log(
      `\nqa:ui baseline written: ${entries.length} finding(s) recorded ` +
        `(${entries.filter((entry) => entry.kind === 'axe').length} accessibility, ` +
        `${entries.filter((entry) => entry.kind === 'hscroll').length} sideways scroll) ` +
        `from ${findings.length} combination finding(s) across ${total} combinations.`,
    )
    console.log('  web/qa/BASELINE.md   web/qa/baseline.json')
    return
  }
  console.log(
    `\nqa:ui checked ${total} combinations; ${findings.length} finding(s) recorded, all of them in web/qa/BASELINE.md.`,
  )
}
