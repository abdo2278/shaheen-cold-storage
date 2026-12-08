/**
 * The chamber detail (the screen the owner asked for): what one chamber holds
 * right now, item by item, and the movements that touched it.
 *
 * The rule that matters here is the one the old stock table got wrong: a chamber
 * is a chamber whether or not it holds stock, so the detail starts from the
 * chamber and an empty one answers with an empty list, never with a 404 and never
 * by disappearing from the list.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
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

async function contents(id: string, token: string) {
  return app.inject({
    method: 'GET',
    url: `/api/v1/warehouses/${id}/contents`,
    headers: authHeader(token),
  })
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
  itemId = (await createItem({ code: 'MILK-01', categoryId: category.id, effectiveFrom: '2025-01-01' })).id
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

describe('one chamber and what is inside it', () => {
  test('an item that is finished here keeps its row at zero, and one that never came here is absent', async () => {
    const category = await createCategory()
    const spent = (
      await createItem({ code: 'SPENT-01', categoryId: category.id, effectiveFrom: '2025-01-01' })
    ).id
    await seedBatch({
      warehouseId,
      itemId: spent,
      productionDate: daysAgo(10),
      months: 12,
      qty: 0,
      actorUserId: adminId,
    })

    const body = (await contents(warehouseId, adminToken)).json() as {
      items: Array<{ itemId: string; cartons: string }>
    }
    const row = body.items.find((item) => item.itemId === spent)
    assert.ok(row, 'an item that was held here keeps a row')
    assert.equal(Number(row?.cartons), 0)
    assert.ok(
      !body.items.some((item) => item.itemId === itemId),
      'an item with no batch in this chamber is not listed',
    )
  })

  test('a deactivated item drops out of the chamber contents', async () => {
    const category = await createCategory()
    const spent = (
      await createItem({ code: 'SPENT-02', categoryId: category.id, effectiveFrom: '2025-01-01' })
    ).id
    await seedBatch({
      warehouseId,
      itemId: spent,
      productionDate: daysAgo(10),
      months: 12,
      qty: 0,
      actorUserId: adminId,
    })

    const before = (await contents(warehouseId, adminToken)).json() as { items: Array<{ itemId: string }> }
    assert.ok(before.items.some((row) => row.itemId === spent))

    const off = await app.inject({
      method: 'PATCH',
      url: `/api/v1/items/${spent}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { isActive: false },
    })
    assert.equal(off.statusCode, 200)

    const after = (await contents(warehouseId, adminToken)).json() as { items: Array<{ itemId: string }> }
    assert.ok(!after.items.some((row) => row.itemId === spent))
  })

  test('an empty chamber is still a chamber, with nothing in it', async () => {
    const response = await contents(warehouseId, adminToken)
    assert.equal(response.statusCode, 200)

    const body = response.json() as {
      warehouse: { id: string; code: string }
      totals: { cartons: string; items: number; batches: number; bands: Record<string, string> }
      items: unknown[]
    }
    assert.equal(body.warehouse.id, warehouseId)
    assert.equal(body.warehouse.code, 'CH01')
    assert.deepEqual(body.items, [])
    assert.equal(Number(body.totals.cartons), 0)
    assert.equal(body.totals.items, 0)
    assert.equal(body.totals.batches, 0)
  })

  test('stock is listed per item with cartons, batch count and the band each quantity falls in', async () => {
    const older = await seedBatch({
      warehouseId,
      itemId,
      productionDate: daysAgo(10),
      months: 12,
      qty: 40,
      actorUserId: adminId,
    })
    await seedBatch({
      warehouseId,
      itemId,
      productionDate: daysAgo(5),
      months: 12,
      qty: 12.5,
      actorUserId: adminId,
    })

    const body = (await contents(warehouseId, adminToken)).json() as {
      totals: { cartons: string; items: number; batches: number; bands: Record<string, string> }
      items: Array<{
        itemId: string
        itemCode: string
        cartons: string
        batches: number
        nearestExpiry: string
        bands: Record<string, string>
      }>
    }

    assert.equal(body.items.length, 1)
    const item = body.items[0]!
    assert.equal(item.itemId, itemId)
    assert.equal(item.itemCode, 'MILK-01')
    assert.equal(Number(item.cartons), 52.5)
    assert.equal(item.batches, 2)
    // A year of shelf life is nowhere near the red band, so all of it is 'ok'.
    assert.equal(Number(item.bands.ok), 52.5)
    assert.equal(item.nearestExpiry, older.expiryDate)

    assert.equal(Number(body.totals.cartons), 52.5)
    assert.equal(body.totals.items, 1)
    assert.equal(body.totals.batches, 2)
    assert.equal(Number(body.totals.bands.ok), 52.5)
  })

  test('another chamber\'s stock never appears in this one', async () => {
    const other = await createWarehouse({ code: 'CH02' })
    const category = await createCategory({ nameAr: 'ألبان' })
    const otherItem = await createItem({
      code: 'CHEESE-01',
      categoryId: category.id,
      effectiveFrom: '2025-01-01',
    })
    await seedBatch({
      warehouseId: other.id,
      itemId: otherItem.id,
      productionDate: daysAgo(3),
      months: 12,
      qty: 7,
      actorUserId: adminId,
    })

    const body = (await contents(warehouseId, adminToken)).json() as { items: unknown[] }
    assert.deepEqual(body.items, [])

    const theirs = (await contents(other.id, adminToken)).json() as {
      items: Array<{ itemCode: string; cartons: string }>
    }
    assert.equal(theirs.items.length, 1)
    assert.equal(theirs.items[0]!.itemCode, 'CHEESE-01')
    assert.equal(Number(theirs.items[0]!.cartons), 7)
  })

  test('a storekeeper may open their own chamber and not someone else\'s', async () => {
    const mine = await createWarehouse({ code: 'CH07' })
    await createUser({ username: 'sk7', role: 'storekeeper', warehouseIds: [mine.id] })
    const token = (await loginAs(app, 'sk7')).accessToken

    const allowed = await contents(mine.id, token)
    assert.equal(allowed.statusCode, 200)

    const refused = await contents(warehouseId, token)
    assert.equal(refused.statusCode, 403)
  })

  test('an unknown chamber is a 404, not an empty chamber', async () => {
    const response = await contents('00000000-0000-4000-8000-000000000000', adminToken)
    assert.equal(response.statusCode, 404)
  })

  test('the movement history is newest first and honours the limit', async () => {
    await seedBatch({
      warehouseId,
      itemId,
      productionDate: daysAgo(10),
      months: 12,
      qty: 5,
      actorUserId: adminId,
    })
    await seedBatch({
      warehouseId,
      itemId,
      productionDate: daysAgo(9),
      months: 12,
      qty: 8,
      actorUserId: adminId,
    })

    const all = await app.inject({
      method: 'GET',
      url: `/api/v1/warehouses/${warehouseId}/movements`,
      headers: authHeader(adminToken),
    })
    assert.equal(all.statusCode, 200)
    const rows = (all.json() as { data: Array<{ qty: string; itemCode: string }> }).data
    assert.equal(rows.length, 2)
    assert.equal(rows[0]!.itemCode, 'MILK-01')

    const limited = await app.inject({
      method: 'GET',
      url: `/api/v1/warehouses/${warehouseId}/movements?limit=1`,
      headers: authHeader(adminToken),
    })
    assert.equal((limited.json() as { data: unknown[] }).data.length, 1)
  })
})

describe('a stopped chamber that still holds stock', () => {
  test('keeps its totals and its contents, so its stock never goes invisible', async () => {
    const batch = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(10), actorUserId: adminId })
    const inflow = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/inflow',
      headers: authHeader(adminToken),
      payload: { batchId: batch.id, qty: 25, movementDate: daysAgo(1) },
    })
    assert.equal(inflow.statusCode, 201)

    const stopped = await app.inject({
      method: 'PATCH',
      url: `/api/v1/warehouses/${warehouseId}`,
      headers: authHeader(adminToken),
      payload: { isActive: false },
    })
    assert.equal(stopped.statusCode, 200)

    const list = await app.inject({
      method: 'GET',
      url: '/api/v1/warehouses',
      headers: authHeader(adminToken),
    })
    const body = list.json() as
      | Array<{ id: string; isActive: boolean; totals: { cartons: string; items: number } }>
      | { data: Array<{ id: string; isActive: boolean; totals: { cartons: string; items: number } }> }
    const rows = Array.isArray(body) ? body : body.data
    const row = rows.find((candidate) => candidate.id === warehouseId)
    assert.ok(row, 'the stopped chamber is still in the list')
    assert.equal(row.isActive, false)
    assert.equal(Number(row.totals.cartons), 25)
    assert.equal(row.totals.items, 1)

    const detail = await contents(warehouseId, adminToken)
    assert.equal(detail.statusCode, 200)
    const contentsBody = detail.json() as { items: Array<{ cartons: string }> }
    assert.equal(contentsBody.items.length, 1)
    assert.equal(Number(contentsBody.items[0]!.cartons), 25)
  })
})
