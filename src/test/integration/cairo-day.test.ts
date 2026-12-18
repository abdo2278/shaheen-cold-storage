/**
 * The Cairo day boundary (owner, 2026-12-14: fix future writes, leave every
 * stored date alone).
 *
 * Cairo is two hours ahead of UTC, so between midnight and 2am in Cairo the UTC
 * date is still yesterday. Every business date this system stamps — a movement's
 * day, a permit's day, an opening count's day — is a Cairo calendar date, and a
 * production date of "today" means today in Cairo.
 *
 * These tests hold the clock at 00:30 Cairo (22:30 UTC the day before) and check
 * three things: the write lands on the new Cairo day, that day's report shows it,
 * and that day's export carries it. They also check that goods produced today in
 * Cairo are accepted rather than refused as a future date.
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, beforeEach, describe, mock, test } from 'node:test'
import ExcelJS from 'exceljs'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { appSql, closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse, seedBatch } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'
import { todayInCairo } from '../../lib/dates.js'

let app: FastifyInstance
let adminToken: string
let adminId: string
let keeperToken: string
let warehouseId: string
let itemId: string
let batchId: string

/** 00:30 on 14 December 2026 in Cairo; 22:30 on the 13th in UTC. */
const JUST_AFTER_CAIRO_MIDNIGHT = new Date('2026-12-13T22:30:00Z')
const CAIRO_DAY = '2026-12-14'
const UTC_DAY = '2026-12-13'

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})

beforeEach(async () => {
  await resetDatabase()
  const admin = await createUser({ username: 'admin1', role: 'admin' })
  adminId = admin.id
  adminToken = (await loginAs(app, 'admin1')).accessToken
  warehouseId = (await createWarehouse({ code: 'CH01' })).id

  // The keeper dispatches, and a dispatch posts stock out of the chamber its
  // batch lives in, so he has to hold that chamber.
  await createUser({ username: 'keeper1', role: 'storekeeper', warehouseIds: [warehouseId] })
  keeperToken = (await loginAs(app, 'keeper1')).accessToken
  const category = await createCategory()
  itemId = (await createItem({ code: 'CHK-01', categoryId: category.id, effectiveFrom: '2025-01-01' })).id

  const batch = await seedBatch({
    warehouseId,
    itemId,
    productionDate: '2026-01-10',
    months: 12,
    actorUserId: adminId,
  })
  batchId = batch.id
  const loaded = await app.inject({
    method: 'POST',
    url: '/api/v1/movements/inflow',
    headers: authHeader(adminToken),
    payload: { batchId, qty: 100, movementDate: '2026-12-01' },
  })
  assert.equal(loaded.statusCode, 201, JSON.stringify(loaded.json()))
  await appSql(`UPDATE settings SET value_json = '1000'::jsonb WHERE key = 'approval.cartonThreshold'`)
})

after(async () => {
  mock.timers.reset()
  await app.close()
  await closeTestPools()
  await closePool()
})

/** Holds the clock just after Cairo midnight for the length of one test. */
function atCairoMidnight(): void {
  mock.timers.enable({ apis: ['Date'], now: JUST_AFTER_CAIRO_MIDNIGHT })
}

