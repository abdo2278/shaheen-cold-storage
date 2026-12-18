#!/usr/bin/env node
/**
 * The three rules the screens have to keep, checked by a machine.
 *
 *   node web/scripts/check-ui-rules.mjs          fail on a violation
 *   node web/scripts/check-ui-rules.mjs --list   print every violation, do not fail
 *
 * 1. No colour written anywhere but the token files. A hex value in a .tsx or a
 *    .css outside web/src/styles/tokens.css and web/src/styles/print.css is a
 *    colour that does not follow the light and dark skins.
 * 2. No inline `style={{ … }}` in a .tsx. A rule belongs in a class that uses
 *    tokens; the one exception is a value the layout computes at run time (a
 *    progress width), which is passed through a CSS variable instead. A line
 *    carrying a `// ui-allow-inline` comment is allowed and says why.
 * 3. No raw `window.confirm`, `window.alert` or `window.prompt`: the app asks
 *    with its own ConfirmDialog so the question looks like the rest of the app
 *    and can be read out by a screen reader.
 *
 * It runs as part of `npm run typecheck:web`.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const webDir = path.resolve(here, '..')
const srcDir = path.join(webDir, 'src')

const TOKEN_FILES = new Set([
  path.join(srcDir, 'styles', 'tokens.css'),
  path.join(srcDir, 'styles', 'print.css'),
])

/** Every file under src/ with one of these extensions. */
function walk(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    const stats = statSync(full)
    if (stats.isDirectory()) out.push(...walk(full))
    else if (/\.(tsx|ts|css)$/.test(name)) out.push(full)
  }
  return out
}

const HEX = /#[0-9a-fA-F]{3,8}\b/
const INLINE_STYLE = /style=\{\{/
const RAW_DIALOG = /\bwindow\.(confirm|alert|prompt)\s*\(/

const violations = []

for (const file of walk(srcDir)) {
  const relative = path.relative(webDir, file).split(path.sep).join('/')
  const lines = readFileSync(file, 'utf8').split('\n')
  const isTokenFile = TOKEN_FILES.has(file)
  const isTsx = file.endsWith('.tsx')

  lines.forEach((line, index) => {
    const where = `${relative}:${index + 1}`
    if (!isTokenFile && HEX.test(line)) {
      violations.push({ rule: 'hex-colour', where, text: line.trim().slice(0, 120) })
    }
    if (isTsx && INLINE_STYLE.test(line) && !line.includes('ui-allow-inline')) {
      violations.push({ rule: 'inline-style', where, text: line.trim().slice(0, 120) })
    }
    if (isTsx && RAW_DIALOG.test(line)) {
      violations.push({ rule: 'raw-dialog', where, text: line.trim().slice(0, 120) })
    }
  })
}

const list = process.argv.includes('--list')
if (violations.length === 0) {
  console.log('ui rules: no violations.')
  process.exit(0)
}

const byRule = violations.reduce((counts, violation) => {
  counts[violation.rule] = (counts[violation.rule] ?? 0) + 1
  return counts
}, {})

for (const violation of violations) {
  console.error(`${violation.where}  ${violation.rule}  ${violation.text}`)
}
console.error(
  `\nui rules: ${violations.length} violation(s) — ` +
    Object.entries(byRule)
      .map(([rule, count]) => `${count} ${rule}`)
      .join(', '),
)
process.exit(list ? 0 : 1)
