/**
 * The smoke suite: every screen, every role that may open it, three widths, two
 * languages, two skins.
 *
 * For each combination it takes a full-page screenshot into web/qa/screenshots,
 * runs axe, and checks that the page does not scroll sideways. It fails on a
 * serious or critical axe violation and on a horizontal page scroll, unless that
 * exact finding is already recorded in web/qa/baseline.json (see baseline.ts).
 *
 * It runs against the Vite dev server in mock mode: no database, no API.
 */
import fs from 'node:fs'
import path from 'node:path'
import { test as base, expect, type BrowserContext, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import {
  LANGS,
  REPORT_SECTIONS,
  ROLES,
  SKINS,
  VIEWPORTS,
  screensFor,
  screenshotName,
  variantsFor,
  type Lang,
  type Skin,
} from './screens'
import {
  isUpdateMode,
  keyOf,
  readBaseline,
  recordFinding,
  screenLabel,
  screenshotDir,
  type Finding,
} from './baseline'

/** The one heading only the Home screen has; if a deep link lands on it, the
 *  shell refused the screen and we are looking at the wrong page. */
const HOME_TITLE: Record<string, string> = { ar: 'الرئيسية', en: 'Home' }

interface PagePool {
  pageFor(lang: Lang, skin: Skin): Promise<Page>
}

/**
 * One browser context per language and skin, shared by the tests in a worker.
 * A fresh context per test would re-download the whole module graph for every
 * screenshot; the app is stateless between navigations, so the contexts are
 * reused and the page is only re-navigated.
 */
const test = base.extend<{}, { pool: PagePool }>({
  pool: [
    async ({ browser }, use) => {
      const open = new Map<string, { context: BrowserContext; page: Page }>()
      await use({
        async pageFor(lang, skin) {
          const id = `${lang}-${skin}`
          const existing = open.get(id)
          if (existing !== undefined) return existing.page
          const context = await browser.newContext({
            colorScheme: 'light',
            reducedMotion: 'reduce',
            viewport: { width: 1366, height: 800 },
          })
          await context.addInitScript(
            ([language, theme]) => {
              window.localStorage.setItem('shaheen.lang', language)
              window.localStorage.setItem('shaheen.skin', theme)
            },
            [lang, skin],
          )
          const page = await context.newPage()
          open.set(id, { context, page })
          return page
        },
      })
      for (const entry of open.values()) await entry.context.close()
    },
    { scope: 'worker' },
  ],
})

/** Wait until the screen has drawn its data and its font. */
async function settle(page: Page): Promise<void> {
  await page.waitForSelector('main', { state: 'attached' })
  await page
    .waitForFunction(() => document.querySelectorAll('.skeleton').length === 0, undefined, {
      timeout: 15_000,
    })
    .catch(() => undefined)
  await page.evaluate(() => document.fonts.ready.then(() => true)).catch(() => undefined)
  await page
    .evaluate(() =>
      Promise.all(
        Array.from(document.images)
          .filter((image) => !image.complete)
          .map(
            (image) =>
              new Promise<void>((resolve) => {
                image.addEventListener('load', () => resolve(), { once: true })
                image.addEventListener('error', () => resolve(), { once: true })
              }),
          ),
      ).then(() => true),
    )
    .catch(() => undefined)
  await page.waitForTimeout(150)
}

/** Serious and critical axe violations, one finding per rule. */
async function axeFindings(page: Page, screen: string, meta: Omit<Finding, 'kind' | 'screen' | 'detail' | 'rule' | 'impact'>): Promise<Finding[]> {
  const results = await new AxeBuilder({ page }).analyze()
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => ({
      kind: 'axe' as const,
      screen,
      rule: violation.id,
      impact: violation.impact ?? 'serious',
      detail: `${violation.nodes.length} node(s), first: ${violation.nodes[0]?.target.join(' ') ?? '—'} — ${violation.help}`,
      ...meta,
    }))
}

/**
 * A page that scrolls sideways is a broken phone screen. Content that is meant
 * to be wider than the screen (a wide table, a printed document) must sit in a
 * deliberate scroll container: an element with `overflow-x: auto | scroll`, or
 * one marked `data-qa-scroll`. Overflow inside one of those is not counted.
 */
