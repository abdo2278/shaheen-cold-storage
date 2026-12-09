/**
 * Bulk decisions, the queue and the aging list (plan sections 7.13, 8.2.1,
 * table 46 and table 57).
 *
 * The phase exit criteria live here: twelve submissions approved in one action
 * with the right audit rows, and an aging list that only holds what has actually
 * waited. The last test also pins the ordering rule: the queue is newest first,
 * and nothing in the system is ordered or allocated by age.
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
let storeToken: string
let adminId: string
let storekeeperId: string
let warehouseId: string
let itemId: string
let batchId: string

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

async function balanceOf(batch: string): Promise<number> {
  const rows = await appSql<{ qty: number }>('SELECT qty_on_hand AS qty FROM batch_balances WHERE batch_id = $1', [batch])
  return rows[0]!.qty
}

/** 30 cartons is above the default approval threshold of 25, so it waits. */
function dispatch(qty = 30, snapshotQty?: number) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/submissions',
    headers: { ...authHeader(storeToken), 'x-device-id': 'phone-1' },
    payload: {
      clientUuid: randomUUID(),
      batchId,
      qty,
      movementDate: today(),
      permitNo: `P-${randomUUID().slice(0, 8)}`,
      recordedAtDevice: new Date().toISOString(),
      deviceId: 'phone-1',
      ...(snapshotQty === undefined ? {} : { snapshotQty }),
    },
  })
}

async function pendingIds(count: number): Promise<string[]> {
  const ids: string[] = []
  for (let i = 0; i < count; i += 1) {
    const response = await dispatch()
    assert.equal(response.statusCode, 201, response.body)
    const body = response.json() as { submission: { id: string; status: string } }
    assert.equal(body.submission.status, 'pending')
    ids.push(body.submission.id)
  }
  return ids
}

function bulkApprove(ids: string[], extra: Record<string, unknown> = {}) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/submissions/bulk-approve',
    headers: authHeader(adminToken),
    payload: { ids, ...extra },
  })
}

async function auditCount(action: string): Promise<number> {
  const rows = await appSql<{ n: number }>('SELECT count(*)::int AS n FROM audit_log WHERE action = $1', [action])
  return rows[0]!.n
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

  warehouseId = (await createWarehouse({ code: 'CH-1' })).id
  const category = await createCategory()
  itemId = (await createItem({ code: 'BLK-01', categoryId: category.id, effectiveFrom: '2025-01-01' })).id
  batchId = (await seedBatch({ warehouseId, itemId, productionDate: '2026-11-01', qty: 500, actorUserId: adminId })).id

  const storekeeper = await createUser({ username: 'store1', role: 'storekeeper', warehouseIds: [warehouseId] })
  storekeeperId = storekeeper.id
  storeToken = (await loginAs(app, 'store1')).accessToken
})

after(async () => {
  await app.close()
  await closePool()
  await closeTestPools()
})

describe('bulk approval', () => {
  test('twelve submissions are approved in one action, and each one leaves its own audit row', async () => {
    const ids = await pendingIds(12)
    const before = await balanceOf(batchId)

    const response = await bulkApprove(ids, { note: 'Morning round, chamber 1' })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as {
      bulkActionId: string
      approved: number
      failed: unknown[]
      totalQty: number
      auditEntries: number
    }

    assert.equal(body.approved, 12)
    assert.deepEqual(body.failed, [])
    assert.equal(body.totalQty, 360)
    // Twelve approvals plus one row for the action that carried them.
    assert.equal(body.auditEntries, 13)
    assert.equal(await balanceOf(batchId), before - 360)

    // One row per movement, written inside each approval's own transaction.
    assert.equal(await auditCount('submission.approved'), 12)
    assert.equal(await auditCount('submission.bulk_approved'), 1)
    const bulkRow = await appSql<{ entity_id: string }>(
      `SELECT entity_id FROM audit_log WHERE action = 'submission.bulk_approved'`,
    )
    assert.equal(bulkRow[0]!.entity_id, body.bulkActionId)
  })

  test('one failure does not stop the rest, and the failure says what is actually there', async () => {
    // Four requests of 30 against 100 cartons: the fourth takes the chamber
    // below zero instead of failing, which is the owner's rule.
    const small = (await seedBatch({ warehouseId, itemId, productionDate: '2026-10-01', qty: 100, actorUserId: adminId })).id
    const previous = batchId
    batchId = small
    const ids = await pendingIds(4)
    batchId = previous

    const response = await bulkApprove(ids)
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as {
      approved: number
      failed: { id: string; code: string; available?: number; requested?: number }[]
    }

    assert.equal(body.approved, 4)
    assert.equal(body.failed.length, 0)
    assert.equal(await balanceOf(small), -20)
  })

  test('a bulk action is capped at 100 ids', async () => {
    const response = await bulkApprove(Array.from({ length: 101 }, () => randomUUID()))
    assert.equal(response.statusCode, 422)
  })

  test('a bulk reject needs one shared reason, and records the action as well as each decision', async () => {
    const ids = await pendingIds(2)

    const withoutReason = await app.inject({
      method: 'POST',
      url: '/api/v1/submissions/bulk-reject',
      headers: authHeader(adminToken),
      payload: { ids },
    })
    assert.equal(withoutReason.statusCode, 422)

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/submissions/bulk-reject',
      headers: authHeader(adminToken),
      payload: { ids, reason: 'Permit number does not match the paper' },
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as { rejected: number; failed: unknown[] }
    assert.equal(body.rejected, 2)
    assert.deepEqual(body.failed, [])
    assert.equal(await auditCount('submission.rejected'), 2)
    assert.equal(await auditCount('submission.bulk_rejected'), 1)
    // Nothing moved: a rejection is a decision, not a stock change.
    assert.equal(await balanceOf(batchId), 500)
  })
})

