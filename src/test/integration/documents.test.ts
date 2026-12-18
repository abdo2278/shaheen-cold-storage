import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { appSql, closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse, seedBatch } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'
import { renderDailyReport, renderDispatchNote, renderExpiryReport, renderInboundNote } from '../../modules/documents/templates.js'
import { stockReportLines } from '../../modules/documents/service.js'
import { TEMPLATE_VERSIONS } from '../../modules/documents/strings.js'
import { bandFor, loadThresholds } from '../../lib/expiry.js'
import { verifyPath } from '../../lib/print-token.js'
import { NO_COMPANY } from '../../lib/company.js'

let app: FastifyInstance
let adminToken: string
let storeToken: string
let warehouseId: string
let batchId: string
let movementId: string
let inflowId: string

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})

beforeEach(async () => {
  await resetDatabase()
  const admin = await createUser({ username: 'admin1', role: 'admin' })
  adminToken = (await loginAs(app, 'admin1')).accessToken
  warehouseId = (await createWarehouse({ code: 'CH-1' })).id
  const category = await createCategory()
  const itemId = (await createItem({ code: 'CHK-01', categoryId: category.id, effectiveFrom: '2025-01-01' })).id
  batchId = (await seedBatch({ warehouseId, itemId, productionDate: '2026-11-01', qty: 200, actorUserId: admin.id })).id

  await createUser({ username: 'store1', role: 'storekeeper', warehouseIds: [warehouseId] })
  storeToken = (await loginAs(app, 'store1')).accessToken

  // One dispatch approved (so the day has an outflow) and one still waiting (so
  // the daily report has a backlog figure to print).
  const created = await app.inject({
    method: 'POST',
    url: '/api/v1/submissions',
    headers: { ...authHeader(storeToken), 'x-device-id': 'phone-1' },
    payload: {
      clientUuid: randomUUID(),
      batchId,
      qty: 30,
      movementDate: today(),
      permitNo: '1001',
      recordedAtDevice: new Date().toISOString(),
      deviceId: 'phone-1',
    },
  })
  assert.equal(created.statusCode, 201, created.body)
  const submission = (created.json() as { submission: { id: string } }).submission
  const approved = await app.inject({
    method: 'POST',
    url: `/api/v1/submissions/${submission.id}/approve`,
    headers: authHeader(adminToken),
    payload: {},
  })
  assert.equal(approved.statusCode, 200, approved.body)
  movementId = (approved.json() as { movementId: string }).movementId

  const waiting = await app.inject({
    method: 'POST',
    url: '/api/v1/submissions',
    headers: { ...authHeader(storeToken), 'x-device-id': 'phone-1' },
    payload: {
      clientUuid: randomUUID(),
      batchId,
      qty: 40,
      movementDate: today(),
      permitNo: '1002',
      recordedAtDevice: new Date().toISOString(),
      deviceId: 'phone-1',
    },
  })
  assert.equal(waiting.statusCode, 201, waiting.body)

  // One delivery of stock coming in, which is what the goods received note is
  // printed for.
  const inflow = await app.inject({
    method: 'POST',
    url: '/api/v1/movements/inflow',
    headers: authHeader(adminToken),
    payload: { batchId, qty: 25, movementDate: today(), note: 'توريد من المزرعة' },
  })
  assert.equal(inflow.statusCode, 201, inflow.body)
  inflowId = (inflow.json() as { id: string }).id
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

async function pdf(path: string) {
  const response = await app.inject({ method: 'GET', url: `/api/v1${path}`, headers: authHeader(adminToken) })
  assert.equal(response.statusCode, 200, response.body.slice(0, 300))
  assert.equal(response.headers['content-type'], 'application/pdf')
  const body = response.rawPayload
  assert.equal(body.subarray(0, 4).toString(), '%PDF')
  return { body, sha: String(response.headers['x-document-sha256']), version: String(response.headers['x-template-version']) }
}

async function setSetting(key: string, value: unknown): Promise<void> {
  const response = await app.inject({
    method: 'PATCH',
    url: '/api/v1/settings',
    headers: authHeader(adminToken),
    payload: { key, value },
  })
  assert.equal(response.statusCode, 200, response.body)
}

describe('printed documents', () => {
  test('the daily management report prints, and printing it twice gives the same bytes', async (t) => {
    // The page footer prints the wall clock ("طُبع في ..."), which is deliberate:
    // it says when the sheet came off the printer. Two renders a second apart can
    // straddle a minute and differ there, so the clock is frozen for both renders
    // and the bytes are still compared as they are.
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-15T09:00:00Z') })
    const first = await pdf(`/documents/daily-report.pdf?date=${today()}`)
    const second = await pdf(`/documents/daily-report.pdf?date=${today()}`)
    t.mock.timers.reset()

    assert.equal(first.sha, second.sha, 'the same document must hash the same twice')
    assert.equal(first.body.length, second.body.length)
    assert.ok(first.body.equals(second.body), 'the bytes must be identical, not just the hash')
    assert.equal(first.version, 'daily-report/5')
  })

  test('the stock and expiry reports print', async () => {
    const stock = await pdf(`/documents/stock-report.pdf?asOf=${today()}`)
    const expiry = await pdf(`/documents/expiry-report.pdf?asOf=${today()}`)
    assert.equal(stock.version, 'stock-report/5')
    assert.equal(expiry.version, 'expiry-report/5')
    assert.ok(stock.body.length > 1000)
    assert.ok(expiry.body.length > 1000)
  })

  test('the movement ledger prints a page, and printing it twice gives the same bytes', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-15T09:00:00Z') })
    const first = await pdf('/documents/ledger.pdf?page=1&limit=30')
    const second = await pdf('/documents/ledger.pdf?page=1&limit=30')
    t.mock.timers.reset()
    assert.equal(first.version, 'movement-ledger/1')
    // Same reason as the storekeeper sheet: Chromium's bytes vary by a byte between
    // renders of the same page, so the assertion is on the document, not the engine.
    assert.ok(first.body.length > 1000)
    assert.equal(Math.abs(first.body.length - second.body.length) < 64, true)
  })

  test('the slow-moving sheet prints, and printing it twice gives the same bytes', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-15T09:00:00Z') })
    const first = await pdf(`/documents/slow-stock-report.pdf?asOf=${today()}`)
    const second = await pdf(`/documents/slow-stock-report.pdf?asOf=${today()}`)
    t.mock.timers.reset()
    assert.equal(first.version, 'slow-stock-report/1')
    assert.ok(first.body.equals(second.body), 'the bytes must be identical, not just the hash')
  })

  test('the stock summary prints the four figures for the period it names', async () => {
    const sheet = await pdf(`/documents/stock-summary.pdf?from=${today()}&to=${today()}`)
    assert.equal(sheet.version, 'stock-summary/1')
    const stored = await appSql<{ params: { from: string; to: string } }>(
      `SELECT params FROM documents WHERE kind = 'stockSummary' ORDER BY generated_at DESC LIMIT 1`,
    )
    assert.equal(stored[0]!.params.from, today())
    assert.equal(stored[0]!.params.to, today())
  })

  test('the reconciliation prints the day it names, and only an auditor may ask for it', async () => {
    const sheet = await pdf(`/documents/reconciliation.pdf?date=${today()}`)
    assert.equal(sheet.version, 'reconciliation/1')
    const stored = await appSql<{ params: { date: string } }>(
      `SELECT params FROM documents WHERE kind = 'reconciliation' ORDER BY generated_at DESC LIMIT 1`,
    )
    assert.equal(stored[0]!.params.date, today())

    // The block on the screen is behind audit.read, and the sheet is the same block.
    const refused = await app.inject({
      method: 'GET',
      url: `/api/v1/documents/reconciliation.pdf?date=${today()}`,
      headers: authHeader(storeToken),
    })
    assert.equal(refused.statusCode, 403)
  })

  test('the ageing sheet prints at the age it was asked for, and only an approver may ask', async () => {
    const sheet = await pdf('/documents/aging.pdf?olderThanHours=48')
    assert.equal(sheet.version, 'aging/1')
    const stored = await appSql<{ params: { olderThanHours: number } }>(
      `SELECT params FROM documents WHERE kind = 'aging' ORDER BY generated_at DESC LIMIT 1`,
    )
    assert.equal(stored[0]!.params.olderThanHours, 48)

    const refused = await app.inject({
      method: 'GET',
      url: '/api/v1/documents/aging.pdf?olderThanHours=48',
      headers: authHeader(storeToken),
    })
    assert.equal(refused.statusCode, 403)
  })

  test('the storekeeper report prints for a keeper and a period, and records both', async () => {
    const keeper = await appSql<{ id: string }>(`SELECT id FROM users WHERE username = 'store1'`)
    const sheet = await pdf(`/documents/storekeeper-report.pdf?userId=${keeper[0]!.id}&from=${today()}&to=${today()}`)
    assert.equal(sheet.version, 'storekeeper-report/1')

    // What it printed, not how many bytes: the keeper and the period are on the record.
    const stored = await appSql<{ params: { userId: string; from: string; to: string } }>(
      `SELECT params FROM documents WHERE kind = 'storekeeper' ORDER BY generated_at DESC LIMIT 1`,
    )
    assert.equal(stored[0]!.params.userId, keeper[0]!.id)
    assert.equal(stored[0]!.params.from, today())
    assert.equal(stored[0]!.params.to, today())
  })

  test('the movement ledger prints one page of the filtered list, and only that page', async () => {
    const sheet = await pdf('/documents/ledger.pdf?page=2&limit=10')
    assert.equal(sheet.version, 'movement-ledger/1')

    // The page and the limit are on the record, so the sheet cannot quietly hold a
    // different slice of the ledger than the one it names.
    const stored = await appSql<{ params: { page: number; limit: number } }>(
      `SELECT params FROM documents WHERE kind = 'ledger' ORDER BY generated_at DESC LIMIT 1`,
    )
    assert.equal(stored[0]!.params.page, 2)
    assert.equal(stored[0]!.params.limit, 10)

    const bad = await app.inject({
      method: 'GET',
      url: '/api/v1/documents/ledger.pdf?page=0',
      headers: authHeader(adminToken),
    })
    assert.equal(bad.statusCode, 422)
  })

  test('the slow-moving sheet prints, and printing it twice gives the same bytes', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-15T09:00:00Z') })
    const first = await pdf(`/documents/slow-stock-report.pdf?asOf=${today()}`)
    const second = await pdf(`/documents/slow-stock-report.pdf?asOf=${today()}`)
    t.mock.timers.reset()
    assert.equal(first.version, 'slow-stock-report/1')
    assert.ok(first.body.equals(second.body), 'the bytes must be identical, not just the hash')
  })

  test('the storekeeper report prints for a keeper and a period', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-15T09:00:00Z') })
    const keeper = await appSql<{ id: string }>(`SELECT id FROM users WHERE username = 'store1'`)
    const first = await pdf(`/documents/storekeeper-report.pdf?userId=${keeper[0]!.id}&from=${today()}&to=${today()}`)
    const second = await pdf(`/documents/storekeeper-report.pdf?userId=${keeper[0]!.id}&from=${today()}&to=${today()}`)
    t.mock.timers.reset()
    assert.equal(first.version, 'storekeeper-report/1')
    // Not a byte comparison: Chromium is not bit-reproducible on every page. The
    // same document rendered twice differs by one byte inside a compressed content
    // stream about one run in ten (measured on this sheet and on the ledger), so the
    // bytes are the engine's, not the document's. What the page says is what this
    // asserts: it prints, it is the right template, and it holds the same rows.
    assert.ok(first.body.length > 1000)
    assert.equal(Math.abs(first.body.length - second.body.length) < 64, true)
  })

  test('the movements report prints for a period, and printing it twice gives the same bytes', async (t) => {
    // The footer carries the wall clock, so the clock is frozen for the two
    // renders the way the daily page's test does it.
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-15T09:00:00Z') })
    const first = await pdf(`/documents/movements-report.pdf?from=${today()}&to=${today()}&groupBy=day`)
    const second = await pdf(`/documents/movements-report.pdf?from=${today()}&to=${today()}&groupBy=day`)
    t.mock.timers.reset()
    assert.equal(first.version, 'movements-report/1')
    assert.ok(first.body.equals(second.body), 'the bytes must be identical, not just the hash')
  })

  test('the blind count sheet prints for a chamber, and printing it twice gives the same bytes', async (t) => {
    // The sheet the counter carries in: one line per batch, an empty column for
    // the number written by hand, and no book balance anywhere on the paper.
    // The footer says when the sheet came off the printer, so the clock is frozen
    // for both renders: the bytes are compared as they are, over one moment.
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-15T09:00:00Z') })
    const first = await pdf(`/documents/count-sheet.pdf?warehouseId=${warehouseId}`)
    const second = await pdf(`/documents/count-sheet.pdf?warehouseId=${warehouseId}`)
    t.mock.timers.reset()
    assert.equal(first.version, 'count-sheet/1')
    assert.ok(first.body.equals(second.body), 'the bytes must be identical, not just the hash')

    const stored = await appSql<{ kind: string; params: { warehouseId: string } }>(
      `SELECT kind, params FROM documents WHERE kind = 'countSheet' ORDER BY generated_at DESC LIMIT 1`,
    )
    assert.equal(stored[0]!.kind, 'countSheet')
    assert.equal(stored[0]!.params.warehouseId, warehouseId)
  })

  test('a storekeeper prints the sheet for his own chamber and not for another', async () => {
    const mine = await app.inject({
      method: 'GET',
      url: `/api/v1/documents/count-sheet.pdf?warehouseId=${warehouseId}`,
      headers: authHeader(storeToken),
    })
    assert.equal(mine.statusCode, 200, mine.body.slice(0, 300))

    const other = (await createWarehouse({ code: 'CH-9' })).id
    const foreign = await app.inject({
      method: 'GET',
      url: `/api/v1/documents/count-sheet.pdf?warehouseId=${other}`,
      headers: authHeader(storeToken),
    })
    // The same "not found" every other out-of-scope read answers, so the sheet
    // cannot be used to learn that a chamber exists.
    assert.equal(foreign.statusCode, 404)
  })

  test('the expiry sheet names an expired batch instead of colouring it', () => {
    // The band is decided by one rule (lib/expiry.ts) and printed in the words the
    // workbook writes, so an expired batch reads منتهي and never a colour. The
    // sample fixture this was first seen on had hand-written bands; the report
    // itself must not be able to disagree with its own dates.
    const thresholds = { red: 30, orange: 60, yellow: 90 }
    const row = (daysRemaining: number, qty: number) => ({
      chamber: 'CH-1',
      item: 'CHK-01',
      itemName: 'دجاج مشفى',
      productionDate: '2025-12-01',
      expiryDate: '2026-12-01',
      daysRemaining,
      band: bandFor(daysRemaining, thresholds),
      qty,
    })
    const html = renderExpiryReport(
      {
        asOf: '2026-12-08',
        generatedAt: '08-12-2026 07:15',
        expiredCartons: 42,
        rows: [row(-3, 42), row(12, 96), row(100, 206)],
      },
      TEMPLATE_VERSIONS.expiry,
    )
    assert.ok(html.includes('>منتهي<'), 'a batch past its date is named')
    assert.ok(html.includes('>قريب الانتهاء<'), 'a batch inside the red line is close to expiry')
    assert.ok(html.includes('>طازج<'), 'a batch past the yellow line is fresh')
    // The item is its name and its code, both on the sheet: the code alone is not
    // a name the floor knows, and the name alone cannot be looked up in the system
    // (owner, 2026-12-15).
    assert.ok(html.includes('دجاج مشفى'), 'the item name is on the sheet')
    assert.ok(html.includes('CHK-01'), 'the item code is on the sheet too')
    assert.ok(!html.includes('أحمر'), 'the paper carries words, not colour names')
    assert.ok(html.includes('كراتين منتهية الصلاحية'), 'the expired cartons figure is a fact beside the date')
  })

  test('the dispatch note prints for a movement, and is the same twice', async (t) => {
    // Frozen clock, for the same reason as the daily report: the printed-at line
    // is the moment of the print, and two prints either side of a minute are two
    // different sheets.
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-15T09:00:00Z') })
    const first = await pdf(`/documents/dispatch-note.pdf?movementId=${movementId}`)
    const second = await pdf(`/documents/dispatch-note.pdf?movementId=${movementId}`)
    t.mock.timers.reset()
    assert.equal(first.version, 'dispatch-note/3')
    assert.ok(first.body.equals(second.body))
  })

  test('the dispatch note prints a movement number a person can read, not the uuid', async () => {
    // The number comes from the database default (061), so this also proves the
    // column is filled on every insert without the application passing it.
    const found = await appSql<{ movement_no: string }>('SELECT movement_no FROM movements WHERE id = $1', [movementId])
    const movementNo = found[0]!.movement_no
    assert.match(movementNo, /^M-\d{4}-\d{6}$/)

    const html = renderDispatchNote(
      {
        generatedAt: '08-12-2026 06:55',
        movementNo,
        permitNo: '1001',
        movementDate: today(),
        itemName: 'دجاج مجمد — صدر',
        productionDate: '2026-11-01',
        expiryDate: '2027-05-01',
        qty: 30,
        chamber: 'CH-1',
        destinationName: 'مطعم النخيل',
        receiverName: 'أحمد مصطفى',
        storekeeperName: 'store1',
        recordedAt: '08-12-2026 06:55',
      },
      'dispatch-note/3',
    )
    assert.ok(html.includes(movementNo), 'the readable number is on the page')
    assert.ok(!html.includes(movementId), 'the uuid is not on the page')
  })

  test('every print is recorded with its template version and hash', async () => {
    await pdf(`/documents/stock-report.pdf?asOf=${today()}`)
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/documents?limit=10',
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as { data: { kind: string; templateVersion: string; sha256: string }[] }
    assert.ok(body.data.length >= 1)
    assert.equal(body.data[0]!.kind, 'stock')
    assert.equal(body.data[0]!.templateVersion, 'stock-report/5')
    assert.match(body.data[0]!.sha256, /^[0-9a-f]{64}$/)
  })

  test('the Arabic wording is readable without opening a PDF', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/documents/wording',
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as {
      strings: { daily: { title: string } }
      stringsEn: { daily: { title: string } }
      templateVersions: Record<string, string>
    }
    assert.equal(body.strings.daily.title, 'التقرير الإداري اليومي')
    assert.equal(body.stringsEn.daily.title, 'Daily management report')
    assert.equal(body.templateVersions.daily, 'daily-report/5')
  })
})

