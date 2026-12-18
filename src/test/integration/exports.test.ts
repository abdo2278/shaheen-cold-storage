/**
 * Report exports (Excel).
 *
 * An export is the report he already sees, in a file: the same rows, the same
 * chamber scope, the same date range. These tests hold it to that, and to the
 * three things a workbook needs that a screen does not: a real number in a
 * quantity cell, an Arabic heading in the owner's words, and a state written as
 * a word rather than a colour.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import ExcelJS from 'exceljs'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse, seedBatch } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance
let adminToken: string
let adminId: string
let keeperToken: string
let chamberOne: string
let chamberTwo: string
let itemId: string

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)
}

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})

beforeEach(async () => {
  await resetDatabase()
  const admin = await createUser({ username: 'admin1', role: 'admin' })
  adminId = admin.id
  adminToken = (await loginAs(app, 'admin1')).accessToken

  chamberOne = (await createWarehouse({ code: 'CH01', nameAr: 'عنبر 1' })).id
  chamberTwo = (await createWarehouse({ code: 'CH02', nameAr: 'عنبر 2' })).id
  const category = await createCategory()
  itemId = (await createItem({ code: 'BEEF-01', categoryId: category.id, months: 12, effectiveFrom: '2025-01-01' })).id

  await createUser({ username: 'keeper1', role: 'storekeeper', warehouseIds: [chamberOne] })
  keeperToken = (await loginAs(app, 'keeper1')).accessToken
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

async function workbookOf(path: string, token: string): Promise<ExcelJS.Workbook> {
  const response = await app.inject({ method: 'GET', url: `/api/v1${path}`, headers: authHeader(token) })
  assert.equal(response.statusCode, 200, response.body)
  assert.match(
    String(response.headers['content-type']),
    /spreadsheetml\.sheet/,
    'the answer is a workbook, not JSON',
  )
  assert.match(String(response.headers['content-disposition']), /attachment; filename="/)
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(new Uint8Array(response.rawPayload).buffer)
  return wb
}

/** The frame above the headings: name, period, company, then the headings. */
const HEADER_ROW = 4

function column(ws: ExcelJS.Worksheet, index: number): unknown[] {
  const values: unknown[] = []
  ws.eachRow((row, rowNumber) => {
    if (rowNumber > HEADER_ROW) values.push(row.getCell(index).value)
  })
  return values
}

/** A cell that should be a date, as the ISO day it stands for. */
function isoDay(value: unknown): string {
  assert.ok(value instanceof Date, `${String(value)} is a date cell, not text`)
  return value.toISOString().slice(0, 10)
}

