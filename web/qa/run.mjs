#!/usr/bin/env node
/**
 * The one way to run the visual suite, from PowerShell or from a POSIX shell.
 *
 * `npm run qa:ui`          checks the app against the recorded baseline
 * `npm run qa:ui:update`   rewrites the screenshots and the baseline
 *
 * Extra arguments go straight to `playwright test`, so `npm run qa:ui -- --grep permits`
 * narrows a run while working on one screen.
 */
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '..', '..')
const args = process.argv.slice(2)
const update = args.includes('--update')
const forwarded = args.filter((argument) => argument !== '--update')

const child = spawn(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['playwright', 'test', '--config', path.join(here, '..', 'playwright.config.ts'), ...forwarded],
  {
    cwd: repoRoot,
    stdio: 'inherit',
    env: { ...process.env, QA_UI_UPDATE: update ? '1' : '0' },
    shell: process.platform === 'win32',
  },
)

child.on('exit', (code, signal) => {
  if (signal !== null) {
    console.error(`qa:ui stopped by ${signal}`)
    process.exit(1)
  }
  process.exit(code ?? 1)
})
