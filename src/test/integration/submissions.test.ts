/**
 * Dispatch submissions (plan sections 7.12, 8.1 and 8.2).
 *
 * The two things this file exists to prove:
 *
 *   1. Stock moves exactly once per dispatch: never on record, only on approval
 *      (or immediately when the quantity is under the carton threshold).
 *   2. A phone that was offline gets a conflict it can show, not a silent
 *      overwrite and not a lost record.
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { appSql, closeTestPools, ensureSchema, ownerSql, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse, seedBatch } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance
let adminToken: string
let adminId: string
let storeToken: string
let warehouseId: string
let otherWarehouseId: string
let itemId: string
let batchId: string

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)
}

async function balanceOf(batch: string): Promise<number> {
  const rows = await appSql<{ qty: number }>('SELECT qty_on_hand AS qty FROM batch_balances WHERE batch_id = $1', [batch])
  return rows[0]!.qty
}

function dispatch(overrides: Record<string, unknown> = {}) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/submissions',
    headers: { ...authHeader(storeToken), 'x-device-id': 'phone-1' },
    payload: {
      clientUuid: randomUUID(),
      batchId,
      qty: 5,
      movementDate: today(),
      permitNo: `P-${Math.floor(Math.random() * 1_000_000)}`,
      recordedAtDevice: new Date().toISOString(),
      deviceId: 'phone-1',
      ...overrides,
    },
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
  otherWarehouseId = (await createWarehouse({ code: 'CH02' })).id

  const category = await createCategory()
  itemId = (await createItem({ code: 'SUB-01', categoryId: category.id, effectiveFrom: '2025-01-01' })).id

  const batch = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(20), qty: 100, actorUserId: adminId })
  batchId = batch.id

  await createUser({ username: 'store1', role: 'storekeeper', warehouseIds: [warehouseId] })
  storeToken = (await loginAs(app, 'store1')).accessToken
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

describe('POST /submissions', () => {
  test('a small dispatch is approved at once and moves the stock', async () => {
    const response = await dispatch({ qty: 5 })

    assert.equal(response.statusCode, 201)
    const body = response.json() as {
      decision: string
      movementId: string
      submission: { status: string; qtyRequested: number }
    }

    assert.equal(body.decision, 'approved')
    assert.equal(body.submission.status, 'approved')
    assert.ok(body.movementId)
    assert.equal(await balanceOf(batchId), 95)

    const movement = await appSql<{ submission_id: string; type: string; qty: number }>(
      'SELECT submission_id, type, qty FROM movements WHERE id = $1',
      [body.movementId],
    )
    assert.equal(movement[0]!.type, 'outflow')
    assert.equal(movement[0]!.qty, 5)
    assert.ok(movement[0]!.submission_id)
  })

  test('a dispatch above the carton threshold waits for the admin and moves nothing', async () => {
    const response = await dispatch({ qty: 40 })

    assert.equal(response.statusCode, 201)
    const body = response.json() as { decision: string; submission: { status: string } }
    assert.equal(body.decision, 'pending')
    assert.equal(body.submission.status, 'pending')
    assert.equal(await balanceOf(batchId), 100)
  })

  test('a stale offline snapshot comes back as a BATCH_CHANGED conflict, and the record survives', async () => {
    // The phone saw 100; meanwhile the balance fell to 10.
    await ownerSql('UPDATE batch_balances SET qty_on_hand = 10 WHERE batch_id = $1', [batchId])

    const response = await dispatch({ qty: 5, snapshotQty: 100 })

    assert.equal(response.statusCode, 201)
    const body = response.json() as {
      decision: string
      submission: { status: string; conflictDetail: { code: string; available: number } }
    }
    assert.equal(body.decision, 'pending')
    assert.equal(body.submission.status, 'conflict')
    assert.equal(body.submission.conflictDetail.code, 'BATCH_CHANGED')
    assert.equal(body.submission.conflictDetail.available, 10)
    assert.equal(await balanceOf(batchId), 10)
  })

  test('asking for more than is there is a conflict, not a negative balance', async () => {
    await ownerSql('UPDATE batch_balances SET qty_on_hand = 3 WHERE batch_id = $1', [batchId])

    const response = await dispatch({ qty: 5 })
    const body = response.json() as { submission: { status: string; conflictDetail: { code: string } } }

    assert.equal(body.submission.status, 'conflict')
    assert.equal(body.submission.conflictDetail.code, 'INSUFFICIENT_STOCK')
    assert.equal(await balanceOf(batchId), 3)
  })

  test('the same client uuid twice creates one submission', async () => {
    const clientUuid = randomUUID()

    const first = await dispatch({ clientUuid, qty: 40 })
    const second = await dispatch({ clientUuid, qty: 40 })

    assert.equal(first.statusCode, 201)
    assert.equal(second.statusCode, 201)

    const rows = await appSql<{ count: number }>(
      'SELECT count(*)::int AS count FROM dispatch_submissions WHERE client_uuid = $1',
      [clientUuid],
    )
    assert.equal(rows[0]!.count, 1)
    assert.equal(await balanceOf(batchId), 100)
  })

  test('a duplicate permit is a conflict that names the movement holding it', async () => {
    const permitNo = 'PERMIT-777'
    const first = await dispatch({ qty: 2, permitNo })
    assert.equal((first.json() as { decision: string }).decision, 'approved')

    const second = await dispatch({ qty: 2, permitNo })
    const body = second.json() as {
      submission: { status: string; conflictDetail: { code: string; existingMovementId: string } }
    }

    assert.equal(body.submission.status, 'conflict')
    assert.equal(body.submission.conflictDetail.code, 'PERMIT_DUPLICATE')
    assert.equal(body.submission.conflictDetail.existingMovementId, (first.json() as { movementId: string }).movementId)
  })

  test('a storekeeper cannot dispatch from a chamber they are not assigned to', async () => {
    const foreign = await seedBatch({
      warehouseId: otherWarehouseId,
      itemId,
      productionDate: daysAgo(20),
      qty: 10,
      actorUserId: adminId,
    })

    const response = await dispatch({ batchId: foreign.id, qty: 1 })
    assert.equal(response.statusCode, 403)
    assert.equal((response.json() as { error: { code: string } }).error.code, 'WAREHOUSE_NOT_ASSIGNED')
  })
})

describe('approve and reject', () => {
  test('approving moves the stock and links the movement', async () => {
    const created = await dispatch({ qty: 40 })
    const id = (created.json() as { submission: { id: string } }).submission.id

    const approved = await app.inject({
      method: 'POST',
      url: `/api/v1/submissions/${id}/approve`,
      headers: authHeader(adminToken),
      payload: { note: 'checked against the paper note' },
    })

    assert.equal(approved.statusCode, 200)
    const body = approved.json() as { submission: { status: string; movementId: string }; movementId: string }
    assert.equal(body.submission.status, 'approved')
    assert.ok(body.movementId)
    assert.equal(await balanceOf(batchId), 60)
  })

  test('rejecting leaves the stock alone and keeps the reason', async () => {
    const created = await dispatch({ qty: 40 })
    const id = (created.json() as { submission: { id: string } }).submission.id

    const rejected = await app.inject({
      method: 'POST',
      url: `/api/v1/submissions/${id}/reject`,
      headers: authHeader(adminToken),
      payload: { reason: 'wrong destination on the paper permit' },
    })

    assert.equal(rejected.statusCode, 200)
    const body = rejected.json() as { status: string; decisionReason: string; movementId: string | null }
    assert.equal(body.status, 'rejected')
    assert.equal(body.decisionReason, 'wrong destination on the paper permit')
    assert.equal(body.movementId, null)
    assert.equal(await balanceOf(batchId), 100)
  })

  test('a second decision is a 409 ALREADY_DECIDED', async () => {
    const created = await dispatch({ qty: 40 })
    const id = (created.json() as { submission: { id: string } }).submission.id

    await app.inject({
      method: 'POST',
      url: `/api/v1/submissions/${id}/reject`,
      headers: authHeader(adminToken),
      payload: { reason: 'duplicate entry' },
    })

    const again = await app.inject({
      method: 'POST',
      url: `/api/v1/submissions/${id}/approve`,
      headers: authHeader(adminToken),
      payload: {},
    })

    assert.equal(again.statusCode, 409)
    assert.equal((again.json() as { error: { code: string } }).error.code, 'ALREADY_DECIDED')
    assert.equal(await balanceOf(batchId), 100)
  })

  test('approving when the stock has gone is a 409 and the record stays pending', async () => {
    const created = await dispatch({ qty: 40 })
    const id = (created.json() as { submission: { id: string } }).submission.id

    await ownerSql('UPDATE batch_balances SET qty_on_hand = 1 WHERE batch_id = $1', [batchId])

    const approved = await app.inject({
      method: 'POST',
      url: `/api/v1/submissions/${id}/approve`,
      headers: authHeader(adminToken),
      payload: {},
    })

    assert.equal(approved.statusCode, 409)
    assert.equal((approved.json() as { error: { code: string } }).error.code, 'INSUFFICIENT_STOCK')

    const row = await appSql<{ status: string }>('SELECT status FROM dispatch_submissions WHERE id = $1', [id])
    assert.equal(row[0]!.status, 'pending')
  })

  test('a storekeeper cannot approve anything (403)', async () => {
    const created = await dispatch({ qty: 40 })
    const id = (created.json() as { submission: { id: string } }).submission.id

    const approved = await app.inject({
      method: 'POST',
      url: `/api/v1/submissions/${id}/approve`,
      headers: authHeader(storeToken),
      payload: {},
    })

    assert.equal(approved.statusCode, 403)
  })
})

describe('GET /submissions', () => {
  test('a storekeeper sees only their own, the admin sees all', async () => {
    await dispatch({ qty: 40 })

    await createUser({ username: 'store2', role: 'storekeeper', warehouseIds: [warehouseId] })
    const store2Token = (await loginAs(app, 'store2')).accessToken
    const other = await app.inject({
      method: 'POST',
      url: '/api/v1/submissions',
      headers: { ...authHeader(store2Token), 'x-device-id': 'phone-2' },
      payload: {
        clientUuid: randomUUID(),
        batchId,
        qty: 40,
        movementDate: today(),
        permitNo: 'P-STORE2',
        recordedAtDevice: new Date().toISOString(),
        deviceId: 'phone-2',
      },
    })
    assert.equal(other.statusCode, 201)

    const mine = await app.inject({
      method: 'GET',
      url: '/api/v1/submissions',
      headers: authHeader(storeToken),
    })
    const mineRows = (mine.json() as { data: Array<{ storekeeperUsername: string }> }).data
    assert.equal(mineRows.length, 1)
    assert.equal(mineRows[0]!.storekeeperUsername, 'store1')

    const all = await app.inject({
      method: 'GET',
      url: '/api/v1/submissions',
      headers: authHeader(adminToken),
    })
    assert.equal((all.json() as { data: unknown[] }).data.length, 2)
  })
})