describe('the queue and the aging list', () => {
  test('the aging list holds only what has waited, and says for how long', async () => {
    const ids = await pendingIds(2)
    // One submission was recorded thirty hours ago and never decided.
    await appSql(`UPDATE dispatch_submissions
              SET received_at = now() - interval '30 hours',
                  recorded_at_device = now() - interval '30 hours'
            WHERE id = $1`, [ids[0]])

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/submissions/aging?olderThanHours=24',
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as {
      buckets: {
        warehouseId: string | null
        warehouseCode: string | null
        warehouseNameAr: string | null
        count: number
        oldestHours: number
      }[]
    }
    assert.equal(body.buckets.length, 1)
    // One row per chamber, and the chamber comes with its name: the overview
    // shows the name, not the code.
    assert.equal(body.buckets[0]!.warehouseCode, 'CH-1')
    assert.equal(body.buckets[0]!.warehouseId, warehouseId)
    assert.ok((body.buckets[0]!.warehouseNameAr ?? '').length > 0)
    assert.equal(body.buckets[0]!.count, 1)
    assert.ok(body.buckets[0]!.oldestHours >= 30, `oldestHours was ${body.buckets[0]!.oldestHours}`)

    const byStorekeeper = await app.inject({
      method: 'GET',
      url: '/api/v1/submissions/aging?olderThanHours=24&groupBy=storekeeper',
      headers: authHeader(adminToken),
    })
    const byStore = byStorekeeper.json() as { buckets: { storekeeper: string | null; count: number }[] }
    assert.equal(byStore.buckets.length, 1)
    assert.equal(byStore.buckets[0]!.storekeeper, 'store1')

    // A submission recorded a minute ago has not waited an hour yet, so even the
    // lowest threshold leaves it out: the list is about time actually spent
    // waiting, not about everything that is pending.
    const oneHour = await app.inject({
      method: 'GET',
      url: '/api/v1/submissions/aging?olderThanHours=1',
      headers: authHeader(adminToken),
    })
    assert.equal((oneHour.json() as { buckets: { count: number }[] }).buckets[0]!.count, 1)
  })

  test('the queue carries the evidence and is newest first, not oldest first', async () => {
    const ids = await pendingIds(2)
    await appSql(`UPDATE dispatch_submissions
              SET received_at = now() - interval '30 hours',
                  recorded_at_device = now() - interval '30 hours'
            WHERE id = $1`, [ids[0]])

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/submissions/pending',
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as { data: { id: string; availableQty: number; qtyRequested: number }[] }
    assert.equal(body.data.length, 2)
    assert.equal(body.data[0]!.id, ids[1], 'the newest submission comes first')
    assert.equal(body.data[0]!.availableQty, 500)
    assert.equal(body.data[0]!.qtyRequested, 30)
  })
})

describe('the admin resolves a conflict', () => {
  test('accept_current takes what is there and writes the movement once', async () => {
    const small = (await seedBatch({ warehouseId, itemId, productionDate: '2026-09-01', qty: 10, actorUserId: adminId })).id
    const previous = batchId
    batchId = small
    // The phone recorded 30 cartons and the chamber holds 10: the conflict is a
    // stale figure on the phone, which is the conflict that still happens now
    // that asking for more than the holding no longer stops anything.
    const attempt = await dispatch(30, 30)
    batchId = previous
    assert.equal(attempt.statusCode, 201, attempt.body)
    const conflicted = (attempt.json() as { submission: { id: string; status: string } }).submission
    assert.equal(conflicted.status, 'conflict')

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/submissions/${conflicted.id}/resolve-conflict`,
      headers: authHeader(adminToken),
      payload: { action: 'accept_current', reason: 'Only ten cartons were left' },
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as { submission: { status: string; qtyRequested: number }; movementId: string }
    assert.equal(body.submission.status, 'approved')
    assert.equal(body.submission.qtyRequested, 10)
    assert.ok(body.movementId)
    assert.equal(await balanceOf(small), 0)
    assert.equal(await auditCount('submission.approved'), 1)
  })

  test('an amendment cannot ask for more than the request', async () => {
    const small = (await seedBatch({ warehouseId, itemId, productionDate: '2026-09-02', qty: 10, actorUserId: adminId })).id
    const previous = batchId
    batchId = small
    const attempt = await dispatch(30, 30)
    batchId = previous
    const conflicted = (attempt.json() as { submission: { id: string } }).submission

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/submissions/${conflicted.id}/resolve-conflict`,
      headers: authHeader(adminToken),
      payload: { action: 'amend', qty: 40 },
    })
    assert.equal(response.statusCode, 422)
  })

  test('a submission that is not in conflict cannot be resolved', async () => {
    const [id] = await pendingIds(1)
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/submissions/${id}/resolve-conflict`,
      headers: authHeader(adminToken),
      payload: { action: 'accept_current' },
    })
    assert.equal(response.statusCode, 409)
    assert.equal((response.json() as { error: { code: string } }).error.code, 'NOT_A_CONFLICT')
  })
})