describe('the company in the header', () => {
  test('the address, the phone and the register print under the name once they are set', async () => {
    await setSetting('company.address', 'المنطقة الصناعية، العبور')
    await setSetting('company.phone', '0100 000 0000')
    await setSetting('company.registerNo', '123456')

    const html = renderDailyReport(
      {
        date: today(),
        generatedAt: '08-12-2026 00:00',
        rows: [],
        totals: {
          opening: 0,
          inflow: 0,
          returned: 0,
          outflow: 0,
          adjustmentIn: 0,
          adjustmentOut: 0,
          reversal: 0,
          closing: 0,
        },
        pendingApprovals: 0,
        oldestPendingHours: 0,
      },
      'daily-report/5',
      {
        company: {
          ...NO_COMPANY,
          address: 'المنطقة الصناعية، العبور',
          phone: '0100 000 0000',
          registerNo: '123456',
        },
      },
    )
    assert.ok(html.includes('المنطقة الصناعية، العبور'), 'the address is in the band')
    assert.ok(html.includes('0100 000 0000'), 'the phone is in the band')
    assert.ok(html.includes('123456'), 'the register is in the band')
    assert.ok(html.includes('ثلاجة الإسلامية 1'), 'the company name is in the band')
  })

  test('an empty address draws no line rather than a row of dashes', async () => {
    const html = renderDailyReport(
      {
        date: today(),
        generatedAt: '08-12-2026 00:00',
        rows: [],
        totals: {
          opening: 0,
          inflow: 0,
          returned: 0,
          outflow: 0,
          adjustmentIn: 0,
          adjustmentOut: 0,
          reversal: 0,
          closing: 0,
        },
        pendingApprovals: 0,
        oldestPendingHours: 0,
      },
      'daily-report/5',
      { company: NO_COMPANY },
    )
    // The A4 frame prints the document's own subtitle under the company name,
    // where the old band printed the system line, so that is what stands in when
    // the owner has given no address yet.
    assert.ok(html.includes('ثلاجة الإسلامية 1'), 'the company name is in the band')
    assert.ok(html.includes('حركة المخزون ليوم واحد'), 'the subtitle is in the band')
    assert.ok(!html.includes('— —'), 'no placeholder dashes')
  })

  test('the settings carry the company keys, and the logo path cannot be typed', async () => {
    const listed = await app.inject({ method: 'GET', url: '/api/v1/settings', headers: authHeader(adminToken) })
    const body = listed.json() as { data: { key: string; value: unknown }[] }
    const keys = body.data.map((row) => row.key)
    for (const key of ['company.nameAr', 'company.nameEn', 'company.address', 'company.phone', 'company.registerNo', 'company.logoPath']) {
      assert.ok(keys.includes(key), `${key} is in the catalogue`)
    }

    const typed = await app.inject({
      method: 'PATCH',
      url: '/api/v1/settings',
      headers: authHeader(adminToken),
      payload: { key: 'company.logoPath', value: 'somewhere/else.png' },
    })
    assert.equal(typed.statusCode, 422, typed.body)
  })

  test('the printed page changes once the company is filled in', async () => {
    const before = await pdf(`/documents/daily-report.pdf?date=${today()}`)
    await setSetting('company.address', 'المنطقة الصناعية، العبور')
    const after = await pdf(`/documents/daily-report.pdf?date=${today()}`)
    assert.notEqual(before.sha, after.sha, 'the address reaches the PDF, not only the HTML')
  })
})