describe('the Cairo day boundary', () => {
  test('the helper itself: 22:30 UTC is already the next day in Cairo', () => {
    assert.equal(todayInCairo(JUST_AFTER_CAIRO_MIDNIGHT), CAIRO_DAY)
    assert.equal(JUST_AFTER_CAIRO_MIDNIGHT.toISOString().slice(0, 10), UTC_DAY)
  })

  test('a dispatch after Cairo midnight lands on the new day, in that day report and in its export', async () => {
    atCairoMidnight()
    try {
      const dispatched = await app.inject({
        method: 'POST',
        url: '/api/v1/dispatch',
        headers: authHeader(keeperToken),
        payload: {
          clientUuid: randomUUID(),
          permitNo: 'CAIRO-1',
          // No permitDate: the server must decide the day itself.
          lines: [{ batchId, qty: 5 }],
        },
      })
      assert.equal(dispatched.statusCode, 201, JSON.stringify(dispatched.json()))
      const permitId = (dispatched.json() as { permit: { id: string } }).permit.id

      const permit = await appSql<{ permit_date: string }>(
        `SELECT permit_date::text AS permit_date FROM permits WHERE id = $1`,
        [permitId],
      )
      assert.equal(permit[0]!.permit_date, CAIRO_DAY, 'the permit takes the Cairo day')

      const moved = await appSql<{ movement_date: string }>(
        `SELECT movement_date::text AS movement_date FROM movements WHERE permit_id = $1`,
        [permitId],
      )
      assert.equal(moved.length, 1)
      assert.equal(moved[0]!.movement_date, CAIRO_DAY, 'the movement takes the Cairo day')

      // The day's sheet, read for the Cairo day, carries the movement.
      const sheet = await app.inject({
        method: 'GET',
        url: `/api/v1/reports/dispatch-daily?date=${CAIRO_DAY}`,
        headers: authHeader(adminToken),
      })
      assert.equal(sheet.statusCode, 200, sheet.body)
      const report = sheet.json() as { rows: Array<{ itemCode: string; outflow: string }>; totals: { outflow: string } }
      const row = report.rows.find((candidate) => candidate.itemCode === 'CHK-01')
      assert.ok(row, 'the item is on the Cairo day sheet')
      assert.equal(Number(row!.outflow), 5)
      assert.equal(Number(report.totals.outflow), 5)

      // And the same day's export.
      const exported = await app.inject({
        method: 'GET',
        url: `/api/v1/exports/dispatch-daily.xlsx?from=${CAIRO_DAY}&to=${CAIRO_DAY}`,
        headers: authHeader(adminToken),
      })
      assert.equal(exported.statusCode, 200, exported.body.slice(0, 200))
      const workbook = new ExcelJS.Workbook()
      // ExcelJS wants its own Buffer type; the payload is the response bytes.
      await workbook.xlsx.load(exported.rawPayload as unknown as ExcelJS.Buffer)
      const text = workbook.worksheets
        .flatMap((worksheet) => {
          const cells: string[] = []
          worksheet.eachRow((line) => line.eachCell((cell) => cells.push(String(cell.value ?? ''))))
          return cells
        })
        .join(' | ')
      assert.match(text, /CHK-01/, 'the export for the Cairo day names the item')

      // The day before carries none of it: this is the bug, stated as a check.
      const previous = await app.inject({
        method: 'GET',
        url: `/api/v1/reports/dispatch-daily?date=${UTC_DAY}`,
        headers: authHeader(adminToken),
      })
      assert.equal(previous.statusCode, 200)
      const before = previous.json() as { rows: Array<{ itemCode: string }> }
      assert.equal(before.rows.filter((candidate) => candidate.itemCode === 'CHK-01').length, 0)
    } finally {
      mock.timers.reset()
    }
  })

  test('goods produced today in Cairo are received, not refused as a future date', async () => {
    atCairoMidnight()
    try {
      // As the admin: the storekeeper rule narrows receiving to his own chambers,
      // and this test is about the date, not the scope.
      const received = await app.inject({
        method: 'POST',
        url: '/api/v1/batches',
        headers: authHeader(adminToken),
        payload: { warehouseId, itemId, productionDate: CAIRO_DAY, openingQty: 3 },
      })
      assert.equal(received.statusCode, 201, JSON.stringify(received.json()))

      const movement = await appSql<{ movement_date: string; type: string }>(
        `SELECT m.movement_date::text AS movement_date, m.type::text AS type
           FROM movements m JOIN batches b ON b.id = m.batch_id
          WHERE b.id = $1`,
        [(received.json() as { id: string }).id],
      )
      assert.equal(movement.length, 1)
      assert.equal(movement[0]!.type, 'inflow')
      assert.equal(movement[0]!.movement_date, CAIRO_DAY, 'the receipt is stamped with the Cairo day')

      // Tomorrow in Cairo is still a future date and is still refused.
      const tomorrow = await app.inject({
        method: 'POST',
        url: '/api/v1/batches',
        headers: authHeader(adminToken),
        payload: { warehouseId, itemId, productionDate: '2026-12-15', openingQty: 1 },
      })
      assert.equal(tomorrow.statusCode, 422, tomorrow.body)
    } finally {
      mock.timers.reset()
    }
  })
})
