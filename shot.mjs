import { chromium } from 'playwright'
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
async function shoot(width, height, tab, file, extra) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto('http://127.0.0.1:4173/?mock=1' + (extra ?? ''), { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  if (tab) {
    const link = page.getByRole('link', { name: tab }).first()
    const btn = page.getByRole('button', { name: tab }).first()
    if (await link.count()) await link.click()
    else if (await btn.count()) await btn.click()
    await page.waitForTimeout(900)
  }
  await page.screenshot({ path: file, fullPage: false })
  console.log(file, 'errors:', errors.length ? errors : 'none')
  await page.close()
}
await shoot(1440, 900, 'المخزون', '/downloads/stock-1440.png')
await shoot(390, 844, 'المخزون', '/downloads/stock-390.png')
await shoot(1440, 900, 'الموافقات', '/downloads/approvals-1440.png')
await browser.close()