async function scrollFindings(
  page: Page,
  screen: string,
  meta: Omit<Finding, 'kind' | 'screen' | 'detail' | 'rule' | 'impact'>,
): Promise<Finding[]> {
  const measured = await page.evaluate(() => {
    const insideScrollContainer = (start: Element): boolean => {
      for (let node: Element | null = start; node !== null; node = node.parentElement) {
        if (node.hasAttribute('data-qa-scroll')) return true
        const overflow = getComputedStyle(node).overflowX
        if (overflow === 'auto' || overflow === 'scroll') return true
      }
      return false
    }
    const offenders: string[] = []
    for (const element of Array.from(document.body.querySelectorAll('*'))) {
      const rect = element.getBoundingClientRect()
      if (rect.width === 0 && rect.height === 0) continue
      const past = rect.right > window.innerWidth + 1 || rect.left < -1
      if (!past || insideScrollContainer(element)) continue
      const classes =
        typeof element.className === 'string' && element.className.trim() !== ''
          ? `.${element.className.trim().split(/\s+/).slice(0, 2).join('.')}`
          : ''
      offenders.push(`${element.tagName.toLowerCase()}${classes}`)
    }
    return {
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
      offenders: Array.from(new Set(offenders)).slice(0, 5),
    }
  })
  if (measured.document <= measured.viewport + 1) return []
  const where =
    measured.offenders.length === 0
      ? 'no element outside a scroll container'
      : `outside a scroll container: ${measured.offenders.join(', ')}`
  return [
    {
      kind: 'hscroll' as const,
      screen,
      detail: `document ${measured.document}px, viewport ${measured.viewport}px; ${where}`,
      ...meta,
    },
  ]
}

for (const role of ROLES) {
  for (const screen of screensFor(role)) {
    for (const viewport of VIEWPORTS) {
      for (const lang of LANGS) {
        for (const skin of SKINS) {
          for (const variant of variantsFor(screen.tab)) {
          const label = variant === null ? screenLabel(role, screen.tab) : `${screenLabel(role, screen.tab)} › ${variant}`
          test(`${label} · ${viewport.id} · ${lang} · ${skin}`, async ({ pool }) => {
            const page = await pool.pageFor(lang, skin)
            await page.setViewportSize({ width: viewport.width, height: viewport.height })
            // ?batch=1 is the dispatch screen's own screenshot affordance: it
            // chooses the first batch that holds stock, so the form step (batch,
            // quantity, lines, header) is on screen without a click.
            const extra = variant === 'batch' ? '&batch=1' : ''
            await page.goto(`/?mock=1&role=${role}&tab=${screen.tab}&lang=${lang}${extra}`, {
              waitUntil: 'load',
            })
            await settle(page)
            // The screen's own sections: open the one this test is about, so each
            // of them is drawn, screenshotted, axe-checked and measured for a
            // sideways scroll, not only whichever one the screen opens on.
            if (variant !== null && screen.tab === 'reports') {
              const pick = page.locator('.rdoc-pick').nth(REPORT_SECTIONS.indexOf(variant as (typeof REPORT_SECTIONS)[number]))
              await pick.click()
              await settle(page)
            }

            // `qa:ui:update` refreshes the pictures; a plain check only writes
            // the one that belongs to a failure, so the run stays fast and the
            // committed evidence does not churn on every check.
            const file = path.join(
              screenshotDir(),
              screenshotName(role, screen.tab, viewport.id, lang, skin).replace(
                /\.png$/,
                variant === null ? '.png' : `-${variant}.png`,
              ),
            )
            const shot = async () => {
              await page.screenshot({ path: file, fullPage: true, animations: 'disabled', caret: 'hide' })
              return file
            }
            if (isUpdateMode()) {
              await shot()
              expect(fs.existsSync(file), `screenshot written: ${file}`).toBe(true)
            }

            if (screen.tab !== 'home') {
              const heading = (await page.locator('h1').first().textContent().catch(() => null))?.trim() ?? ''
              expect(heading, `${label} rendered Home: the shell refused the screen`).not.toBe(
                HOME_TITLE[lang],
              )
            }

            const meta = { role, viewport: viewport.id, lang, skin }
            const findings = [
              ...(await axeFindings(page, label, meta)),
              ...(await scrollFindings(page, label, meta)),
            ]

            if (isUpdateMode()) {
              for (const finding of findings) recordFinding(finding)
              return
            }

            const baseline = readBaseline()
            const unknown = findings.filter((finding) => !baseline.has(keyOf(finding)))
            if (unknown.length > 0) await shot()
            expect(
              unknown,
              `${label} · ${viewport.id} · ${lang} · ${skin} has findings that are not in web/qa/BASELINE.md:\n${unknown
                .map((finding) => `  ${finding.kind} ${finding.rule ?? ''} — ${finding.detail}`)
                .join('\n')}`,
            ).toEqual([])
          })
          }
        }
      }
    }
  }
}