describe('report exports', () => {
  test('the movement export carries the Arabic headings and the range it was asked for', async () => {
    const old = await seedBatch({
      warehouseId: chamberOne,
      itemId,
      productionDate: daysAgo(120),
      qty: 40,
      actorUserId: adminId,
    })
    // The one outside the window is dated before this batch was produced, which a
    // movement may not be, so it goes on a batch that existed then. The point of
    // the pair is the export range, not which batch carried them.
    const oldest = await seedBatch({
      warehouseId: chamberOne,
      itemId,
      productionDate: daysAgo(260),
      qty: 40,
      actorUserId: adminId,
    })
    // One outflow inside the window, one well outside it.
    for (const [date, permitNo, batchId] of [
      [daysAgo(2), '7001', old.id],
      [daysAgo(200), '7002', oldest.id],
    ] as const) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/movements/outflow',
        headers: authHeader(adminToken),
        payload: { batchId, qty: 5, movementDate: date, permitNo },
      })
      assert.equal(response.statusCode, 201, response.body)
    }

    const wb = await workbookOf(
      `/exports/movements.xlsx?from=${daysAgo(7)}&to=${daysAgo(1)}&groupBy=day`,
      adminToken,
    )
    const ws = wb.worksheets[0]!
    assert.equal(ws.name, 'تقرير الحركة')
    assert.equal(ws.getRow(HEADER_ROW).getCell(1).value, 'المجموعة', 'the heading is Arabic, in his words')
    assert.equal(ws.getRow(HEADER_ROW).getCell(3).value, 'مرتجع')
    assert.equal(ws.getRow(HEADER_ROW).getCell(4).value, 'صادر')

    const days = column(ws, 1).map((value) => (value === 'الإجمالي' ? value : isoDay(value)))
    assert.deepEqual(days.filter((value) => value !== 'الإجمالي'), [daysAgo(2)], 'one day in the window')
    const outflow: unknown[] = []
    ws.eachRow((row, rowNumber) => {
      if (rowNumber > HEADER_ROW && String(row.getCell(1).value) !== 'الإجمالي') {
        outflow.push(row.getCell(4).value)
      }
    })
    assert.deepEqual(outflow, [5], 'a quantity is a number, and the day outside the range is not there')
  })

  test('the stock export holds only the chambers the caller may see', async () => {
    await seedBatch({ warehouseId: chamberOne, itemId, productionDate: daysAgo(10), qty: 12, actorUserId: adminId })
    await seedBatch({ warehouseId: chamberTwo, itemId, productionDate: daysAgo(11), qty: 7, actorUserId: adminId })

    const asAdmin = await workbookOf(`/exports/stock.xlsx?asOf=${daysAgo(0)}`, adminToken)
    assert.deepEqual(column(asAdmin.worksheets[0]!, 1).map(String).sort(), ['CH01', 'CH02'])

    const asKeeper = await workbookOf(`/exports/stock.xlsx?asOf=${daysAgo(0)}`, keeperToken)
    assert.deepEqual(column(asKeeper.worksheets[0]!, 1), ['CH01'], 'his workbook holds his chamber only')
    const cartons = column(asKeeper.worksheets[0]!, 6)
    assert.deepEqual(cartons, [12])
    assert.equal(typeof cartons[0], 'number', 'cartons are numbers so he can sum the column')
  })

  test('the expiry export writes the band as a word, and the quantity keeps its decimals', async () => {
    await seedBatch({ warehouseId: chamberOne, itemId, productionDate: daysAgo(360), qty: 2888.8, actorUserId: adminId })

    const wb = await workbookOf(`/exports/expiry.xlsx?asOf=${daysAgo(0)}`, adminToken)
    const ws = wb.worksheets[0]!
    assert.equal(ws.getRow(HEADER_ROW).getCell(8).value, 'الحالة')
    const states = column(ws, 8).map((value) => String(value))
    assert.deepEqual(states, ['قريب الانتهاء'], 'a word, never a colour name')
    assert.equal(column(ws, 7)[0], 2888.8, 'a carton keeps its decimals, and is not padded')
  })

  test('the daily sheet exports a block per day, with a totals line each', async () => {
    const batch = await seedBatch({
      warehouseId: chamberOne,
      itemId,
      productionDate: daysAgo(30),
      qty: 20,
      actorUserId: adminId,
    })
    const out = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/outflow',
      headers: authHeader(adminToken),
      payload: { batchId: batch.id, qty: 3, movementDate: daysAgo(3), permitNo: '7002' },
    })
    assert.equal(out.statusCode, 201, out.body)

    const wb = await workbookOf(`/exports/dispatch-daily.xlsx?from=${daysAgo(5)}&to=${daysAgo(1)}`, adminToken)
    const ws = wb.worksheets[0]!
    assert.equal(ws.name, 'التوزيع اليومي')
    const dates = column(ws, 1).map((value) => (value === 'الإجمالي' ? value : isoDay(value)))
    assert.ok(dates.includes(daysAgo(3)), 'the day that had a movement is in the sheet')
    assert.ok(dates.includes('الإجمالي') === false, 'the totals line keeps the date in the first column')
    const totalsRows = column(ws, 2).filter((value) => value === 'الإجمالي')
    assert.equal(totalsRows.length, 1, 'one totals line for the one day that moved stock')
  })

  test('a storekeeper cannot export a keeper activity report', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/exports/storekeeper/${adminId}.xlsx?from=${daysAgo(30)}&to=${daysAgo(0)}`,
      headers: authHeader(keeperToken),
    })
    assert.equal(response.statusCode, 403, 'that report is audit work')

    const asAdmin = await workbookOf(
      `/exports/storekeeper/${adminId}.xlsx?from=${daysAgo(30)}&to=${daysAgo(0)}`,
      adminToken,
    )
    assert.equal(asAdmin.worksheets[0]!.getRow(HEADER_ROW).getCell(3).value, 'الطلبات')
  })

  test('every sheet opens right to left, with the headings frozen and the period on top', async () => {
    await seedBatch({ warehouseId: chamberOne, itemId, productionDate: daysAgo(10), qty: 4, actorUserId: adminId })
    const wb = await workbookOf(`/exports/stock.xlsx?asOf=${daysAgo(0)}`, adminToken)
    const ws = wb.worksheets[0]!

    const view = ws.views[0] as ExcelJS.WorksheetView & { rightToLeft?: boolean }
    assert.equal(view.rightToLeft, true, 'the sheet reads right to left, like the paper')
    assert.equal(view.state, 'frozen')
    assert.equal(view.ySplit, HEADER_ROW, 'the heading row stays while the rows scroll')

    assert.equal(ws.getRow(1).getCell(1).value, 'المخزون', 'the report names itself')
    assert.match(String(ws.getRow(2).getCell(1).value), /كما في \d{2}-\d{2}-\d{4}/, 'the period is printed')

    assert.equal(isoDay(column(ws, 4)[0]), daysAgo(10), 'a date column is a date column')
    assert.equal(ws.getColumn(4).numFmt, 'yyyy-mm-dd')
    assert.ok(Number(ws.getColumn(2).width) >= 10, 'the item name column is not a sliver')
  })

  test('the ledger holds every movement in the range, and its cartons are numbers', async () => {
    const batch = await seedBatch({
      warehouseId: chamberOne,
      itemId,
      productionDate: daysAgo(40),
      qty: 50,
      actorUserId: adminId,
    })
    for (const [day, qty] of [
      [daysAgo(4), 6],
      [daysAgo(3), 2.5],
    ] as const) {
      const out = await app.inject({
        method: 'POST',
        url: '/api/v1/movements/outflow',
        headers: authHeader(adminToken),
        payload: { batchId: batch.id, qty, movementDate: day, permitNo: `71${day.slice(-2)}` },
      })
      assert.equal(out.statusCode, 201, out.body)
    }

    const wb = await workbookOf(`/exports/ledger.xlsx?from=${daysAgo(7)}&to=${daysAgo(1)}`, adminToken)
    const ws = wb.worksheets[0]!
    assert.equal(ws.name, 'سجل الحركة')
    assert.equal(ws.getRow(HEADER_ROW).getCell(2).value, 'نوع الحركة')

    const types = column(ws, 2).map(String)
    assert.equal(types.filter((value) => value === 'صادر').length, 2, 'both movements in the window are there')
    const ledgerDays = column(ws, 1)
      .filter((value) => value instanceof Date)
      .map((value) => isoDay(value))
      .sort()
    assert.deepEqual(ledgerDays, [daysAgo(4), daysAgo(3)].sort(), 'both days are on the sheet, as dates')

    const cartons = column(ws, 8).filter((value) => typeof value === 'number')
    assert.deepEqual(cartons, [2.5, 6, 8.5], 'cartons are numbers, decimals kept, and the totals line adds them')

    const listed = await app.inject({
      method: 'GET',
      url: `/api/v1/movements?from=${daysAgo(7)}&to=${daysAgo(1)}&limit=200`,
      headers: authHeader(adminToken),
    })
    assert.equal(listed.statusCode, 200, listed.body)
    assert.equal(types.length - 1, (listed.json() as { page: { total: number } }).page.total, 'same rows as the screen')
  })

  test("a keeper's ledger holds his chamber only", async () => {
    const mine = await seedBatch({
      warehouseId: chamberOne,
      itemId,
      productionDate: daysAgo(20),
      qty: 10,
      actorUserId: adminId,
    })
    const theirs = await seedBatch({
      warehouseId: chamberTwo,
      itemId,
      productionDate: daysAgo(21),
      qty: 10,
      actorUserId: adminId,
    })
    for (const [batchId, permitNo] of [
      [mine.id, '8101'],
      [theirs.id, '8102'],
    ] as const) {
      const out = await app.inject({
        method: 'POST',
        url: '/api/v1/movements/outflow',
        headers: authHeader(adminToken),
        payload: { batchId, qty: 1, movementDate: daysAgo(2), permitNo },
      })
      assert.equal(out.statusCode, 201, out.body)
    }

    const keeper = await workbookOf(`/exports/ledger.xlsx?from=${daysAgo(7)}&to=${daysAgo(1)}`, keeperToken)
    assert.deepEqual(
      column(keeper.worksheets[0]!, 3)
        .map(String)
        .filter((value) => value !== '' && value !== 'الإجمالي'),
      ['CH01'],
    )

    const admin = await workbookOf(`/exports/ledger.xlsx?from=${daysAgo(7)}&to=${daysAgo(1)}`, adminToken)
    assert.deepEqual(
      column(admin.worksheets[0]!, 3)
        .map(String)
        .filter((value) => value !== '' && value !== 'الإجمالي')
        .sort(),
      ['CH01', 'CH02'],
    )
  })

  test("the daily management sheet carries the day's totals the reconciliation report shows", async () => {
    const batch = await seedBatch({
      warehouseId: chamberOne,
      itemId,
      productionDate: daysAgo(30),
      qty: 40,
      actorUserId: adminId,
    })
    const day = daysAgo(1)
    const out = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/outflow',
      headers: authHeader(adminToken),
      payload: { batchId: batch.id, qty: 7, movementDate: day, permitNo: '7200' },
    })
    assert.equal(out.statusCode, 201, out.body)

    const wb = await workbookOf(`/exports/daily-management.xlsx?date=${day}`, adminToken)
    const ws = wb.worksheets[0]!
    assert.equal(ws.name, 'التقرير الإداري اليومي')
    assert.equal(ws.getRow(HEADER_ROW).getCell(9).value, 'الرصيد الختامي')

    const sheet = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/reconciliation?date=${day}`,
      headers: authHeader(adminToken),
    })
    assert.equal(sheet.statusCode, 200, sheet.body)
    const totals = (sheet.json() as { totals: Record<string, number> }).totals
    const totalsRow = ws.getRow(
      Array.from({ length: ws.rowCount }, (_, index) => index + 1).find(
        (rowNumber) => ws.getRow(rowNumber).getCell(1).value === 'الإجمالي',
      )!,
    )
    const totalLine = totalsRow.values as unknown[]
    assert.equal(totalLine[1], 'الإجمالي')
    assert.equal(Number(totalLine[2]), Number(totals.opening), 'opening ties to the report')
    assert.equal(Number(totalLine[3]), Number(totals.inflow), 'inflow ties to the report')
    assert.equal(Number(totalLine[4]), Number(totals.returned), 'مرتجع ties to the report')
    assert.equal(Number(totalLine[5]), Number(totals.outflow), 'outflow ties to the report')
    assert.equal(Number(totalLine[9]), Number(totals.closing), 'closing ties to the report')
    assert.equal(typeof totalLine[5], 'number', 'the outflow is a number, not text')
  })

  test('an inverted range is refused, not exported empty', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/exports/movements.xlsx?from=${daysAgo(1)}&to=${daysAgo(9)}`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 422, response.body)
  })
})

describe('the sheets the owner adds up', () => {
  /** One outflow and one مرتجع on the same day, so the row has both directions. */
  async function dayWithAReturn(batchId: string, date: string): Promise<void> {
    const out = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/outflow',
      headers: authHeader(adminToken),
      payload: { batchId, qty: 30, movementDate: date, permitNo: '7101' },
    })
    assert.equal(out.statusCode, 201, out.body)
    const back = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/return',
      headers: authHeader(adminToken),
      payload: { batchId, qty: 4, movementDate: date },
    })
    assert.equal(back.statusCode, 201, back.body)
  }

  test('the movement sheet carries مرتجع, names a reversal عكس, and its columns add up to the net', async () => {
    const batch = await seedBatch({
      warehouseId: chamberOne,
      itemId,
      productionDate: daysAgo(30),
      qty: 100,
      actorUserId: adminId,
    })
    await dayWithAReturn(batch.id, daysAgo(2))

    const wb = await workbookOf(
      `/exports/movements.xlsx?from=${daysAgo(5)}&to=${daysAgo(1)}&groupBy=day`,
      adminToken,
    )
    const ws = wb.worksheets[0]!
    const headings = [1, 2, 3, 4, 5, 6, 7, 8].map((index) =>
      String(ws.getRow(HEADER_ROW).getCell(index).value),
    )
    assert.deepEqual(headings, [
      'المجموعة',
      'وارد',
      'مرتجع',
      'صادر',
      'تسوية زيادة',
      'تسوية نقص',
      'عكس',
      'الصافي',
    ])

    const row = ws.getRow(HEADER_ROW + 1)
    const figures = [2, 3, 4, 5, 6, 7, 8].map((index) => Number(row.getCell(index).value))
    assert.equal(row.getCell(3).value, 4, 'the cartons that came back are on the sheet')
    const [inflow, returned, outflow, adjustmentIn, adjustmentOut, reversal, net] = figures as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ]
    assert.equal(inflow + returned - outflow + adjustmentIn - adjustmentOut + reversal, net)
  })

  test('the daily management sheet carries the مرتجع line, and a storekeeper gets his own chamber only', async () => {
    const mine = await seedBatch({
      warehouseId: chamberOne,
      itemId,
      productionDate: daysAgo(30),
      qty: 100,
      actorUserId: adminId,
    })
    await seedBatch({ warehouseId: chamberTwo, itemId, productionDate: daysAgo(31), qty: 50, actorUserId: adminId })
    const back = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/return',
      headers: authHeader(adminToken),
      payload: { batchId: mine.id, qty: 6, movementDate: daysAgo(0) },
    })
    assert.equal(back.statusCode, 201, back.body)

    const asAdmin = await workbookOf(`/exports/daily-management.xlsx?date=${daysAgo(0)}`, adminToken)
    const adminSheet = asAdmin.worksheets[0]!
    assert.equal(adminSheet.getRow(HEADER_ROW).getCell(4).value, 'مرتجع')
    const chambers = column(adminSheet, 1)
      .map(String)
      .filter((value) => value.startsWith('CH'))
    assert.deepEqual([...chambers].sort(), ['CH01', 'CH02'])
    const returnedCell = adminSheet.getRow(HEADER_ROW + 1).getCell(4).value
    assert.equal(returnedCell, 6, 'the مرتجع column holds the cartons that came back')

    const asKeeper = await workbookOf(`/exports/daily-management.xlsx?date=${daysAgo(0)}`, keeperToken)
    const keeperChambers = column(asKeeper.worksheets[0]!, 1)
      .map(String)
      .filter((value) => value.startsWith('CH'))
    assert.deepEqual(keeperChambers, ['CH01'], 'his own chamber only')
  })
})
