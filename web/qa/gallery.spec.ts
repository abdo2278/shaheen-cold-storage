/**
 * The component gallery in a real browser: the behaviour a unit test cannot see.
 *
 * A dialog that does not trap the focus, does not close on Esc, or does not give
 * the focus back is a dialog that a keyboard user cannot leave; a toast that is
 * not announced, or never leaves, is noise. Both are checked here on the hidden
 * gallery page, which shows every component in one place.
 */
import { expect, test } from '@playwright/test'

const GALLERY = '/?mock=1&role=admin&tab=gallery&lang=en'

test('the gallery is reachable in mock mode and shows every section', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 800 })
  await page.goto(GALLERY)
  await expect(page.getByRole('heading', { level: 1, name: 'Component gallery' })).toBeVisible()
  for (const section of ['Buttons', 'Fields', 'Badges', 'Table', 'States', 'Dialogs', 'Toasts']) {
    await expect(page.getByRole('heading', { level: 2, name: section })).toBeVisible()
  }
})

test('a dialog traps the focus, closes on Esc and gives the focus back', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 800 })
  await page.goto(GALLERY)
  const opener = page.getByRole('button', { name: 'Open a dialog' })
  await opener.click()

  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog).toHaveAttribute('aria-modal', 'true')
  // The first thing inside takes the focus when it opens.
  const inside = await page.evaluate(() => document.querySelector('[role="dialog"]')?.contains(document.activeElement) ?? false)
  expect(inside, 'the focus moved into the dialog').toBe(true)

  // Tab from the last control comes back to the first, and never leaves.
  for (let press = 0; press < 6; press += 1) {
    await page.keyboard.press('Tab')
    const stillInside = await page.evaluate(
      () => document.querySelector('[role="dialog"]')?.contains(document.activeElement) ?? false,
    )
    expect(stillInside, `focus stayed inside after ${press + 1} Tab`).toBe(true)
  }

  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const returned = await page.evaluate(() => document.activeElement?.textContent?.trim() ?? '')
  expect(returned).toBe('Open a dialog')
})

test('a toast is announced politely and leaves by itself', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto(GALLERY)
  await page.getByRole('button', { name: 'Success toast' }).click()
  const toast = page.locator('.toast')
  await expect(toast).toHaveCount(1)
  await expect(toast).toContainText('Saved.')
  await expect(page.locator('.toast-stack')).toHaveAttribute('aria-live', 'polite')
  // Five seconds, then gone.
  await expect(toast).toHaveCount(0, { timeout: 8000 })
})

test('a toast with an undo runs the undo', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto(GALLERY)
  await page.getByRole('button', { name: 'Toast with undo' }).click()
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('.toast')).toContainText('Undone.')
})
