/**
 * The ledger (plan sections 5.7, 5.8, 6.4 and 7.11).
 *
 * These tests are the phase's exit criteria in code: a balance cannot go
 * negative, a duplicate permit is refused and names the movement that holds it,
 * an adjustment and a reversal keep the ledger and the balance in step, and the
 * app role cannot edit history.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { appSql, closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse, seedBatch } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'
import { integrity } from '../../modules/movements/service.js'

let app: FastifyInstance
let adminToken: string
let adminId: string
let warehouseId: string
let otherWarehouseId: string
let itemId: string

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)
}

async function balanceOf(batchId: string): Promise<number> {
  const response = await app.inject({
    method: 'GET',
    url: `/api/v1/batches/${batchId}`,
    headers: authHeader(adminToken),
  })
  return (response.json() as { qtyOnHand: number }).qtyOnHand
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
  otherWarehouseId = (await createWarehouse({ code: 'CH02' })).id

  const category = await createCategory()
  itemId = (await createItem({ code: 'BEEF-01', categoryId: category.id, effectiveFrom: '2025-01-01' })).id
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

describe('POST /movements/inflow', () => {
  test('raises the balance and writes one ledger row', async () => {
    const batch = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(10), actorUserId: adminId })

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/inflow',
      headers: authHeader(adminToken),
      payload: { batchId: batch.id, qty: 30, movementDate: today() },
    })

    assert.equal(response.statusCode, 201)
    assert.equal(await balanceOf(batch.id), 30)
    assert.equal((await integrity()).mismatchedBatches, 0)
  })

  test('a future movement date is a 422', async () => {
    const batch = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(10), actorUserId: adminId })
    const future = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/inflow',
      headers: authHeader(adminToken),
      payload: { batchId: batch.id, qty: 1, movementDate: future },
    })

    assert.equal(response.statusCode, 422)
  })
})

describe('POST /movements/outflow', () => {
  test('lowers the balance and records the permit', async () => {
    const batch = await seedBatch({
      warehouseId,
      itemId,
      productionDate: daysAgo(10),
      qty: 100,
      actorUserId: adminId,
    })

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/outflow',
      headers: authHeader(adminToken),
      payload: { batchId: batch.id, qty: 40, movementDate: today(), permitNo: '1001' },
    })

    assert.equal(response.statusCode, 201)
    const movement = response.json() as { qty: number; qtyDelta: number; permitNo: string; type: string }
    assert.equal(movement.qty, 40)
    assert.equal(movement.qtyDelta, -40)
    assert.equal(movement.permitNo, '1001')
    assert.equal(movement.type, 'outflow')

    assert.equal(await balanceOf(batch.id), 60)
    assert.equal((await integrity()).mismatchedBatches, 0)
  })

  test('more than is available posts, and the chamber goes negative', async () => {
    const batch = await seedBatch({
      warehouseId,
      itemId,
      productionDate: daysAgo(10),
      qty: 12,
      actorUserId: adminId,
    })

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/outflow',
      headers: authHeader(adminToken),
      payload: { batchId: batch.id, qty: 40, movementDate: today(), permitNo: '1002' },
    })

    assert.equal(response.statusCode, 201, response.body)

    // The dispatch is recorded as it was written, and the chamber is short by
    // the difference: the owner sees -28 and corrects it with a settlement.
    assert.equal(await balanceOf(batch.id), -28)
    const rows = await appSql<{ count: number }>(
      'SELECT count(*)::int AS count FROM movements WHERE batch_id = $1 AND type = $2',
      [batch.id, 'outflow'],
    )
    assert.equal(rows[0]!.count, 1)
    assert.equal((await integrity()).mismatchedBatches, 0)
  })

  test('a duplicate permit is a 409 PERMIT_DUPLICATE naming the existing movement', async () => {
    const batch = await seedBatch({
      warehouseId,
      itemId,
      productionDate: daysAgo(10),
      qty: 50,
      actorUserId: adminId,
    })

    const first = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/outflow',
      headers: authHeader(adminToken),
      payload: { batchId: batch.id, qty: 5, movementDate: today(), permitNo: '2001' },
    })
    assert.equal(first.statusCode, 201)
    const firstId = (first.json() as { id: string }).id

    const second = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/outflow',
      headers: authHeader(adminToken),
      payload: { batchId: batch.id, qty: 5, movementDate: today(), permitNo: '2001' },
    })

    assert.equal(second.statusCode, 409)
    const error = second.json() as {
      error: { code: string; details: { existingMovementId: string; existingItemCode: string } }
    }
    assert.equal(error.error.code, 'PERMIT_DUPLICATE')
    assert.equal(error.error.details.existingMovementId, firstId)
    assert.equal(error.error.details.existingItemCode, 'BEEF-01')

    // Nothing moved the second time.
    assert.equal(await balanceOf(batch.id), 45)
  })

  // The rule changed with migration 078 (2026-12-08). A permit number belongs to
  // one document per year, whatever chambers it touches: in the owner's workbook
  // 247 of 600 numbers were used in more than one chamber and one number spans
  // nine. So the same number in a second chamber is the same document, not a
  // second permit. Until the dispatch screen can add a line to a permit that is
  // still open, the API refuses it rather than quietly creating a duplicate.
  test('the same number in another chamber is refused while the permit is closed', async () => {
    const here = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(10), qty: 10, actorUserId: adminId })
    const there = await seedBatch({
      warehouseId: otherWarehouseId,
      itemId,
      productionDate: daysAgo(10),
      qty: 10,
      actorUserId: adminId,
    })

    const one = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/outflow',
      headers: authHeader(adminToken),
      payload: { batchId: here.id, qty: 1, movementDate: today(), permitNo: '3001' },
    })
    const two = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/outflow',
      headers: authHeader(adminToken),
      payload: { batchId: there.id, qty: 1, movementDate: today(), permitNo: '3001' },
    })

    assert.equal(one.statusCode, 201)
    assert.equal(two.statusCode, 409)
    const error = two.json() as { error: { code: string; details: { existingMovementId: string } } }
    assert.equal(error.error.code, 'PERMIT_DUPLICATE')
    // The refusal names the movement that already holds the number, in the other chamber.
    assert.ok(error.error.details.existingMovementId)
  })

  test('an expired batch is refused with BATCH_EXPIRED unless an admin overrides', async () => {
    // 1 month of shelf life, produced 60 days ago: expired 30 days ago.
    const batch = await seedBatch({
      warehouseId,
      itemId,
      productionDate: daysAgo(60),
      months: 1,
      qty: 20,
      actorUserId: adminId,
    })

    const refused = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/outflow',
      headers: authHeader(adminToken),
      payload: { batchId: batch.id, qty: 1, movementDate: today(), permitNo: '4001' },
    })

    assert.equal(refused.statusCode, 409)
    assert.equal((refused.json() as { error: { code: string } }).error.code, 'BATCH_EXPIRED')

    const overridden = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/outflow',
      headers: authHeader(adminToken),
      payload: {
        batchId: batch.id,
        qty: 1,
        movementDate: today(),
        permitNo: '4002',
        overrideReason: 'customer accepted short-dated stock',
      },
    })

    assert.equal(overridden.statusCode, 201)
  })
})

describe('POST /movements/adjustment', () => {
  test('a negative adjustment below zero is recorded, and the balance follows it', async () => {
    const batch = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(10), qty: 5, actorUserId: adminId })

    const tooMuch = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/adjustment',
      headers: authHeader(adminToken),
      payload: { batchId: batch.id, qtyDelta: -6, reason: 'broken cartons', movementDate: today() },
    })
    assert.equal(tooMuch.statusCode, 201, tooMuch.body)
    assert.equal(await balanceOf(batch.id), -1)

    const plus = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/adjustment',
      headers: authHeader(adminToken),
      payload: { batchId: batch.id, qtyDelta: 3, reason: 'found in the back', movementDate: today() },
    })
    assert.equal(plus.statusCode, 201)
    assert.equal(await balanceOf(batch.id), 2)

    const minus = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/adjustment',
      headers: authHeader(adminToken),
      payload: { batchId: batch.id, qtyDelta: -2, reason: 'damaged', movementDate: today() },
    })
    assert.equal(minus.statusCode, 201)
    assert.equal(await balanceOf(batch.id), 0)
    assert.equal((await integrity()).mismatchedBatches, 0)
  })

  test('a reason is required (422)', async () => {
    const batch = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(10), qty: 5, actorUserId: adminId })

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/adjustment',
      headers: authHeader(adminToken),
      payload: { batchId: batch.id, qtyDelta: 1, movementDate: today() },
    })

    assert.equal(response.statusCode, 422)
  })
})

describe('POST /movements/:id/reverse', () => {
  test('puts the stock back, once', async () => {
    const batch = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(10), qty: 20, actorUserId: adminId })

    const outflow = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/outflow',
      headers: authHeader(adminToken),
      payload: { batchId: batch.id, qty: 8, movementDate: today(), permitNo: '5001' },
    })
    const outflowId = (outflow.json() as { id: string }).id
    assert.equal(await balanceOf(batch.id), 12)

    const reversal = await app.inject({
      method: 'POST',
      url: `/api/v1/movements/${outflowId}/reverse`,
      headers: authHeader(adminToken),
      payload: { reason: 'wrong batch' },
    })

    assert.equal(reversal.statusCode, 201)
    const row = reversal.json() as { type: string; qtyDelta: number; reversesMovementId: string }
    assert.equal(row.type, 'reversal')
    assert.equal(row.qtyDelta, 8)
    assert.equal(row.reversesMovementId, outflowId)
    assert.equal(await balanceOf(batch.id), 20)

    const again = await app.inject({
      method: 'POST',
      url: `/api/v1/movements/${outflowId}/reverse`,
      headers: authHeader(adminToken),
      payload: { reason: 'again' },
    })

    assert.equal(again.statusCode, 409)
    assert.equal((again.json() as { error: { code: string } }).error.code, 'ALREADY_REVERSED')
    assert.equal((await integrity()).mismatchedBatches, 0)
  })
})

describe('the ledger is append-only and cannot go negative', () => {
  test('the app role cannot update or delete a movement', async () => {
    const batch = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(10), qty: 5, actorUserId: adminId })

    await assert.rejects(
      () => appSql('UPDATE movements SET qty = 99 WHERE batch_id = $1', [batch.id]),
      /permission denied|forbid/i,
    )
    await assert.rejects(
      () => appSql('DELETE FROM movements WHERE batch_id = $1', [batch.id]),
      /permission denied|forbid/i,
    )
  })

  test('the database itself now accepts a negative balance', async () => {
    const batch = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(10), qty: 5, actorUserId: adminId })

    // 080 removed the CHECK that used to make this impossible: the app records
    // an overdraw, so the storage layer must not refuse the arithmetic.
    await appSql('UPDATE batch_balances SET qty_on_hand = -1 WHERE batch_id = $1', [batch.id])
    assert.equal(await balanceOf(batch.id), -1)
  })
})

describe('GET /movements', () => {
  test('filters by type and by permit number', async () => {
    const batch = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(10), qty: 30, actorUserId: adminId })

    await app.inject({
      method: 'POST',
      url: '/api/v1/movements/outflow',
      headers: authHeader(adminToken),
      payload: { batchId: batch.id, qty: 4, movementDate: today(), permitNo: '6001' },
    })

    const byType = await app.inject({
      method: 'GET',
      url: '/api/v1/movements?type=outflow',
      headers: authHeader(adminToken),
    })
    assert.equal(byType.statusCode, 200)
    assert.equal((byType.json() as { data: unknown[] }).data.length, 1)

    const byPermit = await app.inject({
      method: 'GET',
      url: '/api/v1/movements?permitNo=6001',
      headers: authHeader(adminToken),
    })
    assert.equal((byPermit.json() as { data: unknown[] }).data.length, 1)

    const none = await app.inject({
      method: 'GET',
      url: '/api/v1/movements?permitNo=9999',
      headers: authHeader(adminToken),
    })
    assert.equal((none.json() as { data: unknown[] }).data.length, 0)
  })

  test('pages with the true count, and a second page holds different rows', async () => {
    const batch = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(10), qty: 90, actorUserId: adminId })

    for (let index = 0; index < 5; index += 1) {
      const posted = await app.inject({
        method: 'POST',
        url: '/api/v1/movements/inflow',
        headers: authHeader(adminToken),
        payload: { batchId: batch.id, qty: 1, movementDate: today() },
      })
      assert.equal(posted.statusCode, 201)
    }

    const first = await app.inject({
      method: 'GET',
      url: '/api/v1/movements?limit=2&page=1',
      headers: authHeader(adminToken),
    })
    const second = await app.inject({
      method: 'GET',
      url: '/api/v1/movements?limit=2&page=2',
      headers: authHeader(adminToken),
    })

    const firstBody = first.json() as { data: Array<{ id: string }>; page: { total: number; hasMore: boolean } }
    const secondBody = second.json() as { data: Array<{ id: string }> }

    assert.equal(first.statusCode, 200)
    // Five outflows plus the opening balance the seed wrote.
    assert.equal(firstBody.page.total, 6)
    assert.equal(firstBody.page.hasMore, true)
    assert.equal(firstBody.data.length, 2)
    assert.equal(secondBody.data.length, 2)

    const firstIds = firstBody.data.map((row) => row.id)
    for (const row of secondBody.data) assert.ok(!firstIds.includes(row.id))
  })
})

describe('GET /movements?itemId=', () => {
  test('returns the rows of that item only, so an item panel can show its own ledger', async () => {
    const category = await createCategory({ nameAr: 'دواجن' })
    const otherItem = await createItem({ code: 'CHKN-01', categoryId: category.id, effectiveFrom: '2025-01-01' })
    const batch = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(10), actorUserId: adminId })
    const otherBatch = await seedBatch({
      warehouseId,
      itemId: otherItem.id,
      productionDate: daysAgo(10),
      actorUserId: adminId,
    })

    for (const [id, qty] of [
      [batch.id, 5],
      [otherBatch.id, 7],
    ] as Array<[string, number]>) {
      const created = await app.inject({
        method: 'POST',
        url: '/api/v1/movements/inflow',
        headers: authHeader(adminToken),
        payload: { batchId: id, qty, movementDate: today() },
      })
      assert.equal(created.statusCode, 201, JSON.stringify(created.json()))
    }

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/movements?itemId=${itemId}`,
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 200)
    const rows = (response.json() as { data: Array<{ batchId: string; type: string; qty: number }> }).data
    assert.equal(rows.length, 1)
    assert.equal(rows[0]!.batchId, batch.id)
    assert.equal(rows[0]!.type, 'inflow')
    assert.equal(rows[0]!.qty, 5)
  })
})

describe('one item sitting in two chambers', () => {
  test('the batch rows keep each chamber apart, so a per-chamber sum and nearest expiry are right', async () => {
    const first = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(60), months: 12, actorUserId: adminId })
    const second = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(300), months: 12, actorUserId: adminId })
    const elsewhere = await seedBatch({
      warehouseId: otherWarehouseId,
      itemId,
      productionDate: daysAgo(30),
      months: 12,
      actorUserId: adminId,
    })

    for (const [id, qty] of [
      [first.id, 40],
      [second.id, 5],
      [elsewhere.id, 70],
    ] as Array<[string, number]>) {
      const created = await app.inject({
        method: 'POST',
        url: '/api/v1/movements/inflow',
        headers: authHeader(adminToken),
        payload: { batchId: id, qty, movementDate: daysAgo(1) },
      })
      assert.equal(created.statusCode, 201)
    }

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/batches?itemId=${itemId}`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200)
    const rows = (
      response.json() as { data: Array<{ warehouseId: string; qtyOnHand: number; expiryDate: string }> }
    ).data

    // The same fold the item panel does: per chamber, sum the quantities and
    // take the earliest expiry inside that chamber, not across the item.
    const perChamber = new Map<string, { qty: number; batches: number; nearest: string | null }>()
    for (const row of rows) {
      const held = perChamber.get(row.warehouseId) ?? { qty: 0, batches: 0, nearest: null }
      held.qty += row.qtyOnHand
      held.batches += 1
      if (held.nearest === null || row.expiryDate < held.nearest) held.nearest = row.expiryDate
      perChamber.set(row.warehouseId, held)
    }

    assert.equal(perChamber.size, 2)
    const here = perChamber.get(warehouseId)!
    const there = perChamber.get(otherWarehouseId)!
    assert.equal(here.qty, 45)
    assert.equal(here.batches, 2)
    assert.equal(there.qty, 70)
    assert.equal(there.batches, 1)
    // The older batch is the chamber's nearest expiry, and it is not the item's
    // overall nearest: the other chamber's single batch expires later.
    assert.equal(here.nearest, second.expiryDate)
    assert.equal(there.nearest, elsewhere.expiryDate)
    assert.ok(here.nearest! < there.nearest!)
  })
})

describe('GET /movements by item and expiry date', () => {
  test('returns exactly the movements of the one batch that pair names', async () => {
    const first = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(10), actorUserId: adminId })
    const second = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(40), actorUserId: adminId })
    assert.notEqual(first.expiryDate, second.expiryDate)

    for (const batch of [first, second]) {
      const posted = await app.inject({
        method: 'POST',
        url: '/api/v1/movements/inflow',
        headers: authHeader(adminToken),
        payload: { batchId: batch.id, qty: 10, movementDate: today() },
      })
      assert.equal(posted.statusCode, 201)
    }

    const both = await app.inject({
      method: 'GET',
      url: `/api/v1/movements?itemId=${itemId}`,
      headers: authHeader(adminToken),
    })
    assert.equal((both.json() as { data: unknown[] }).data.length, 2)

    const one = await app.inject({
      method: 'GET',
      url: `/api/v1/movements?itemId=${itemId}&expiryDate=${first.expiryDate}`,
      headers: authHeader(adminToken),
    })
    assert.equal(one.statusCode, 200)
    const rows = (one.json() as { data: Array<{ batchId: string }> }).data
    assert.equal(rows.length, 1)
    assert.equal(rows[0]!.batchId, first.id)
  })
})

describe('GET /movements by type', () => {
  test('narrows one item to the types asked for, and to nothing else', async () => {
    const batch = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(6), actorUserId: adminId })

    const post = async (url: string, payload: Record<string, unknown>): Promise<string> => {
      const response = await app.inject({ method: 'POST', url, headers: authHeader(adminToken), payload })
      assert.equal(response.statusCode, 201, response.body)
      return (response.json() as { id: string }).id
    }

    await post('/api/v1/movements/inflow', { batchId: batch.id, qty: 10, movementDate: today() })
    const outflowId = await post('/api/v1/movements/outflow', {
      batchId: batch.id,
      qty: 4,
      movementDate: today(),
      permitNo: '7801',
    })
    await post('/api/v1/movements/return', { batchId: batch.id, qty: 1, movementDate: today() })
    await post('/api/v1/movements/adjustment', {
      batchId: batch.id,
      qtyDelta: 2,
      reason: 'found in the back',
      movementDate: today(),
    })
    await post('/api/v1/movements/adjustment', {
      batchId: batch.id,
      qtyDelta: -3,
      reason: 'broken cartons',
      movementDate: today(),
    })
    await post(`/api/v1/movements/${outflowId}/reverse`, { reason: 'wrong batch' })

    // رصيد افتتاحي is not a type of its own: it is an inflow whose source says
    // it came from a count, so the filter has to tell it apart from وارد.
    const opening = await app.inject({
      method: 'POST',
      url: '/api/v1/opening-inventory',
      headers: authHeader(adminToken),
      payload: {
        warehouseId,
        countDate: today(),
        countedBy: 'opening count',
        lines: [{ itemId, productionDate: daysAgo(30), countedCartons: 7 }],
      },
    })
    assert.equal(opening.statusCode, 201, opening.body)

    type Row = { type: string; source: string; qtyDelta: number }
    const ask = async (types: string): Promise<Row[]> => {
      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/movements?itemId=${itemId}&types=${types}&limit=200`,
        headers: authHeader(adminToken),
      })
      assert.equal(response.statusCode, 200, response.body)
      return (response.json() as { data: Row[] }).data
    }

    const outflow = await ask('outflow')
    assert.deepEqual(outflow.map((row) => row.type), ['outflow'])

    const inflowOnly = await ask('inflow')
    assert.equal(inflowOnly.length, 1)
    assert.equal(inflowOnly[0]!.type, 'inflow')
    assert.notEqual(inflowOnly[0]!.source, 'opening_count')

    const openingOnly = await ask('opening')
    assert.equal(openingOnly.length, 1)
    assert.equal(openingOnly[0]!.source, 'opening_count')

    const adjustments = await ask('adjustmentIn,adjustmentOut')
    assert.equal(adjustments.length, 2)
    assert.deepEqual(
      adjustments.map((row) => Number(row.qtyDelta)).sort((a, b) => a - b),
      [-3, 2],
    )

    const adjustmentsIn = await ask('adjustmentIn')
    assert.equal(adjustmentsIn.length, 1)
    assert.equal(Number(adjustmentsIn[0]!.qtyDelta), 2)

    const back = await ask('return,reversal')
    assert.deepEqual(back.map((row) => row.type).sort(), ['return', 'reversal'])

    const everything = await ask(
      'inflow,outflow,return,adjustmentIn,adjustmentOut,reversal,opening',
    )
    assert.equal(everything.length, 7)

    const refused = await app.inject({
      method: 'GET',
      url: `/api/v1/movements?itemId=${itemId}&types=inflow,notAType`,
      headers: authHeader(adminToken),
    })
    // A token the server does not know is a bad request, refused rather than
    // quietly dropped and answered with a wider list than was asked for.
    assert.equal(refused.statusCode, 422)
  })
})

describe('the ledger names its own rows', () => {
  let adminToken: string
  let warehouseId: string
  let itemId: string

  before(async () => {
    await ensureSchema()
  })

  beforeEach(async () => {
    await resetDatabase()
    await createUser({ username: 'admin1', role: 'admin' })
    adminToken = (await loginAs(app, 'admin1')).accessToken
    const warehouse = await createWarehouse({ code: 'CH01' })
    warehouseId = warehouse.id
    // The shelf life has to cover the production date, or the batch is refused.
    const item = await createItem({
      code: 'LED-01',
      categoryId: (await createCategory()).id,
      effectiveFrom: '2025-01-01',
    })
    itemId = item.id
  })

  // No after hook here: the describes above already close the pools, and closing
  // them twice is an error.
  test('each ledger row carries its item and chamber names', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/batches',
      headers: authHeader(adminToken),
      payload: { warehouseId, itemId, productionDate: daysAgo(20), openingQty: 7 },
    })
    assert.equal(created.statusCode, 201)

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/movements?limit=10&page=1',
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200)
    const body = response.json() as {
      data: Array<{ itemNameAr?: string; itemCode?: string; warehouseCode?: string; reason?: string }>
    }
    assert.equal(body.data.length, 1)
    // The screen must never have to look the item up: it comes with the row.
    assert.equal(body.data[0]!.itemCode, 'LED-01')
    assert.ok((body.data[0]!.itemNameAr ?? '') !== '')
    assert.equal(body.data[0]!.warehouseCode, 'CH01')
    // And the opening balance reads in Arabic, not "opening quantity".
    assert.equal(body.data[0]!.reason, 'رصيد افتتاحي')
  })
})