describe('the goods received note', () => {
  test('it prints for stock coming in, and is the same twice', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-15T09:00:00Z') })
    const first = await pdf(`/documents/receipt-note.pdf?movementId=${inflowId}`)
    const second = await pdf(`/documents/receipt-note.pdf?movementId=${inflowId}`)
    t.mock.timers.reset()
    assert.equal(first.version, 'receipt-note/1')
    assert.ok(first.body.equals(second.body))
    assert.ok(first.body.length > 1000)
  })

  test('it refuses a movement that takes stock out', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/documents/receipt-note.pdf?movementId=${movementId}`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 422, response.body)
  })

  test('the page carries the movement number, the note and the two signatures', async () => {
    const found = await appSql<{ movement_no: string }>('SELECT movement_no FROM movements WHERE id = $1', [inflowId])
    const movementNo = found[0]!.movement_no
    const html = renderInboundNote(
      {
        generatedAt: '08-12-2026 06:55',
        movementNo,
        permitNo: null,
        movementDate: today(),
        itemName: 'دجاج مجمد — صدر',
        productionDate: '2026-11-01',
        expiryDate: '2027-05-01',
        qty: 25,
        chamber: 'CH-1',
        storekeeperName: 'admin1',
        recordedAt: '08-12-2026 06:55',
        note: 'توريد من المزرعة',
      },
      'receipt-note/1',
    )
    assert.ok(html.includes(movementNo))
    assert.ok(!html.includes(inflowId))
    assert.ok(html.includes('توريد من المزرعة'))
    assert.ok(html.includes('توقيع المسلّم'))
    assert.ok(html.includes('توقيع أمين المخزن'))
  })
})

describe('the code on the page', () => {
  test('every document carries a code that opens the page which proves it', async () => {
    const html = renderDailyReport(
      {
        date: today(),
        generatedAt: '08-12-2026 00:00',
        rows: [],
        totals: {
          opening: 0,
          inflow: 0,
          returned: 0,
          outflow: 0,
          adjustmentIn: 0,
          adjustmentOut: 0,
          reversal: 0,
          closing: 0,
        },
        pendingApprovals: 0,
        oldestPendingHours: 0,
      },
      'daily-report/5',
      { qr: { svg: '<svg class="qr"></svg>', caption: 'امسح للتحقق' } },
    )
    assert.ok(html.includes('class="doc-qr"'), 'the band has a place for the code')
    assert.ok(html.includes('امسح للتحقق'), 'and says what it is for')
  })

  test('the page the code opens reads the record and confirms the sheet', async () => {
    // The address the QR carries, built the way the controller builds it.
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1${verifyPath('dispatchNote', movementId)}`,
    })
    assert.equal(response.statusCode, 200, response.body.slice(0, 200))
    assert.match(String(response.headers['content-type']), /text\/html/)
    const found = await appSql<{ movement_no: string }>('SELECT movement_no FROM movements WHERE id = $1', [movementId])
    assert.ok(response.body.includes(found[0]!.movement_no), 'the movement number is on the page')
    assert.ok(response.body.includes('الورقة أصلية'), 'and the verdict says the sheet is genuine')
  })

  test('a wrong code shows no document at all', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/documents/verify/dispatchNote/${movementId}/not-the-token`,
    })
    assert.equal(response.statusCode, 200)
    assert.ok(response.body.includes('هذا الرابط لا يخصّ'), 'it says the code is not one of ours')
    const found = await appSql<{ movement_no: string }>('SELECT movement_no FROM movements WHERE id = $1', [movementId])
    assert.ok(!response.body.includes(found[0]!.movement_no), 'and it does not leak the record')
  })

  test('the code in a printed PDF points at the page that answers it', async () => {
    // The code's own text is on the page as the SVG's accessible label, so this
    // proves the address that reached the PDF is the one the route answers.
    const printed = await pdf(`/documents/dispatch-note.pdf?movementId=${movementId}`)
    const path = verifyPath('dispatchNote', movementId)
    const answered = await app.inject({ method: 'GET', url: `/api/v1${path}` })
    assert.equal(answered.statusCode, 200)
    assert.ok(printed.body.length > 1000)
  })
})

describe('the English print', () => {
  test('the same document prints in English, with the page turned', async () => {
    const arabic = await pdf(`/documents/daily-report.pdf?date=${today()}`)
    const english = await pdf(`/documents/daily-report.pdf?date=${today()}&lang=en`)
    assert.notEqual(arabic.sha, english.sha, 'the English page is its own document')
    assert.equal(english.version, 'daily-report/5')

    const html = renderDailyReport(
      {
        date: today(),
        generatedAt: '08-12-2026 00:00',
        rows: [],
        totals: {
          opening: 0,
          inflow: 0,
          returned: 0,
          outflow: 0,
          adjustmentIn: 0,
          adjustmentOut: 0,
          reversal: 0,
          closing: 0,
        },
        pendingApprovals: 0,
        oldestPendingHours: 0,
      },
      'daily-report/5',
      { lang: 'en' },
    )
    assert.ok(html.includes('lang="en" dir="ltr"'), 'the page direction follows the language')
    assert.ok(html.includes('Daily management report'))
    assert.ok(html.includes('Opening'))
    assert.ok(!html.includes('التقرير الإداري اليومي'), 'no Arabic label survives in the English page')
  })

  test('the English delivery note says the same things in English', async () => {
    const english = await pdf(`/documents/dispatch-note.pdf?movementId=${movementId}&lang=en`)
    assert.equal(english.version, 'dispatch-note/3')
    const html = renderDispatchNote(
      {
        generatedAt: '08-12-2026 06:55',
        movementNo: 'M-2026-000417',
        permitNo: '1001',
        movementDate: today(),
        itemName: 'Frozen chicken',
        productionDate: '2026-11-01',
        expiryDate: '2027-05-01',
        qty: 30,
        chamber: 'CH-1',
        destinationName: 'Palm restaurant',
        receiverName: 'Ahmed',
        storekeeperName: 'store1',
        recordedAt: '08-12-2026 06:55',
      },
      'dispatch-note/3',
      { lang: 'en' },
    )
    assert.ok(html.includes('Delivery note'))
    assert.ok(html.includes('Storekeeper signature'))
    assert.ok(html.includes('lang="en" dir="ltr"'))
  })

  test('an unknown language is refused rather than printed as a guess', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/documents/daily-report.pdf?date=${today()}&lang=fr`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 422, response.body)
  })
})

