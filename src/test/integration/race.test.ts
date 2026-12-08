/**
 * The race tests (plan section 14.2: "race tests green").
 *
 * These are the reason the lock exists. Each test fires real concurrent HTTP
 * requests at the same batch, over separate pool connections, so the balance row
 * is genuinely contested: one transaction holds FOR UPDATE, the others wait, then
 * re-read the new number and either succeed or answer 409.
 *
 * What "green" means here:
 *   - exactly one winner when the stock only covers one request
 *   - the loser wrote nothing (no movement row, no negative balance)
 *   - the balance still equals the sum of the ledger afterwards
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
let itemId: string

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)
}

function outflow(batchId: string, qty: number, permitNo: string) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/movements/outflow',
    headers: authHeader(adminToken),
    payload: { batchId, qty, movementDate: today(), permitNo },
  })
}

async function balanceOf(batchId: string): Promise<number> {
  const rows = await appSql<{ qty: number }>(
    'SELECT qty_on_hand AS qty FROM batch_balances WHERE batch_id = $1',
    [batchId],
  )
  return rows[0]!.qty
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
  itemId = (await createItem({ code: 'RACE-01', categoryId: category.id, effectiveFrom: '2025-01-01' })).id
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

describe('two dispatches for the same last cartons', () => {
  test('exactly one wins and the other gets INSUFFICIENT_STOCK', async () => {
    const batch = await seedBatch({
      warehouseId,
      itemId,
      productionDate: daysAgo(10),
      qty: 10,
      actorUserId: adminId,
    })

    const [first, second] = await Promise.all([outflow(batch.id, 8, 'R-1'), outflow(batch.id, 8, 'R-2')])
    const statuses = [first.statusCode, second.statusCode].sort()

    assert.deepEqual(statuses, [201, 409])

    const loser = first.statusCode === 409 ? first : second
    const error = loser.json() as { error: { code: string; details: { available: number } } }
    assert.equal(error.error.code, 'INSUFFICIENT_STOCK')
    assert.equal(error.error.details.available, 2)

    assert.equal(await balanceOf(batch.id), 2)
    assert.equal((await integrity()).mismatchedBatches, 0)

    const outflows = await appSql<{ count: number }>(
      `SELECT count(*)::int AS count FROM movements WHERE batch_id = $1 AND type = 'outflow'`,
      [batch.id],
    )
    assert.equal(outflows[0]!.count, 1)
  })

  test('four requests for one carton each against three cartons: three win', async () => {
    const batch = await seedBatch({
      warehouseId,
      itemId,
      productionDate: daysAgo(10),
      qty: 3,
      actorUserId: adminId,
    })

    const responses = await Promise.all([
      outflow(batch.id, 1, 'S-1'),
      outflow(batch.id, 1, 'S-2'),
      outflow(batch.id, 1, 'S-3'),
      outflow(batch.id, 1, 'S-4'),
    ])

    const created = responses.filter((response) => response.statusCode === 201).length
    const conflicts = responses.filter((response) => response.statusCode === 409).length

    assert.equal(created, 3)
    assert.equal(conflicts, 1)
    assert.equal(await balanceOf(batch.id), 0)
    assert.equal((await integrity()).mismatchedBatches, 0)
  })

  test('five concurrent inflows do not lose a write', async () => {
    const batch = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(10), actorUserId: adminId })

    const responses = await Promise.all(
      [1, 2, 3, 4, 5].map((qty) =>
        app.inject({
          method: 'POST',
          url: '/api/v1/movements/inflow',
          headers: authHeader(adminToken),
          payload: { batchId: batch.id, qty, movementDate: today() },
        }),
      ),
    )

    assert.deepEqual(
      responses.map((response) => response.statusCode),
      [201, 201, 201, 201, 201],
    )
    assert.equal(await balanceOf(batch.id), 15)
    assert.equal((await integrity()).mismatchedBatches, 0)
  })

  test('two requests with the same permit number: one movement, one 409', async () => {
    const batch = await seedBatch({
      warehouseId,
      itemId,
      productionDate: daysAgo(10),
      qty: 10,
      actorUserId: adminId,
    })

    const [first, second] = await Promise.all([outflow(batch.id, 1, 'DUP-1'), outflow(batch.id, 1, 'DUP-1')])
    const statuses = [first.statusCode, second.statusCode].sort()

    assert.deepEqual(statuses, [201, 409])
    const loser = first.statusCode === 409 ? first : second
    assert.equal((loser.json() as { error: { code: string } }).error.code, 'PERMIT_DUPLICATE')

    const permits = await appSql<{ count: number }>(
      'SELECT count(*)::int AS count FROM permits WHERE permit_no = $1',
      ['DUP-1'],
    )
    assert.equal(permits[0]!.count, 1)
    assert.equal(await balanceOf(batch.id), 9)
  })
})
