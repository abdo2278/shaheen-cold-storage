/**
 * Correcting a batch that was received wrong.
 *
 * The case: the storekeeper takes goods in himself, so a production date typed
 * wrong on the floor is a matter of when, not if. The only way back used to be to
 * reverse the inflow and receive the batch again, which loses the batch and
 * writes two movements the ledger did not need. A correction fixes the batch
 * instead, and the ledger is not touched: the cartons did not move, only what the
 * label on them says.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { appSql, closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance
let adminToken: string
let keeperToken: string
let warehouseId: string
let otherWarehouseId: string
let itemId: string

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)
}

function tomorrow(): string {
  return new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)
}

type BatchBody = {
  id: string
  warehouseId: string
  productionDate: string
  expiryDate: string
  shelfLifeMonths: number
  shelfLifeVersionId: string | null
  qtyOnHand: number
}

async function createBatch(input: { productionDate: string; openingQty?: number }): Promise<BatchBody> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/batches',
    headers: authHeader(adminToken),
    payload: {
      warehouseId,
      itemId,
      productionDate: input.productionDate,
      openingQty: input.openingQty ?? 40,
    },
  })
  assert.equal(response.statusCode, 201, response.body)
  return response.json() as BatchBody
}

function correct(id: string, payload: Record<string, unknown>, token = adminToken) {
  return app.inject({
    method: 'PATCH',
    url: `/api/v1/batches/${id}`,
    headers: authHeader(token),
    payload,
  })
}

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})

beforeEach(async () => {
  await resetDatabase()
  await createUser({ username: 'admin1', role: 'admin' })
  adminToken = (await loginAs(app, 'admin1')).accessToken
  await createUser({ username: 'keeper1', role: 'storekeeper' })
  keeperToken = (await loginAs(app, 'keeper1')).accessToken

  warehouseId = (await createWarehouse({ code: 'CH01' })).id
  otherWarehouseId = (await createWarehouse({ code: 'CH02' })).id
  const category = await createCategory()
  // In force from 2025, so a production date this year always finds a version.
  itemId = (await createItem({ code: 'BEEF-01', categoryId: category.id, months: 12, effectiveFrom: '2025-01-01' }))
    .id
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

describe('PATCH /batches/:id', () => {
  test('a corrected production date carries the expiry with it and leaves the ledger alone', async () => {
    const batch = await createBatch({ productionDate: daysAgo(20), openingQty: 40 })
    const movementsBefore = await appSql<{ count: string }>(
      'SELECT count(*)::text AS count FROM movements WHERE batch_id = $1',
      [batch.id],
    )
    const balanceBefore = await appSql<{ qty: string }>(
      'SELECT qty_on_hand::text AS qty FROM batch_balances WHERE batch_id = $1',
      [batch.id],
    )

    const newDate = daysAgo(40)
    const response = await correct(batch.id, { productionDate: newDate, reason: 'التاريخ على الكرتونة 40 يوم' })

    assert.equal(response.statusCode, 200, response.body)
    const updated = response.json() as BatchBody
    assert.equal(updated.productionDate, newDate)
    assert.notEqual(updated.expiryDate, batch.expiryDate)
    // Expiry is production plus the shelf life, once, never a timestamp.
    assert.equal(updated.expiryDate, `${Number(newDate.slice(0, 4)) + 1}${newDate.slice(4)}`)
    assert.equal(updated.shelfLifeMonths, 12)
    assert.equal(updated.qtyOnHand, batch.qtyOnHand)

    const movementsAfter = await appSql<{ count: string }>(
      'SELECT count(*)::text AS count FROM movements WHERE batch_id = $1',
      [batch.id],
    )
    const balanceAfter = await appSql<{ qty: string }>(
      'SELECT qty_on_hand::text AS qty FROM batch_balances WHERE batch_id = $1',
      [batch.id],
    )
    assert.equal(movementsAfter[0]!.count, movementsBefore[0]!.count)
    assert.equal(balanceAfter[0]!.qty, balanceBefore[0]!.qty)
  })

  test('moving a batch to another chamber keeps both dates and writes no movement', async () => {
    const batch = await createBatch({ productionDate: daysAgo(15), openingQty: 12 })

    const response = await correct(batch.id, { warehouseId: otherWarehouseId, reason: 'اتحفظ في العنبر الغلط' })

    assert.equal(response.statusCode, 200, response.body)
    const updated = response.json() as BatchBody
    assert.equal(updated.warehouseId, otherWarehouseId)
    assert.equal(updated.productionDate, batch.productionDate)
    assert.equal(updated.expiryDate, batch.expiryDate)

    const movements = await appSql<{ count: string }>(
      'SELECT count(*)::text AS count FROM movements WHERE batch_id = $1',
      [batch.id],
    )
    assert.equal(movements[0]!.count, '1')
  })

  test('one audit row holds the old value, the new value and the reason', async () => {
    const batch = await createBatch({ productionDate: daysAgo(10), openingQty: 5 })
    const newDate = daysAgo(25)

    assert.equal((await correct(batch.id, { productionDate: newDate, reason: 'غلطة في الشهر' })).statusCode, 200)

    const rows = await appSql<{
      action: string
      entity: string
      entity_id: string
      before_json: Record<string, unknown>
      after_json: Record<string, unknown>
    }>(
      `SELECT action, entity, entity_id, before_json, after_json
         FROM audit_log
        WHERE action = 'batch.corrected' AND entity_id = $1`,
      [batch.id],
    )

    assert.equal(rows.length, 1)
    assert.equal(rows[0]!.entity, 'batch')
    assert.equal(rows[0]!.before_json.productionDate, batch.productionDate)
    assert.equal(rows[0]!.before_json.expiryDate, batch.expiryDate)
    assert.equal(rows[0]!.after_json.productionDate, newDate)
    assert.notEqual(rows[0]!.after_json.expiryDate, batch.expiryDate)
    assert.equal(rows[0]!.after_json.reason, 'غلطة في الشهر')
  })

  test('a correction that would land on another batch of the same item and day is a 409', async () => {
    const first = await createBatch({ productionDate: daysAgo(30), openingQty: 10 })
    const second = await createBatch({ productionDate: daysAgo(31), openingQty: 10 })

    const response = await correct(second.id, { productionDate: first.productionDate, reason: 'توحيد التاريخ' })

    assert.equal(response.statusCode, 409, response.body)
    const body = response.json() as { error: { code: string; details?: { batchId?: string } } }
    assert.equal(body.error.code, 'BATCH_EXISTS')
    assert.equal(body.error.details?.batchId, first.id)

    // Nothing moved: the batch still has the date it came in with.
    const unchanged = await appSql<{ production_date: string }>(
      'SELECT production_date::text AS production_date FROM batches WHERE id = $1',
      [second.id],
    )
    assert.equal(unchanged[0]!.production_date, second.productionDate)
  })

  test('the same chamber move into a chamber that already holds that item and day is a 409', async () => {
    const first = await createBatch({ productionDate: daysAgo(12), openingQty: 3 })
    const moved = await correct(first.id, { warehouseId: otherWarehouseId, reason: 'العنبر الصح' })
    assert.equal(moved.statusCode, 200, moved.body)

    const second = await createBatch({ productionDate: daysAgo(12), openingQty: 4 })
    // A second batch of the same item and day in CH01 is its own batch; moving it
    // onto CH02 would collide with the one already there.
    const response = await correct(second.id, { warehouseId: otherWarehouseId, reason: 'العنبر الصح' })
    assert.equal(response.statusCode, 409, response.body)
  })

  test('a production date in the future is a 422', async () => {
    const batch = await createBatch({ productionDate: daysAgo(5), openingQty: 2 })

    const response = await correct(batch.id, { productionDate: tomorrow(), reason: 'تاريخ مستقبلي' })

    assert.equal(response.statusCode, 422, response.body)
  })

  test('a date with no shelf-life version in force is a 422', async () => {
    const batch = await createBatch({ productionDate: daysAgo(5), openingQty: 2 })

    // The item's first version starts 2025-01-01, so 2024 has no rule to compute
    // an expiry from, and the app must not invent one.
    const response = await correct(batch.id, { productionDate: '2024-06-01', reason: 'قديم' })

    assert.equal(response.statusCode, 422, response.body)
  })

  test('the reason is required and cannot be a word', async () => {
    const batch = await createBatch({ productionDate: daysAgo(5), openingQty: 2 })

    assert.equal((await correct(batch.id, { productionDate: daysAgo(6) })).statusCode, 422)
    assert.equal((await correct(batch.id, { productionDate: daysAgo(6), reason: 'خ' })).statusCode, 422)
  })

  test('nothing typed differently is nothing written', async () => {
    const batch = await createBatch({ productionDate: daysAgo(7), openingQty: 9 })

    const response = await correct(batch.id, {
      productionDate: batch.productionDate,
      warehouseId: batch.warehouseId,
      reason: 'تأكيد',
    })

    assert.equal(response.statusCode, 200, response.body)
    const rows = await appSql<{ count: string }>(
      "SELECT count(*)::text AS count FROM audit_log WHERE action = 'batch.corrected'",
    )
    assert.equal(rows[0]!.count, '0')
  })

  test('a storekeeper cannot correct a batch', async () => {
    const batch = await createBatch({ productionDate: daysAgo(8), openingQty: 6 })

    const response = await correct(batch.id, { productionDate: daysAgo(9), reason: 'مش من حقه' }, keeperToken)
    assert.equal(response.statusCode, 403, response.body)
  })

  test('an unknown batch is a 404', async () => {
    const response = await correct('11111111-1111-4111-8111-111111111111', {
      productionDate: daysAgo(9),
      reason: 'مش موجود',
    })
    assert.equal(response.statusCode, 404, response.body)
  })
})
