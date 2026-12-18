/**
 * The opening count: the one route that creates stock from a paper sheet.
 *
 * Three things were wrong with it, and all three are the kind that look fine in
 * a demo:
 *
 *   - it carried `count.post`, which the matrix gives a storekeeper, and it
 *     checked no chamber at all, so a keeper could open stock in any chamber in
 *     the warehouse;
 *   - it added an inflow to a batch that already had movements, so a second
 *     posting on the same item and production date silently added cartons on top
 *     of a batch the ledger already knew about;
 *   - it took the count date straight through as the movement date, so a count
 *     could be dated in the future or before the system's earliest movement.
 *
 * It is the admin's now, in the same way the rest of the import flow is: the
 * screen that posts it is the manual movements screen, which is `movement.create`,
 * admin-only. A chamber that has a movement on the batch is refused before
 * anything is written, and the date goes through the same check every other
 * movement date does.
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
let chamberId: string
let itemId: string

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

function daysAhead(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)
}

function opening(body: Record<string, unknown>) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/opening-inventory',
    headers: authHeader(adminToken),
    payload: { warehouseId: chamberId, countedBy: 'لجنة الجرد', ...body },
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

  chamberId = (await createWarehouse({ code: 'CH01', nameAr: 'عنبر 1' })).id
  const category = await createCategory()
  itemId = (await createItem({ code: 'BEEF-01', categoryId: category.id, months: 12, effectiveFrom: '2025-01-01' })).id

  // The keeper is assigned the chamber on purpose: the refusal below has to be
  // about the capability, not about which chamber he happens to hold.
  await createUser({ username: 'keeper1', role: 'storekeeper', warehouseIds: [chamberId] })
  keeperToken = (await loginAs(app, 'keeper1')).accessToken
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

describe('who may post an opening count', () => {
  test('a storekeeper cannot, not even in his own chamber', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/opening-inventory',
      headers: authHeader(keeperToken),
      payload: {
        warehouseId: chamberId,
        countDate: today(),
        countedBy: 'كeeper',
        lines: [{ itemId, productionDate: '2026-01-01', countedCartons: 5 }],
      },
    })
    assert.equal(response.statusCode, 403, response.body)
    assert.equal((response.json() as { error: { code: string } }).error.code, 'FORBIDDEN')

    const rows = await appSql<{ count: string }>('SELECT count(*)::text AS count FROM opening_counts')
    assert.equal(rows[0]!.count, '0', 'nothing was written')
  })

  test('the admin posts it, and the stock lands with a balance row', async () => {
    const response = await opening({
      countDate: today(),
      lines: [{ itemId, productionDate: '2026-01-01', countedCartons: 7 }],
    })
    assert.equal(response.statusCode, 201, response.body)

    const balances = await appSql<{ qty: string }>(
      `SELECT bb.qty_on_hand::text AS qty FROM batch_balances bb
         JOIN batches b ON b.id = bb.batch_id
        WHERE b.warehouse_id = $1`,
      [chamberId],
    )
    assert.deepEqual(balances.map((row) => Number(row.qty)), [7])
  })
})

describe('a batch the ledger already knows', () => {
  test('is refused, and the ledger keeps the one movement it had', async () => {
    // A batch with an inflow on it: the ordinary way stock arrives.
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/batches',
      headers: authHeader(adminToken),
      payload: { warehouseId: chamberId, itemId, productionDate: '2026-01-01', openingQty: 10 },
    })
    assert.equal(created.statusCode, 201, created.body)

    const response = await opening({
      countDate: today(),
      lines: [{ itemId, productionDate: '2026-01-01', countedCartons: 4 }],
    })
    assert.equal(response.statusCode, 409, response.body)
    assert.equal(
      (response.json() as { error: { code: string } }).error.code,
      'OPENING_BATCH_HAS_MOVEMENTS',
    )

    const movements = await appSql<{ qty: string }>(
      `SELECT m.qty::text AS qty FROM movements m JOIN batches b ON b.id = m.batch_id WHERE b.warehouse_id = $1`,
      [chamberId],
    )
    assert.equal(movements.length, 1, 'the refused count added no movement')
    assert.equal(Number(movements[0]!.qty), 10)
  })

  test('a zero-carton line on a fresh batch still gets a balance row', async () => {
    const response = await opening({
      countDate: today(),
      lines: [{ itemId, productionDate: '2026-02-01', countedCartons: 0 }],
    })
    assert.equal(response.statusCode, 201, response.body)

    const balances = await appSql<{ qty: string }>(
      `SELECT bb.qty_on_hand::text AS qty FROM batch_balances bb
         JOIN batches b ON b.id = bb.batch_id
        WHERE b.warehouse_id = $1`,
      [chamberId],
    )
    assert.equal(balances.length, 1, 'a batch with no movement still has a balance')
    assert.equal(Number(balances[0]!.qty), 0)
  })
})

describe('the date the stock is dated', () => {
  test('a count dated in the future is refused', async () => {
    const response = await opening({
      countDate: daysAhead(3),
      lines: [{ itemId, productionDate: '2026-01-01', countedCartons: 2 }],
    })
    assert.equal(response.statusCode, 422, response.body)
    assert.match(response.body, /future/i)
  })

  test('a count dated before the system can hold is refused', async () => {
    const response = await opening({
      countDate: '1999-06-01',
      lines: [{ itemId, productionDate: '1999-01-01', countedCartons: 2 }],
    })
    assert.equal(response.statusCode, 422, response.body)
    assert.match(response.body, /2000-01-01/)
  })

  test('a count dated before the batch was produced is refused', async () => {
    const response = await opening({
      countDate: '2026-01-01',
      lines: [{ itemId, productionDate: '2026-05-01', countedCartons: 2 }],
    })
    assert.equal(response.statusCode, 422, response.body)
  })
})
