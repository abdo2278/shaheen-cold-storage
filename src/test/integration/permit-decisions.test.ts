/**
 * A dispatch is a permit with lines, and the approval decision is taken on the
 * document, not on a line.
 *
 * The owner's case: the quantity he needs is spread over two chambers. One إذن,
 * two lines, one decision. Under the threshold the permit posts as it is
 * submitted; above it the whole permit waits, and the approval writes every
 * line's movement in the same transaction or none of them.
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { appSql, closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse, seedBatch } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance
let adminToken: string
let adminId: string
let keeperToken: string
let warehouseId: string
let otherWarehouseId: string
let itemId: string

const TODAY = new Date().toISOString().slice(0, 10)

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})

beforeEach(async () => {
  await resetDatabase()
  const admin = await createUser({ username: 'admin1', role: 'admin' })
  adminId = admin.id
  adminToken = (await loginAs(app, 'admin1')).accessToken
  await createUser({ username: 'keeper1', role: 'storekeeper' })
  keeperToken = (await loginAs(app, 'keeper1')).accessToken

  warehouseId = (await createWarehouse({ code: 'CH01' })).id
  otherWarehouseId = (await createWarehouse({ code: 'CH02' })).id
  const category = await createCategory()
  itemId = (await createItem({ code: 'CHK-01', categoryId: category.id, effectiveFrom: '2025-01-01' })).id

  await setThreshold(25)
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

async function setThreshold(value: number) {
  await appSql(`UPDATE settings SET value_json = $1::jsonb WHERE key = 'approval.cartonThreshold'`, [
    JSON.stringify(value),
  ])
}

/** A batch with real stock behind it, so a movement can be written against it. */
async function stocked(warehouse: string, qty: number): Promise<string> {
  const batch = await seedBatch({
    warehouseId: warehouse,
    itemId,
    productionDate: '2026-01-10',
    months: 12,
    actorUserId: adminId,
  })
  const loaded = await app.inject({
    method: 'POST',
    url: '/api/v1/movements/inflow',
    headers: authHeader(adminToken),
    payload: { batchId: batch.id, qty, movementDate: TODAY },
  })
  assert.equal(loaded.statusCode, 201)
  return batch.id
}

