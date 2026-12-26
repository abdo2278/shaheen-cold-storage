/**
 * Batches (plan section 7.9).
 *
 * The rule that matters: creating a batch with an opening quantity writes a
 * movement, never a bare balance, so the ledger stays the only source of stock.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance
let adminToken: string
let warehouseId: string
let itemId: string

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)
}

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})

beforeEach(async () => {
  await resetDatabase()
  await createUser({ username: 'admin1', role: 'admin' })
  adminToken = (await loginAs(app, 'admin1')).accessToken

  const warehouse = await createWarehouse({ code: 'CH01' })
  warehouseId = warehouse.id

  const category = await createCategory()
  // The shelf-life version has to be in force on the production date, so it is
  // back-dated in every test that creates a batch in the past.
  const item = await createItem({
    code: 'BEEF-LIVER-01',
    categoryId: category.id,
    months: 12,
    effectiveFrom: '2025-01-01',
  })
  itemId = item.id
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

describe('POST /batches', () => {
  test('creates the batch, its balance and an opening inflow movement', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/batches',
      headers: authHeader(adminToken),
      payload: {
        warehouseId,
        itemId,
        productionDate: daysAgo(20),
        openingQty: 50,
        note: 'first count',
      },
    })

    assert.equal(response.statusCode, 201)

    const batch = response.json() as {
      id: string
      productionDate: string
      expiryDate: string
      qtyOnHand: number
      shelfLifeMonths: number
    }

    assert.equal(batch.qtyOnHand, 50)
    assert.equal(batch.shelfLifeMonths, 12)
    // Expiry is production + shelf life, computed once, and never a timestamp.
    assert.match(batch.expiryDate, /^\d{4}-\d{2}-\d{2}$/)
    assert.equal(
      new Date(`${batch.expiryDate}T00:00:00Z`).getUTCFullYear(),
      new Date(`${batch.productionDate}T00:00:00Z`).getUTCFullYear() + 1,
    )

    const movements = await app.inject({
      method: 'GET',
      url: `/api/v1/batches/${batch.id}/movements`,
      headers: authHeader(adminToken),
    })

    const body = movements.json() as { data: Array<{ type: string; qty: number; qtyDelta: number }> }
    assert.equal(body.data.length, 1)
    assert.equal(body.data[0]!.type, 'inflow')
    assert.equal(body.data[0]!.qty, 50)
    assert.equal(body.data[0]!.qtyDelta, 50)
  })

  test('the same chamber, item and production date is a 409 BATCH_EXISTS', async () => {
    const payload = { warehouseId, itemId, productionDate: daysAgo(10), openingQty: 5 }

    const first = await app.inject({
      method: 'POST',
      url: '/api/v1/batches',
      headers: authHeader(adminToken),
      payload,
    })
    assert.equal(first.statusCode, 201)

    const second = await app.inject({
      method: 'POST',
      url: '/api/v1/batches',
      headers: authHeader(adminToken),
      payload,
    })

    assert.equal(second.statusCode, 409)
    const error = second.json() as { error: { code: string; details: { batchId: string } } }
    assert.equal(error.error.code, 'BATCH_EXISTS')
    const batchId = (first.json() as { id: string }).id
    assert.equal(error.error.details.batchId, batchId)

    // The whole point (2026-12-26): a person who presses the button again after
    // an error must not end up with the cartons twice. The batch is the same one,
    // it holds the quantity that was asked for once, and the ledger has one
    // movement on it - not two.
    const after = await app.inject({
      method: 'GET',
      url: `/api/v1/batches/${batchId}`,
      headers: authHeader(adminToken),
    })
    assert.equal(after.statusCode, 200)
    assert.equal((after.json() as { qtyOnHand: number }).qtyOnHand, 5)

    const movements = await app.inject({
      method: 'GET',
      url: `/api/v1/batches/${batchId}/movements`,
      headers: authHeader(adminToken),
    })
    const ledger = movements.json() as { data: Array<{ type: string; qty: number }> }
    assert.equal(ledger.data.length, 1)
    assert.equal(ledger.data[0]!.qty, 5)
  })

  test('a production date in the future is a 422', async () => {
    const future = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/batches',
      headers: authHeader(adminToken),
      payload: { warehouseId, itemId, productionDate: future, openingQty: 1 },
    })

    assert.equal(response.statusCode, 422)
    const error = response.json() as { error: { code: string; details: { fields: Array<{ path: string }> } } }
    assert.equal(error.error.code, 'VALIDATION_FAILED')
    assert.equal(error.error.details.fields[0]!.path, 'productionDate')
  })

  test('an item with no shelf-life version in force is a 422', async () => {
    const category = await createCategory({ nameAr: 'أخرى' })
    const item = await createItem({
      code: 'NO-SHELF-LIFE',
      categoryId: category.id,
      months: 6,
      effectiveFrom: '2026-12-01',
    })

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/batches',
      headers: authHeader(adminToken),
      payload: { warehouseId, itemId: item.id, productionDate: '2026-01-15', openingQty: 1 },
    })

    assert.equal(response.statusCode, 422)
  })

  test('a storekeeper receives goods in his chamber, and a viewer does not', async () => {
    // The owner's decision: receiving is the storekeeper's job. The chamber rule
    // still confines him (see storekeeper-scope.test.ts); the viewer is refused.
    await createUser({ username: 'store1', role: 'storekeeper', warehouseIds: [warehouseId] })
    const storeToken = (await loginAs(app, 'store1')).accessToken

    const accepted = await app.inject({
      method: 'POST',
      url: '/api/v1/batches',
      headers: authHeader(storeToken),
      payload: { warehouseId, itemId, productionDate: daysAgo(5), openingQty: 1 },
    })
    assert.equal(accepted.statusCode, 201, accepted.body)

    await createUser({ username: 'viewer1', role: 'viewer' })
    const viewerToken = (await loginAs(app, 'viewer1')).accessToken

    const refused = await app.inject({
      method: 'POST',
      url: '/api/v1/batches',
      headers: authHeader(viewerToken),
      payload: { warehouseId, itemId, productionDate: daysAgo(6), openingQty: 1 },
    })
    assert.equal(refused.statusCode, 403)
    assert.equal((refused.json() as { error: { code: string } }).error.code, 'FORBIDDEN')
  })
})

describe('GET /batches', () => {
  test('lists with the balance and the expiry band', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/v1/batches',
      headers: authHeader(adminToken),
      // 12 months of shelf life, produced 340 days ago: about 25 days left,
      // which is inside the red band (30 days) from settings.
      payload: { warehouseId, itemId, productionDate: daysAgo(340), openingQty: 12 },
    })

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/batches?warehouseId=${warehouseId}`,
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 200)
    const body = response.json() as { data: Array<{ qtyOnHand: number; band: string; warehouseCode: string }> }
    assert.equal(body.data.length, 1)
    assert.equal(body.data[0]!.qtyOnHand, 12)
    assert.equal(body.data[0]!.warehouseCode, 'CH01')
    assert.equal(body.data[0]!.band, 'red')
  })

  test('an unknown batch id is a 404', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/batches/00000000-0000-4000-8000-000000000000',
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 404)
    assert.equal(today().length, 10)
  })
})

describe('GET /batches by item and expiry date', () => {
  test('the item and the expiry date together name exactly one batch', async () => {
    const first = await app.inject({
      method: 'POST',
      url: '/api/v1/batches',
      headers: authHeader(adminToken),
      payload: { warehouseId, itemId, productionDate: daysAgo(20), openingQty: 10 },
    })
    const second = await app.inject({
      method: 'POST',
      url: '/api/v1/batches',
      headers: authHeader(adminToken),
      payload: { warehouseId, itemId, productionDate: daysAgo(200), openingQty: 4 },
    })
    assert.equal(first.statusCode, 201)
    assert.equal(second.statusCode, 201)

    const firstBody = first.json() as { id: string; expiryDate: string }
    const secondBody = second.json() as { id: string; expiryDate: string }
    assert.notEqual(firstBody.expiryDate, secondBody.expiryDate)

    const both = await app.inject({
      method: 'GET',
      url: `/api/v1/batches?itemId=${itemId}`,
      headers: authHeader(adminToken),
    })
    assert.equal((both.json() as { data: unknown[] }).data.length, 2)

    const one = await app.inject({
      method: 'GET',
      url: `/api/v1/batches?itemId=${itemId}&expiryDate=${firstBody.expiryDate}`,
      headers: authHeader(adminToken),
    })
    assert.equal(one.statusCode, 200)
    const rows = (one.json() as { data: Array<{ id: string }> }).data
    assert.equal(rows.length, 1)
    assert.equal(rows[0]!.id, firstBody.id)
  })
})

describe('GET /batches band filter', () => {
  test('finds a batch that sits past the first page of the unfiltered list', async () => {
    // Created first, so it is the last row in creation order (newest first).
    await app.inject({
      method: 'POST',
      url: '/api/v1/batches',
      headers: authHeader(adminToken),
      payload: { warehouseId, itemId, productionDate: daysAgo(340), openingQty: 3 },
    })
    for (const days of [40, 30]) {
      await app.inject({
        method: 'POST',
        url: '/api/v1/batches',
        headers: authHeader(adminToken),
        payload: { warehouseId, itemId, productionDate: daysAgo(days), openingQty: 3 },
      })
    }

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/batches?band=red&limit=1',
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 200)
    const rows = (response.json() as { data: Array<{ band: string }> }).data
    assert.equal(rows.length, 1)
    assert.equal(rows[0]!.band, 'red')
  })
})

describe('GET /batches paging', () => {
  test('pages with the true count, and a second page holds different batches', async () => {
    for (const days of [10, 20, 30, 40, 50]) {
      await app.inject({
        method: 'POST',
        url: '/api/v1/batches',
        headers: authHeader(adminToken),
        payload: { warehouseId, itemId, productionDate: daysAgo(days), openingQty: 2 },
      })
    }

    const first = await app.inject({
      method: 'GET',
      url: '/api/v1/batches?limit=2&page=1',
      headers: authHeader(adminToken),
    })
    const second = await app.inject({
      method: 'GET',
      url: '/api/v1/batches?limit=2&page=2',
      headers: authHeader(adminToken),
    })

    const firstBody = first.json() as { data: Array<{ id: string }>; page: { total: number; hasMore: boolean } }
    const secondBody = second.json() as { data: Array<{ id: string }> }

    assert.equal(first.statusCode, 200)
    assert.equal(firstBody.page.total, 5)
    assert.equal(firstBody.page.hasMore, true)
    assert.equal(firstBody.data.length, 2)
    assert.equal(secondBody.data.length, 2)

    const firstIds = firstBody.data.map((row) => row.id)
    for (const row of secondBody.data) assert.ok(!firstIds.includes(row.id))
  })
})

describe('GET /batches/:id/movements paging', () => {
  test('two pages cover every movement, newest first, with no repeat', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/batches',
      headers: authHeader(adminToken),
      payload: { warehouseId, itemId, productionDate: daysAgo(30), openingQty: 1 },
    })
    const batch = created.json() as { id: string }

    for (const qty of [2, 3]) {
      const posted = await app.inject({
        method: 'POST',
        url: '/api/v1/movements/inflow',
        headers: authHeader(adminToken),
        payload: { batchId: batch.id, qty, movementDate: today() },
      })
      assert.equal(posted.statusCode, 201)
    }

    const firstPage = await app.inject({
      method: 'GET',
      url: `/api/v1/batches/${batch.id}/movements?limit=2`,
      headers: authHeader(adminToken),
    })
    const firstBody = firstPage.json() as { data: Array<{ id: string }>; nextCursor: string | null }
    assert.equal(firstBody.data.length, 2)
    assert.notEqual(firstBody.nextCursor, null)

    const secondPage = await app.inject({
      method: 'GET',
      url: `/api/v1/batches/${batch.id}/movements?limit=2&cursor=${encodeURIComponent(firstBody.nextCursor!)}`,
      headers: authHeader(adminToken),
    })
    const secondBody = secondPage.json() as { data: Array<{ id: string }>; nextCursor: string | null }
    assert.equal(secondBody.data.length, 1)
    assert.equal(secondBody.nextCursor, null)

    const ids = [...firstBody.data, ...secondBody.data].map((row) => row.id)
    assert.equal(new Set(ids).size, 3)
  })
})
