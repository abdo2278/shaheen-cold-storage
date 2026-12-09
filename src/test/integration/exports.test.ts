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

function column(ws: ExcelJS.Worksheet, index: number): unknown[] {
  const values: unknown[] = []
  ws.eachRow((row, rowNumber) => {
    if (rowNumber > 1) values.push(row.getCell(index).value)
  })
  return values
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
    // One outflow inside the window, one well outside it.
    for (const [date, permitNo] of [
      [daysAgo(2), '7001'],
      [daysAgo(200), '7002'],
    ] as const) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/movements/outflow',
        headers: authHeader(adminToken),
        payload: { batchId: old.id, qty: 5, movementDate: date, permitNo },
      })
      assert.equal(response.statusCode, 201, response.body)
    }

    const wb = await workbookOf(
      `/exports/movements.xlsx?from=${daysAgo(7)}&to=${daysAgo(1)}&groupBy=day`,
      adminToken,
    )
    const ws = wb.worksheets[0]!
    assert.equal(ws.name, 'تقرير الحركة')
    assert.equal(ws.getRow(1).getCell(1).value, 'المجموعة', 'the heading is Arabic, in his words')
    assert.equal(ws.getRow(1).getCell(3).value, 'صادر')

    const days = column(ws, 1).map((value) => String(value))
    assert.deepEqual(days.filter((value) => value !== 'الإجمالي'), [daysAgo(2)], 'one day in the window')
    const outflow: unknown[] = []
    ws.eachRow((row, rowNumber) => {
      if (rowNumber > 1 && String(row.getCell(1).value) !== 'الإجمالي') outflow.push(row.getCell(3).value)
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
    assert.equal(ws.getRow(1).getCell(8).value, 'الحالة')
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
    const dates = column(ws, 1).map((value) => String(value))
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
    assert.equal(asAdmin.worksheets[0]!.getRow(1).getCell(3).value, 'الطلبات')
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
