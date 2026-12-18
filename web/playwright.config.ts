/**
 * The visual and accessibility suite (owner's brief, 2026-12-18).
 *
 * It runs against the Vite dev server in mock mode (`?mock=1`), so no database
 * and no API are needed: every screen is opened from the fixtures the app
 * already carries for screenshots. The server is started here, on 127.0.0.1,
 * exactly as `npm run dev:web` starts it.
 *
 * Run it with `npm run qa:ui` (fails on new problems) or `npm run qa:ui:update`
 * (rewrites the screenshots and the recorded baseline). Both go through
 * web/qa/run.mjs so the same command works in PowerShell and in a POSIX shell.
 */
import { availableParallelism } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, devices } from '@playwright/test'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '..')
const port = Number(process.env.QA_PORT ?? 5173)
const baseURL = `http://127.0.0.1:${port}`

export default defineConfig({
  testDir: path.join(here, 'qa'),
  testMatch: /.*\.spec\.ts$/,
  globalSetup: path.join(here, 'qa', 'global-setup.ts'),
  globalTeardown: path.join(here, 'qa', 'global-teardown.ts'),
  outputDir: path.join(here, 'qa', '.artifacts'),
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  // One worker per core the machine gives us, capped at four: each test is a page
  // load and an axe pass, and more workers than cores only adds waiting. On a
  // one-core machine the old fixed four made every test slower than the ninety
  // seconds it is allowed, so the suite failed for its own scheduling rather than
  // for a finding (owner, 2026-12-18: a suite that fails on a small machine
  // teaches people to ignore it). `QA_WORKERS` still overrides both.
  workers: Number(process.env.QA_WORKERS ?? Math.max(1, Math.min(4, availableParallelism()))),
  timeout: 90_000,
  expect: { timeout: 20_000 },
  reporter: [['list']],
  use: {
    baseURL,
    colorScheme: 'light',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
    // The product is Arabic-first; the suite sets the language per case, and
    // this only keeps the browser's own UI strings stable.
    locale: 'en-US',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 800 } },
    },
  ],
  webServer: {
    // The same command as `npm run dev:web`, from the repository root, because
    // web/vite.config.ts sets `root: 'web'` relative to the working directory.
    command: `npx vite --config web/vite.config.ts --port ${port} --strictPort`,
    cwd: repoRoot,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
})