async function openPermit(permitNo: string, lines: Array<{ batchId: string; qty: number }>) {
  const created = await app.inject({
    method: 'POST',
    url: '/api/v1/permits',
    headers: authHeader(keeperToken),
    payload: { permitNo, permitDate: TODAY, direction: 'outflow' },
  })
  assert.equal(created.statusCode, 201, JSON.stringify(created.json()))
  const permitId = (created.json() as { permit: { id: string } }).permit.id

  for (const line of lines) {
    const added = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/lines`,
      headers: authHeader(keeperToken),
      payload: { ...line, lineDate: TODAY, direction: 'outflow' },
    })
    assert.equal(added.statusCode, 201, JSON.stringify(added.json()))
  }
  return permitId
}

async function movementsFor(permitId: string) {
  return appSql<{ id: string; qty: string }>(
    `SELECT id, qty::text AS qty FROM movements WHERE permit_id = $1 ORDER BY movement_date, id`,
    [permitId],
  )
}

async function auditCount(permitId: string, action: string) {
  const rows = await appSql<{ count: string }>(
    `SELECT count(*)::text AS count FROM audit_log WHERE entity_id = $1 AND action = $2`,
    [permitId, action],
  )
  return Number(rows[0]!.count)
}

async function balance(batchId: string) {
  const rows = await appSql<{ qty: string }>(
    `SELECT qty_on_hand::text AS qty FROM batch_balances WHERE batch_id = $1`,
    [batchId],
  )
  return Number(rows[0]!.qty)
}

describe('a dispatch across two chambers', () => {
  test('under the threshold it posts both lines at once, under one permit number', async () => {
    const first = await stocked(warehouseId, 30)
    const second = await stocked(otherWarehouseId, 30)
    const permitId = await openPermit('P-100', [
      { batchId: first, qty: 10 },
      { batchId: second, qty: 10 },
    ])

    const submitted = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/submit`,
      headers: authHeader(keeperToken),
    })
    assert.equal(submitted.statusCode, 200)
    const body = submitted.json() as { status: string; movementIds: string[] }
    assert.equal(body.status, 'approved')
    assert.equal(body.movementIds.length, 2)

    const movements = await movementsFor(permitId)
    assert.equal(movements.length, 2)
    assert.equal(await balance(first), 20)
    assert.equal(await balance(second), 20)
    assert.equal(await auditCount(permitId, 'permit.approved'), 1, 'one decision, one audit entry')
  })

  test('above the threshold the whole permit waits and nothing is written', async () => {
    const first = await stocked(warehouseId, 30)
    const second = await stocked(otherWarehouseId, 30)
    const permitId = await openPermit('P-200', [
      { batchId: first, qty: 20 },
      { batchId: second, qty: 20 },
    ])

    const submitted = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/submit`,
      headers: authHeader(keeperToken),
    })
    assert.equal(submitted.statusCode, 200)
    const body = submitted.json() as { status: string; movementIds: string[] }
    // 20 + 20 is 40: the threshold is about the total leaving the warehouse.
    assert.equal(body.status, 'pending')
    assert.equal(body.movementIds.length, 0)
    assert.equal((await movementsFor(permitId)).length, 0)
    assert.equal(await balance(first), 30)
    assert.equal(await balance(second), 30)

    const approved = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/approve`,
      headers: authHeader(adminToken),
      payload: {},
    })
    assert.equal(approved.statusCode, 200)
    assert.equal((approved.json() as { status: string }).status, 'approved')
    assert.equal((await movementsFor(permitId)).length, 2)
    assert.equal(await balance(first), 10)
    assert.equal(await balance(second), 10)
    assert.equal(await auditCount(permitId, 'permit.approved'), 1)
  })

  test('rejecting a waiting permit writes none of its lines', async () => {
    const first = await stocked(warehouseId, 30)
    const second = await stocked(otherWarehouseId, 30)
    const permitId = await openPermit('P-300', [
      { batchId: first, qty: 20 },
      { batchId: second, qty: 20 },
    ])

    await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/submit`,
      headers: authHeader(keeperToken),
    })

    const rejected = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/reject`,
      headers: authHeader(adminToken),
      payload: { reason: 'الورقة ناقصة' },
    })
    assert.equal(rejected.statusCode, 200)
    assert.equal((rejected.json() as { status: string }).status, 'rejected')
    assert.equal((await movementsFor(permitId)).length, 0)
    assert.equal(await balance(first), 30)
    assert.equal(await balance(second), 30)
    assert.equal(await auditCount(permitId, 'permit.rejected'), 1)
  })

  test('a line that cannot be covered stops the whole permit, so nothing posts half', async () => {
    const first = await stocked(warehouseId, 30)
    const second = await stocked(otherWarehouseId, 3)
    const permitId = await openPermit('P-400', [
      { batchId: first, qty: 10 },
      { batchId: second, qty: 10 },
    ])

    const submitted = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/submit`,
      headers: authHeader(keeperToken),
    })
    assert.equal(submitted.statusCode, 200)
    assert.equal((submitted.json() as { status: string }).status, 'conflict')
    assert.equal((await movementsFor(permitId)).length, 0)
    assert.equal(await balance(first), 30, 'the line that could be covered was not written either')
    assert.equal(await balance(second), 3)
  })
})

describe('the dispatch endpoint the phone calls', () => {
  async function sendDispatch(permitNo: string, lines: Array<{ batchId: string; qty: number }>, uuid: string) {
    return app.inject({
      method: 'POST',
      url: '/api/v1/dispatch',
      headers: authHeader(keeperToken),
      payload: { clientUuid: uuid, permitNo, lines },
    })
  }

  test('one permit, two chambers, two movements, and a resend writes nothing new', async () => {
    const first = await stocked(warehouseId, 30)
    const second = await stocked(otherWarehouseId, 30)
    const uuid = randomUUID()
    const lines = [
      { batchId: first, qty: 10 },
      { batchId: second, qty: 10 },
    ]

    const sent = await sendDispatch('P-500', lines, uuid)
    assert.equal(sent.statusCode, 201, sent.body)
    const body = sent.json() as {
      permit: { id: string; lineCount: number; permitNo: string }
      status: string
      movementIds: string[]
      replayed: boolean
    }
    assert.equal(body.status, 'approved')
    assert.equal(body.replayed, false)
    assert.equal(body.permit.lineCount, 2)
    assert.equal(body.movementIds.length, 2)
    assert.equal((await movementsFor(body.permit.id)).length, 2)

    // The same phone uuid, sent again after a dropped answer: the first decision
    // comes back and no second movement is written.
    const again = await sendDispatch('P-500', lines, uuid)
    assert.equal(again.statusCode, 200)
    assert.equal((again.json() as { replayed: boolean }).replayed, true)
    assert.equal((await movementsFor(body.permit.id)).length, 2)
    assert.equal(await balance(first), 20)
    assert.equal(await balance(second), 20)
    assert.equal(await auditCount(body.permit.id, 'permit.approved'), 1)
  })

  test('above the threshold the dispatch waits as one permit and reaches the queue', async () => {
    const first = await stocked(warehouseId, 30)
    const second = await stocked(otherWarehouseId, 30)
    const sent = await sendDispatch(
      'P-600',
      [
        { batchId: first, qty: 20 },
        { batchId: second, qty: 20 },
      ],
      randomUUID(),
    )
    assert.equal(sent.statusCode, 201, sent.body)
    const body = sent.json() as { permit: { id: string }; status: string; movementIds: string[] }
    assert.equal(body.status, 'pending')
    assert.equal(body.movementIds.length, 0)
    assert.equal((await movementsFor(body.permit.id)).length, 0)

    const queue = await app.inject({
      method: 'GET',
      url: '/api/v1/permits/queue',
      headers: authHeader(adminToken),
    })
    assert.equal(queue.statusCode, 200)
    const rows = (queue.json() as { data: Array<{ id: string; qtyTotal: string; lineCount: number }> }).data
    const row = rows.find((candidate) => candidate.id === body.permit.id)
    assert.ok(row, 'the waiting permit is in the queue')
    assert.equal(row!.lineCount, 2)
    assert.equal(Number(row!.qtyTotal), 40)
  })

  test('a dispatch one line cannot cover answers 409 and writes nothing', async () => {
    const first = await stocked(warehouseId, 30)
    const second = await stocked(otherWarehouseId, 3)
    const sent = await sendDispatch(
      'P-700',
      [
        { batchId: first, qty: 10 },
        { batchId: second, qty: 10 },
      ],
      randomUUID(),
    )
    assert.equal(sent.statusCode, 409)
    const body = sent.json() as { code: string; reason: string; requestedQty: number; currentQty: number; permitId: string }
    assert.equal(body.code, 'CONFLICT')
    assert.equal(body.reason, 'INSUFFICIENT_STOCK')
    assert.equal(body.requestedQty, 10)
    assert.equal(body.currentQty, 3)
    assert.equal((await movementsFor(body.permitId)).length, 0)
    assert.equal(await balance(first), 30)
  })
})
