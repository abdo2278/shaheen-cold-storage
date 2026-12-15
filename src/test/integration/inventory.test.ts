/**
 * Inventory reads (plan section 7.10): stock, expiry bands, summary and the
 * offline snapshot, plus the rule that nothing allocates a dispatch across
 * batches or orders batches by age.
 *
 * The band test changes the red threshold in settings and expects the screen to
 * follow, which is the plan's "bands come from settings, not hard-coded".
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { closeTestPools, ensureSchema, ownerSql, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse, seedBatch } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance
let adminToken: string
let adminId: string
let warehouseId: string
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

  warehouseId = (await createWarehouse({ code: 'CH01' })).id
  const category = await createCategory()
  itemId = (await createItem({ code: 'FEFO-01', categoryId: category.id, effectiveFrom: '2025-01-01' })).id
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

describe('nothing allocates a dispatch across batches', () => {
  test('the FEFO suggestion endpoint is gone', async () => {
    // The user's rule: a dispatch names one batch and nothing allocates across
    // batches or orders them by age. The endpoint that did that was removed, and
    // this test keeps it removed.
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/inventory/fefo?warehouseId=${warehouseId}&itemId=${itemId}&qty=1`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 404)
  })

  test('GET /batches lists the newest created batch first, not the soonest to expire', async () => {
    // Produced 30 days ago: created first, expires first. Produced 5 days ago:
    // created second, expires last. Expiry order and creation order disagree, so
    // the row order tells which one the API used.
    const firstCreated = await seedBatch({
      warehouseId,
      itemId,
      productionDate: daysAgo(30),
      months: 1,
      qty: 4,
      actorUserId: adminId,
    })
    await new Promise((resolve) => setTimeout(resolve, 25))
    const secondCreated = await seedBatch({
      warehouseId,
      itemId,
      productionDate: daysAgo(5),
      months: 1,
      qty: 10,
      actorUserId: adminId,
    })

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/batches?itemId=${itemId}`,
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 200)
    const body = response.json() as { data: Array<{ id: string }> }
    assert.equal(body.data[0]!.id, secondCreated.id)
    assert.equal(body.data[1]!.id, firstCreated.id)
  })

  test('orderBy=expiry still exists for the expiry report, and only when asked', async () => {
    const soon = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(30), months: 1, qty: 4, actorUserId: adminId })
    await new Promise((resolve) => setTimeout(resolve, 25))
    await seedBatch({ warehouseId, itemId, productionDate: daysAgo(5), months: 1, qty: 10, actorUserId: adminId })

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/batches?itemId=${itemId}&orderBy=expiry`,
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 200)
    assert.equal((response.json() as { data: Array<{ id: string }> }).data[0]!.id, soon.id)
  })
})

describe('GET /inventory/expiry', () => {
  test('the band follows the settings, not a constant in the code', async () => {
    const batch = await seedBatch({
      warehouseId,
      itemId,
      productionDate: daysAgo(340),
      months: 12,
      qty: 5,
      actorUserId: adminId,
    })

    const before = await app.inject({
      method: 'GET',
      url: `/api/v1/inventory/expiry?warehouseId=${warehouseId}`,
      headers: authHeader(adminToken),
    })
    const beforeRows = (before.json() as { data: Array<{ id: string; band: string }> }).data
    assert.equal(beforeRows[0]!.band, 'red')

    // An admin moves the red bound down to 5 days; the batch is about 25 days
    // out, so it can no longer be red.
    await ownerSql(`UPDATE settings SET value_json = '"5"'::jsonb WHERE key = 'expiry.thresholds.red'`)

    const after = await app.inject({
      method: 'GET',
      url: `/api/v1/inventory/expiry?warehouseId=${warehouseId}`,
      headers: authHeader(adminToken),
    })
    const afterRows = (after.json() as { data: Array<{ id: string; band: string }> }).data
    assert.equal(afterRows[0]!.id, batch.id)
    assert.equal(afterRows[0]!.band, 'orange')
  })

  test('filters by band', async () => {
    await seedBatch({ warehouseId, itemId, productionDate: daysAgo(340), months: 12, qty: 5, actorUserId: adminId })

    const red = await app.inject({
      method: 'GET',
      url: `/api/v1/inventory/expiry?warehouseId=${warehouseId}&band=red`,
      headers: authHeader(adminToken),
    })
    assert.equal((red.json() as { data: unknown[] }).data.length, 1)

    const ok = await app.inject({
      method: 'GET',
      url: `/api/v1/inventory/expiry?warehouseId=${warehouseId}&band=ok`,
      headers: authHeader(adminToken),
    })
    assert.equal((ok.json() as { data: unknown[] }).data.length, 0)
  })
})

describe('GET /inventory/stock and /inventory/summary', () => {
  test('stock lists only what is on hand, with its band', async () => {
    await seedBatch({ warehouseId, itemId, productionDate: daysAgo(10), qty: 7, actorUserId: adminId })
    await seedBatch({ warehouseId, itemId, productionDate: daysAgo(9), qty: 0, actorUserId: adminId })

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/inventory/stock?warehouseId=${warehouseId}`,
      headers: authHeader(adminToken),
    })

    const rows = (response.json() as { data: Array<{ qtyOnHand: number; band: string }> }).data
    assert.equal(rows.length, 1)
    assert.equal(rows[0]!.qtyOnHand, 7)
  })

  test('summary carries one row per batch, and the screen is what adds them up', async () => {
    // The owner read two EX-001 rows as a duplicate (2026-12-14): two batches of
    // one item had been added together, and the only thing telling them apart,
    // their dates, was not on the screen. So the rows are per batch and the
    // screen groups them by item and prints the subtotal.
    await seedBatch({ warehouseId, itemId, productionDate: daysAgo(10), qty: 7, actorUserId: adminId })
    await seedBatch({ warehouseId, itemId, productionDate: daysAgo(8), qty: 3, actorUserId: adminId })

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/inventory/summary?warehouseId=${warehouseId}`,
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 200)
    const rows = (
      response.json() as {
        data: Array<{
          cartons: number
          batches: number
          warehouseCode: string
          itemCode: string
          batchId: string
          expiryDate: string
        }>
      }
    ).data
    assert.equal(rows.length, 2)
    for (const row of rows) {
      assert.equal(row.warehouseCode, 'CH01')
      assert.equal(row.itemCode, 'FEFO-01')
      assert.equal(row.batches, 1)
      assert.ok(row.batchId.length > 0)
    }
    // Each row is its own batch's balance; the two together are the item's stock.
    assert.deepEqual(
      rows.map((row) => row.cartons).sort((a, b) => a - b),
      [3, 7],
    )
    assert.equal(new Set(rows.map((row) => row.batchId)).size, 2)
  })
})

describe('GET /inventory/snapshot', () => {
  test('returns the chamber cache with the time it was taken', async () => {
    await seedBatch({ warehouseId, itemId, productionDate: daysAgo(10), qty: 4, actorUserId: adminId })

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/inventory/snapshot?warehouseId=${warehouseId}`,
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 200)
    const body = response.json() as { asOf: string; batches: Array<{ qtyOnHand: number }> }
    assert.equal(typeof body.asOf, 'string')
    assert.equal(body.batches.length, 1)
    assert.equal(body.batches[0]!.qtyOnHand, 4)
    assert.match(response.headers['cache-control'] as string, /max-age=300/)
  })

  test('the chamber is required (422)', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/inventory/snapshot',
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 422)
  })
})
