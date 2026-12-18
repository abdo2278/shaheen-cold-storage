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
  warehouseId = (await createWarehouse({ code: 'CH01' })).id
  otherWarehouseId = (await createWarehouse({ code: 'CH02' })).id

  // The keeper works in these chambers: a permit line posts stock out of the
  // chamber its batch lives in, and since the write paths check the chamber, a
  // keeper with none can build nothing.
  await createUser({ username: 'keeper1', role: 'storekeeper', warehouseIds: [warehouseId, otherWarehouseId] })
  keeperToken = (await loginAs(app, 'keeper1')).accessToken
  const category = await createCategory()
  itemId = (await createItem({ code: 'CHK-01', categoryId: category.id, effectiveFrom: '2025-01-01' })).id

  await setThreshold(25)
  batchDay = 10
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
let batchDay = 10
async function stocked(warehouse: string, qty: number): Promise<string> {
  // One batch per warehouse, item and production date: the day moves so a test
  // that needs two batches in the same chamber can have them.
  batchDay += 1
  const batch = await seedBatch({
    warehouseId: warehouse,
    itemId,
    productionDate: `2026-01-${String(batchDay).padStart(2, '0')}`,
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

async function openDraft(permitNo: string): Promise<string> {
  const created = await app.inject({
    method: 'POST',
    url: '/api/v1/permits',
    headers: authHeader(keeperToken),
    payload: { permitNo, permitDate: TODAY, direction: 'outflow' },
  })
  assert.equal(created.statusCode, 201, JSON.stringify(created.json()))
  return (created.json() as { permit: { id: string } }).permit.id
}

function addOutflowLine(permitId: string, batchId: string, qty: number) {
  return app.inject({
    method: 'POST',
    url: `/api/v1/permits/${permitId}/lines`,
    headers: authHeader(keeperToken),
    payload: { batchId, qty, lineDate: TODAY, direction: 'outflow' },
  })
}

async function openPermit(permitNo: string, lines: Array<{ batchId: string; qty: number }>) {
  const permitId = await openDraft(permitNo)

  for (const line of lines) {
    const added = await addOutflowLine(permitId, line.batchId, line.qty)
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

  test('a line larger than its chamber posts and leaves that chamber negative', async () => {
    const first = await stocked(warehouseId, 30)
    const second = await stocked(otherWarehouseId, 3)
    const permitId = await openDraft('P-400')

    /* No line is capped by the chamber's balance (owner, 2026-12-10:
       "متخليهاش تترفض اصلا ... خليها تسلب"). Ten is asked of a batch that holds
       three, and the paper takes it: blocking the line hid the shortage, while a
       negative balance points at the chamber that is short. */
    assert.equal((await addOutflowLine(permitId, first, 10)).statusCode, 201)
    assert.equal((await addOutflowLine(permitId, second, 10)).statusCode, 201)

    const submitted = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/submit`,
      headers: authHeader(keeperToken),
    })
    assert.equal(submitted.statusCode, 200, submitted.body)
    assert.equal((submitted.json() as { status: string }).status, 'approved')

    // Both lines posted: the chamber that could cover its line is ten lighter,
    // and the one that could not is seven short instead of the paper stopping.
    assert.equal((await movementsFor(permitId)).length, 2)
    assert.equal(await balance(first), 20)
    assert.equal(await balance(second), -7)

    // Nothing is left marked as a conflict, and the approval is on the record.
    const lines = await appSql<{ conflict_code: string | null }>(
      `SELECT conflict_code FROM permit_lines WHERE permit_id = $1`,
      [permitId],
    )
    assert.equal(lines.length, 2)
    assert.deepEqual(lines.map((line) => line.conflict_code), [null, null])
    assert.equal(await auditCount(permitId, 'permit.approved'), 1)
    assert.equal(await auditCount(permitId, 'permit.conflict'), 0)

    /* The shortage is shown, not silent. The bell carries it as a negative
       balance, the chamber list counts it in that chamber's total instead of
       dropping the batch, and the batch stays in the chamber's contents so the
       next dispatch from it sees where it stands. */
    const bell = await app.inject({
      method: 'GET',
      url: '/api/v1/notifications',
      headers: authHeader(adminToken),
    })
    assert.equal(bell.statusCode, 200, bell.body)
    const bellItems = (bell.json() as { items: Array<{ source: string; qty: number | null }> }).items
    const negative = bellItems.filter((item) => item.source === 'negative_balance')
    assert.equal(negative.length, 1, 'one negative balance in the bell')
    assert.equal(Number(negative[0]!.qty), -7)

    const chamberList = await app.inject({
      method: 'GET',
      url: '/api/v1/warehouses',
      headers: authHeader(adminToken),
    })
    const chamberRows = (chamberList.json() as { data: Array<{ id: string; totals: { cartons: string } }> }).data
    assert.equal(Number(chamberRows.find((row) => row.id === otherWarehouseId)?.totals.cartons), -7)

    const contents = await app.inject({
      method: 'GET',
      url: `/api/v1/warehouses/${otherWarehouseId}/contents`,
      headers: authHeader(adminToken),
    })
    const contentItems = (contents.json() as { items: Array<{ itemId: string; cartons: string }> }).items
    assert.equal(Number(contentItems[0]?.cartons), -7)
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

  test('a dispatch is dated the day the صرف was made, not the day it reaches the server', async () => {
    const first = await stocked(warehouseId, 30)
    const day = '2026-12-01'
    const sent = await app.inject({
      method: 'POST',
      url: '/api/v1/dispatch',
      headers: authHeader(keeperToken),
      payload: {
        clientUuid: randomUUID(),
        permitNo: 'P-720',
        permitDate: day,
        lines: [{ batchId: first, qty: 5 }],
      },
    })
    assert.equal(sent.statusCode, 201, sent.body)
    const body = sent.json() as { permit: { id: string; permitDate: string } }
    assert.equal(body.permit.permitDate, day)
    const rows = await appSql<{ d: string }>(
      `SELECT movement_date::text AS d FROM movements WHERE permit_id = $1`,
      [body.permit.id],
    )
    assert.deepEqual(rows.map((row) => row.d), [day], 'the movement sits on the day of the issue')
  })

  test('a dispatch larger than the chamber is recorded, not refused', async () => {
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
    assert.equal(sent.statusCode, 201, sent.body)
    const body = sent.json() as { permit: { id: string }; status: string; movementIds: string[] }
    assert.equal(body.status, 'approved')
    assert.equal(body.movementIds.length, 2)
    assert.equal((await movementsFor(body.permit.id)).length, 2)
    assert.equal(await balance(first), 20)
    assert.equal(await balance(second), -7)

    const lines = await appSql<{ conflict_code: string | null }>(
      `SELECT conflict_code FROM permit_lines WHERE permit_id = $1`,
      [body.permit.id],
    )
    assert.deepEqual(lines.map((line) => line.conflict_code), [null, null])
    assert.equal(await auditCount(body.permit.id, 'permit.approved'), 1)
  })
})

describe('deciding several permits in one action', () => {
  async function waiting(permitNo: string, qty: number) {
    const first = await stocked(warehouseId, 60)
    const second = await stocked(otherWarehouseId, 60)
    const permitId = await openPermit(permitNo, [
      { batchId: first, qty },
      { batchId: second, qty },
    ])
    const submitted = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/submit`,
      headers: authHeader(keeperToken),
    })
    assert.equal(submitted.statusCode, 200)
    assert.equal((submitted.json() as { status: string }).status, 'pending')
    return { permitId, first, second }
  }

  test('two waiting permits are approved at once, each still a whole document', async () => {
    const one = await waiting('P-800', 20)
    const two = await waiting('P-801', 20)

    const approved = await app.inject({
      method: 'POST',
      url: '/api/v1/permits/bulk-approve',
      headers: authHeader(adminToken),
      payload: { ids: [one.permitId, two.permitId], note: 'اعتماد دفعة واحدة' },
    })
    assert.equal(approved.statusCode, 200, approved.body)
    const body = approved.json() as { decided: number; totalQty: number; failed: unknown[] }
    assert.equal(body.decided, 2)
    assert.equal(body.failed.length, 0)
    assert.equal(body.totalQty, 80)

    // Every line of both permits was written, and each permit carries exactly one
    // approval entry: the decision is per document, not per line.
    assert.equal((await movementsFor(one.permitId)).length, 2)
    assert.equal((await movementsFor(two.permitId)).length, 2)
    assert.equal(await auditCount(one.permitId, 'permit.approved'), 1)
    assert.equal(await auditCount(two.permitId, 'permit.approved'), 1)
    assert.equal(await balance(one.first), 40)
  })

  test('a permit that cannot be approved fails alone and the other goes through', async () => {
    // The first permit is approved on its own before the batch runs, so when the
    // batch reaches it there is nothing left to decide. The batch must record
    // that one failure and still approve the permit beside it.
    const done = await waiting('P-810', 20)
    const first = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${done.permitId}/approve`,
      headers: authHeader(adminToken),
      payload: {},
    })
    assert.equal(first.statusCode, 200)
    const fresh = await waiting('P-811', 20)

    const approved = await app.inject({
      method: 'POST',
      url: '/api/v1/permits/bulk-approve',
      headers: authHeader(adminToken),
      payload: { ids: [done.permitId, fresh.permitId] },
    })
    assert.equal(approved.statusCode, 200, approved.body)
    const body = approved.json() as { decided: number; failed: Array<{ id: string; code: string }> }
    assert.equal(body.decided, 1)
    assert.equal(body.failed.length, 1)
    assert.equal(body.failed[0]!.id, done.permitId)
    assert.equal(body.failed[0]!.code, 'PERMIT_NOT_OPEN')
    assert.equal((await movementsFor(fresh.permitId)).length, 2, 'the permit beside the failure still posted')
    assert.equal((await movementsFor(done.permitId)).length, 2, 'the failed permit was not written twice')
  })

  test('two waiting permits are rejected at once and neither writes a movement', async () => {
    const one = await waiting('P-820', 20)
    const two = await waiting('P-821', 20)

    const rejected = await app.inject({
      method: 'POST',
      url: '/api/v1/permits/bulk-reject',
      headers: authHeader(adminToken),
      payload: { ids: [one.permitId, two.permitId], reason: 'الأوراق ناقصة' },
    })
    assert.equal(rejected.statusCode, 200, rejected.body)
    assert.equal((rejected.json() as { decided: number }).decided, 2)
    assert.equal((await movementsFor(one.permitId)).length, 0)
    assert.equal((await movementsFor(two.permitId)).length, 0)
    assert.equal(await auditCount(one.permitId, 'permit.rejected'), 1)
    assert.equal(await auditCount(two.permitId, 'permit.rejected'), 1)
  })
})
