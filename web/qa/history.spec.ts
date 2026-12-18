/**
 * Navigation: the address bar, the Back button and the phone's back gesture.
 *
 * These are the rules the screens rely on (web/src/route.ts), tested where they
 * actually run: a screen is a URL, a record is a URL with an id, Back goes to the
 * screen before, a refresh keeps you where you were, and on a phone the gesture
 * closes the sheet that is open before it changes screen.
 */
import { expect, test, type Page } from '@playwright/test'

const MOCK = '?mock=1&lang=en'

async function route(page: Page): Promise<{ tab: string; id: string | null; mock: boolean }> {
  const url = new URL(page.url())
  return {
    tab: url.searchParams.get('tab') ?? 'home',
    id: url.searchParams.get('id'),
    mock: url.searchParams.has('mock'),
  }
}

/** The side navigation, on a desk. */
function nav(page: Page, label: string) {
  return page.locator('.sidenav').getByRole('button', { name: label, exact: true })
}

test('a screen change is a history entry, and Back goes back to the screen before', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 800 })
  await page.goto(`/${MOCK}`)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Home')

  await nav(page, 'Permits').click()
  await expect.poll(async () => (await route(page)).tab).toBe('permits')
  expect((await route(page)).mock, 'the address keeps the parameters it already had').toBe(true)

  await page.goBack()
  await expect.poll(async () => (await route(page)).tab).toBe('home')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Home')

  await page.goForward()
  await expect.poll(async () => (await route(page)).tab).toBe('permits')
})

test('opening a record puts its id in the address and Back returns to the list', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 800 })
  // الأصناف is a catalogue of cards since phase 3, and the card opens the item
  // page for a role that reads rather than edits: an admin's card opens the
  // editor instead, which is a different record and a different route.
  await page.goto(`/${MOCK}&role=viewer&tab=items`)
  await page.locator('.item-card').first().click()

  await expect.poll(async () => (await route(page)).tab).toBe('item')
  const opened = await route(page)
  expect(opened.id, 'the record id is in the address').not.toBeNull()

  await page.goBack()
  await expect.poll(async () => (await route(page)).tab).toBe('items')
  expect((await route(page)).id).toBeNull()
})

test('a refresh keeps the screen and the record', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 800 })
  await page.goto(`/${MOCK}&tab=permits&id=pm-1`)
  await expect(page.getByText('1043').first()).toBeVisible()

  await page.reload()
  const after = await route(page)
  expect(after.tab).toBe('permits')
  expect(after.id).toBe('pm-1')
  await expect(page.getByText('1043').first()).toBeVisible()
})

test('on a phone the back gesture closes the More sheet before it changes screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto(`/${MOCK}&tab=home`)
  await page.getByRole('button', { name: 'More' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()

  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect((await route(page)).tab, 'the screen under the sheet did not change').toBe('home')
})

test('a screen the role may not open is refused rather than drawn', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 800 })
  await page.goto(`/${MOCK}&role=viewer&tab=users`)
  await expect(page.getByText('This screen is not open to your account')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(0)
})
