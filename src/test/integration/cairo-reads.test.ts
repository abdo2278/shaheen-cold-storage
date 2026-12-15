/**
 * The reads that judge a date, just after Cairo midnight (owner, 2026-12-14).
 *
 * Writing a business day in Cairo was one half of the problem. The other half is
 * the reads that compare a stored date to "today": the expiry band on a batch,
 * the expired-carton figure on the dashboard, and the expiry items in the bell.
 * Those asked the database for CURRENT_DATE, which is the database session's
 * date — UTC — so between midnight and 2am in Cairo a batch that expired
 * yesterday in Cairo was still called merely "close to expiry".
 *
 * These tests hold the clock at 00:30 Cairo on 14 December 2026 and give the
 * chamber one batch that expired on the 13th, which in Cairo is yesterday.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, mock, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { appSql, closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse, seedBatch } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance
let adminToken: string
let adminId: string
let warehouseId: string
let itemId: string
let batchId: string

/** 00:30 on 14 December 2026 in Cairo; 22:30 on the 13th in UTC. */
const JUST_AFTER_CAIRO_MIDNIGHT = new Date('2026-12-13T22:30:00Z')
const CAIRO_DAY = '2026-12-14'
/** Expired yesterday in Cairo, and not yet expired by the UTC date. */
const EXPIRED_YESTERDAY = '2026-12-13'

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
  const category = await createCategory()
  itemId = (await createItem({ code: 'RD-01', categoryId: category.id, effectiveFrom: '2025-01-01' })).id

  const batch = await seedBatch({
    warehouseId,
    itemId,
    productionDate: '2026-11-01',
    months: 1,
    actorUserId: adminId,
  })
  batchId = batch.id
  // The shelf life computes an expiry from the production date; the test wants
  // exactly yesterday in Cairo, so it says so.
  await appSql(`UPDATE batches SET expiry_date = $1::date WHERE id = $2`, [EXPIRED_YESTERDAY, batchId])

  const loaded = await app.inject({
    method: 'POST',
    url: '/api/v1/movements/inflow',
    headers: authHeader(adminToken),
    payload: { batchId, qty: 7, movementDate: '2026-12-01' },
  })
  assert.equal(loaded.statusCode, 201, loaded.body)
})

after(async () => {
  mock.timers.reset()
  await app.close()
  await closeTestPools()
  await closePool()
})

function atCairoMidnight(): void {
  mock.timers.enable({ apis: ['Date'], now: JUST_AFTER_CAIRO_MIDNIGHT })
}

describe('the date reads, just after Cairo midnight', () => {
  test('a batch that expired yesterday in Cairo is expired, not close to expiry', async () => {
    atCairoMidnight()
    try {
      const batch = await app.inject({
        method: 'GET',
        url: `/api/v1/batches/${batchId}`,
        headers: authHeader(adminToken),
      })
      assert.equal(batch.statusCode, 200, batch.body)
      const body = batch.json() as { band: string; expiryDate: string }
      assert.equal(body.expiryDate, EXPIRED_YESTERDAY)
      assert.equal(body.band, 'expired')

      const expiredList = await app.inject({
        method: 'GET',
        url: '/api/v1/batches?band=expired',
        headers: authHeader(adminToken),
      })
      assert.equal(expiredList.statusCode, 200, expiredList.body)
      const listed = expiredList.json() as { data: Array<{ id: string }> }
      assert.ok(
        listed.data.some((row) => row.id === batchId),
        'the batch is missing from the expired list',
      )
    } finally {
      mock.timers.reset()
    }
  })

  test('the expired-carton figure counts it, and the bell calls it expired', async () => {
    atCairoMidnight()
    try {
      const kpis = await app.inject({
        method: 'GET',
        url: `/api/v1/dashboards/kpis?from=2026-12-01&to=${CAIRO_DAY}`,
        headers: authHeader(adminToken),
      })
      assert.equal(kpis.statusCode, 200, kpis.body)
      const body = kpis.json() as { expiredValueCartons: number; avgAgeDays: number | null }
      assert.equal(Number(body.expiredValueCartons), 7)
      // 43 days from production on 1 November to the Cairo 14th; from the UTC
      // 13th it would be 42.
      assert.ok(
        body.avgAgeDays !== null && Math.abs(Number(body.avgAgeDays) - 43) < 0.01,
        `average age should count from the Cairo day, got ${body.avgAgeDays}`,
      )

      const bell = await app.inject({
        method: 'GET',
        url: '/api/v1/notifications',
        headers: authHeader(adminToken),
      })
      assert.equal(bell.statusCode, 200, bell.body)
      const items = (bell.json() as { items: Array<{ source: string; expiryDate: string | null }> }).items
      const forBatch = items.filter((item) => item.expiryDate === EXPIRED_YESTERDAY)
      assert.ok(
        forBatch.some((item) => item.source === 'expired'),
        `no expired item for the batch: ${JSON.stringify(forBatch)}`,
      )
      assert.ok(
        !forBatch.some((item) => item.source === 'expiring'),
        'a batch that expired yesterday is not also about to expire',
      )
    } finally {
      mock.timers.reset()
    }
  })
})