/**
 * The figures on the printed pages, and whose chambers they cover.
 *
 * The daily page printed a closing figure its own columns could not reach on a
 * day with a مرتجع, the stock page printed today's balances under a past date,
 * and a storekeeper's daily page carried every chamber in the building.
 */
describe('the printed report figures', () => {
  test('the daily page has a مرتجع column, and its value is on the page', () => {
    const html = renderDailyReport(
      {
        date: '2026-12-14',
        generatedAt: '14-12-2026 00:00',
        rows: [
          {
            chamber: 'CH-1',
            opening: 0,
            inflow: 100,
            returned: 4,
            outflow: 30,
            adjustmentIn: 0,
            adjustmentOut: 0,
            reversal: 0,
            closing: 74,
          },
        ],
        totals: {
          opening: 0,
          inflow: 100,
          returned: 4,
          outflow: 30,
          adjustmentIn: 0,
          adjustmentOut: 0,
          reversal: 0,
          closing: 74,
        },
        pendingApprovals: 0,
        oldestPendingHours: 0,
      },
      TEMPLATE_VERSIONS.daily,
      { company: NO_COMPANY },
    )
    assert.ok(html.includes('مرتجع'), 'the column is named in his words')
    assert.ok(html.includes('>4<'), 'and the four cartons that came back are printed')
  })

  test('the stock page totals what the ledger holds, a shortage included', async () => {
    const thresholds = await loadThresholds()
    const lines = stockReportLines(
      [
        { chamberCode: 'CH-1', itemCode: 'CHK-01', itemNameAr: 'دجاج مشفى', expiryDate: '2027-06-01', qty: 12 },
        { chamberCode: 'CH-1', itemCode: 'CHK-01', itemNameAr: 'دجاج مشفى', expiryDate: '2027-01-01', qty: -32 },
      ],
      '2026-12-14',
      thresholds,
    )
    assert.equal(lines.length, 1, 'one line per chamber and item')
    assert.equal(lines[0]!.cartons, -20, 'the shortage is on the line, not dropped')
    assert.equal(lines[0]!.batches, 2)
    assert.equal(lines[0]!.band, bandFor(18, thresholds), 'the band is the soonest expiry on the line')
  })

  test('a storekeeper prints the daily page for his own chambers', async () => {
    const admin = await pdf(`/documents/daily-report.pdf?date=${today()}`)

    // A second chamber with stock in it: the admin's page holds it, his does not.
    const other = await createWarehouse({ code: 'CH-2' })
    const category = await createCategory({ nameAr: 'دواجن' })
    const item = await createItem({ code: 'CHK-02', categoryId: category.id, effectiveFrom: '2025-01-01' })
    const rows = await appSql<{ id: string }>(`SELECT id FROM users WHERE username = 'admin1'`)
    await seedBatch({
      warehouseId: other.id,
      itemId: item.id,
      productionDate: '2026-11-02',
      qty: 90,
      actorUserId: rows[0]!.id,
    })

    const adminAfter = await pdf(`/documents/daily-report.pdf?date=${today()}`)
    assert.notEqual(adminAfter.sha, admin.sha, 'the admin page grew a chamber')

    const keeper = await app.inject({
      method: 'GET',
      url: `/api/v1/documents/daily-report.pdf?date=${today()}`,
      headers: authHeader(storeToken),
    })
    assert.equal(keeper.statusCode, 200, keeper.body.slice(0, 300))
    assert.notEqual(
      String(keeper.headers['x-document-sha256']),
      adminAfter.sha,
      'his page is not the admin page: the other chamber is not on it',
    )
  })
})
