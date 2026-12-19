/**
 * A storekeeper works only in the chambers assigned to them, and a storekeeper
 * with none works nowhere: the empty assignment is a real answer, not "all".
 * Admin and viewer are not narrowed, and the tests check both sides.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { closeTestPools, ensureSchema, ownerPool, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'
import { assertChamberAllowed } from '../../lib/scope.js'
import type { AuthContext } from '../../types/fastify.js'

let app: FastifyInstance
let adminToken: string
let emptyToken: string
let oneToken: string
let chamberOne: string
let chamberTwo: string
let itemId: string

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)
}

async function makeBatch(warehouseId: string, qty: number, productionDate: string): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/batches',
    headers: authHeader(adminToken),
    payload: { warehouseId, itemId, productionDate, openingQty: qty },
  })
  assert.equal(response.statusCode, 201, response.body)
  return (response.json() as { id: string }).id
}

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})

beforeEach(async () => {
  await resetDatabase()
  await createUser({ username: 'admin1', role: 'admin' })
  adminToken = (await loginAs(app, 'admin1')).accessToken

  chamberOne = (await createWarehouse({ code: 'CH01', nameAr: 'عنبر 1' })).id
  chamberTwo = (await createWarehouse({ code: 'CH02', nameAr: 'عنبر 2' })).id
  const category = await createCategory()
  itemId = (await createItem({ code: 'BEEF-01', categoryId: category.id, months: 12, effectiveFrom: '2025-01-01' })).id

  await createUser({ username: 'keeper0', role: 'storekeeper' })
  await createUser({ username: 'keeper1', role: 'storekeeper', warehouseIds: [chamberOne] })
  emptyToken = (await loginAs(app, 'keeper0')).accessToken
  oneToken = (await loginAs(app, 'keeper1')).accessToken

  await makeBatch(chamberOne, 10, daysAgo(30))
  await makeBatch(chamberTwo, 20, daysAgo(40))
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

async function get(path: string, token: string) {
  return app.inject({ method: 'GET', url: `/api/v1${path}`, headers: authHeader(token) })
}

describe('storekeeper chamber scope', () => {
  test('an admin still sees both chambers', async () => {
    const batches = (await get('/batches', adminToken)).json() as { data: Array<{ warehouseId: string }> }
    assert.equal(batches.data.length, 2)
  })

  test('a storekeeper with no chambers sees nothing', async () => {
    const batches = (await get('/batches', emptyToken)).json() as { data: unknown[] }
    assert.deepEqual(batches.data, [], 'zero chambers must mean zero rows, not every row')

    const stock = (await get('/inventory/stock', emptyToken)).json() as { data: unknown[] }
    assert.deepEqual(stock.data, [])

    const expiry = (await get('/inventory/expiry', emptyToken)).json() as { data: unknown[] }
    assert.deepEqual(expiry.data, [])

    const movements = (await get('/movements', emptyToken)).json() as { data: unknown[] }
    assert.deepEqual(movements.data, [])
  })

  test('a storekeeper sees only their own chamber', async () => {
    const batches = (await get('/batches', oneToken)).json() as { data: Array<{ warehouseId: string }> }
    assert.equal(batches.data.length, 1)
    assert.equal(batches.data[0]!.warehouseId, chamberOne)

    const movements = (await get('/movements', oneToken)).json() as { data: unknown[] }
    assert.equal(movements.data.length, 1, 'only the movement of their own chamber')

    const otherMovements = (await get(`/movements?warehouseId=${chamberTwo}`, oneToken)).json() as { data: unknown[] }
    assert.deepEqual(otherMovements.data, [])

    const other = (await get(`/batches?warehouseId=${chamberTwo}`, oneToken)).json() as { data: unknown[] }
    assert.deepEqual(other.data, [], 'asking for another chamber by id must not open it')
  })

  test('the reports count only their chambers', async () => {
    const today = new Date().toISOString().slice(0, 10)

    const emptyStock = (await get(`/reports/stock?asOf=${today}`, emptyToken)).json() as { data: unknown[] }
    assert.deepEqual(emptyStock.data, [])

    const emptyKpis = (await get(`/dashboards/kpis?from=${daysAgo(30)}&to=${today}`, emptyToken)).json() as {
      turnover: number | null
      dispatchPerDay: number
    }
    // No chambers, no stock to divide by: the turnover has nothing to report.
    assert.equal(emptyKpis.turnover, null)
    assert.equal(emptyKpis.dispatchPerDay, 0)

    const mine = (await get(`/reports/stock?asOf=${today}`, oneToken)).json() as { data: Array<{ warehouseId: string }> }
    assert.ok(mine.data.length > 0)
    assert.deepEqual([...new Set(mine.data.map((row) => row.warehouseId))], [chamberOne])

    const myKpis = (await get(`/dashboards/kpis?from=${daysAgo(30)}&to=${today}`, oneToken)).json() as {
      turnover: number | null
    }
    assert.notEqual(myKpis.turnover, null, 'their own stock is counted')
  })

  test('a storekeeper sees only the permits that touch their chambers, plus their own drafts', async () => {
    const otherBatch = await makeBatch(chamberTwo, 5, daysAgo(15))
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/permits',
      headers: authHeader(adminToken),
      payload: { permitNo: '3001', permitDate: '2026-12-01', direction: 'outflow', receiverName: 'مستلم' },
    })
    assert.equal(created.statusCode, 201, created.body)
    const permitId = (created.json() as { permit: { id: string } }).permit.id
    const line = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/lines`,
      headers: authHeader(adminToken),
      payload: { batchId: otherBatch, qty: 1, lineDate: '2026-12-01', direction: 'outflow' },
    })
    assert.ok([200, 201].includes(line.statusCode), line.body)

    const seen = (await get('/permits', oneToken)).json() as { data: Array<{ permitNo: string }> }
    assert.deepEqual(seen.data.map((row) => row.permitNo), [], 'a permit whose only line is in another chamber is not theirs')

    const mine = await app.inject({
      method: 'POST',
      url: '/api/v1/permits',
      headers: authHeader(oneToken),
      payload: { permitNo: '4001', permitDate: '2026-12-02', direction: 'outflow' },
    })
    assert.equal(mine.statusCode, 201, mine.body)
    const after = (await get('/permits', oneToken)).json() as { data: Array<{ permitNo: string }> }
    assert.deepEqual(after.data.map((row) => row.permitNo), ['4001'])

    // The admin is not narrowed: he sees every permit there is, including the
    // ones a manual movement issued (every movement carries a permit now).
    const total = (await ownerPool.query(`SELECT count(*)::int AS n FROM permits`)).rows
    const adminSees = (await get('/permits', adminToken)).json() as { data: Array<{ permitNo: string }> }
    assert.equal(adminSees.data.length, Number((total as Array<{ n: number }>)[0]!.n), 'the admin is not narrowed')
  })

  test('a uuid from another chamber answers 404, not the record', async () => {
    // The lists are already narrowed. A bookmarked or guessed id must not walk
    // past them: every by-id read is guarded, and the answer is the same 404 an
    // unknown id gets so it does not even confirm the record exists.
    const batches = (await get('/batches', adminToken)).json() as { data: Array<{ id: string; warehouseId: string }> }
    const mine = batches.data.find((row) => row.warehouseId === chamberOne)!
    const theirs = batches.data.find((row) => row.warehouseId === chamberTwo)!

    assert.equal((await get(`/batches/${mine.id}`, oneToken)).statusCode, 200)
    assert.equal((await get(`/batches/${theirs.id}`, oneToken)).statusCode, 404)
    assert.equal((await get(`/batches/${theirs.id}/movements`, oneToken)).statusCode, 404)
    assert.equal((await get(`/batches/${theirs.id}`, emptyToken)).statusCode, 404)
    assert.equal((await get(`/batches/${theirs.id}`, adminToken)).statusCode, 200, 'the admin is not narrowed')

    const movements = (await get('/movements', adminToken)).json() as { data: Array<{ id: string; warehouseId: string }> }
    const myMovement = movements.data.find((row) => row.warehouseId === chamberOne)!
    const otherMovement = movements.data.find((row) => row.warehouseId === chamberTwo)!
    assert.equal((await get(`/movements/${myMovement.id}`, oneToken)).statusCode, 200)
    assert.equal((await get(`/movements/${otherMovement.id}`, oneToken)).statusCode, 404)
    assert.equal(
      (await get(`/documents/dispatch-note.pdf?movementId=${otherMovement.id}`, oneToken)).statusCode,
      404,
      'the printed note follows the movement',
    )
  })

  test('a permit opens by id only when it touches a chamber of theirs, or is their own draft', async () => {
    const otherBatch = await makeBatch(chamberTwo, 7, daysAgo(12))
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/permits',
      headers: authHeader(adminToken),
      payload: { permitNo: '5001', permitDate: '2026-12-03', direction: 'outflow' },
    })
    assert.equal(created.statusCode, 201, created.body)
    const permitId = (created.json() as { permit: { id: string } }).permit.id

    // No lines yet: the admin's own draft, and the storekeeper has no claim on it.
    assert.equal((await get(`/permits/${permitId}`, oneToken)).statusCode, 404)

    const line = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/lines`,
      headers: authHeader(adminToken),
      payload: { batchId: otherBatch, qty: 1, lineDate: '2026-12-03', direction: 'outflow' },
    })
    assert.ok([200, 201].includes(line.statusCode), line.body)
    assert.equal((await get(`/permits/${permitId}`, oneToken)).statusCode, 404, 'the line sits in another chamber')

    const own = await app.inject({
      method: 'POST',
      url: '/api/v1/permits',
      headers: authHeader(oneToken),
      payload: { permitNo: '5002', permitDate: '2026-12-04', direction: 'outflow' },
    })
    assert.equal(own.statusCode, 201, own.body)
    const ownId = (own.json() as { permit: { id: string } }).permit.id
    assert.equal((await get(`/permits/${ownId}`, oneToken)).statusCode, 200, 'his own draft is his to open')
    assert.equal((await get(`/permits/${permitId}`, adminToken)).statusCode, 200)
  })

  test('the count list and a count by id follow the chambers too', async () => {
    for (const warehouseId of [chamberOne, chamberTwo]) {
      const opened = await app.inject({
        method: 'POST',
        url: '/api/v1/counts',
        headers: authHeader(adminToken),
        payload: { warehouseId },
      })
      assert.equal(opened.statusCode, 201, opened.body)
    }
    const all = (await get('/counts', adminToken)).json() as { data: Array<{ id: string; warehouseId: string }> }
    assert.equal(all.data.length, 2)
    const mine = all.data.find((row) => row.warehouseId === chamberOne)!
    const theirs = all.data.find((row) => row.warehouseId === chamberTwo)!

    const scoped = (await get('/counts', oneToken)).json() as { data: Array<{ warehouseId: string }> }
    assert.deepEqual(scoped.data.map((row) => row.warehouseId), [chamberOne])
    const none = (await get('/counts', emptyToken)).json() as { data: unknown[]; page: { total: number } }
    assert.deepEqual(none.data, [], 'zero chambers must mean zero counts')
    assert.equal(none.page.total, 0)
    assert.equal((await get(`/counts/${mine.id}`, oneToken)).statusCode, 200)
    assert.equal((await get(`/counts/${theirs.id}`, oneToken)).statusCode, 404)
  })

  test('a storekeeper receives goods in his own chamber and nowhere else', async () => {
    // Receiving is his job, so the capability allows it; the chamber rule is
    // what confines it, and it is the layer that says no to another chamber.
    const mine = await app.inject({
      method: 'POST',
      url: '/api/v1/batches',
      headers: authHeader(oneToken),
      payload: { warehouseId: chamberOne, itemId, productionDate: daysAgo(10), openingQty: 5 },
    })
    assert.equal(mine.statusCode, 201, mine.body)
    assert.equal((mine.json() as { warehouseId: string }).warehouseId, chamberOne)

    const theirs = await app.inject({
      method: 'POST',
      url: '/api/v1/batches',
      headers: authHeader(oneToken),
      payload: { warehouseId: chamberTwo, itemId, productionDate: daysAgo(11), openingQty: 5 },
    })
    assert.equal(theirs.statusCode, 403)
    assert.equal((theirs.json() as { error: { code: string } }).error.code, 'WAREHOUSE_NOT_ASSIGNED')

    // Nothing was written for the refused chamber: it still holds only the
    // batch it started with, while his own chamber gained one.
    const all = (await get('/batches', adminToken)).json() as { data: Array<{ warehouseId: string }> }
    assert.equal(all.data.filter((row) => row.warehouseId === chamberTwo).length, 1)
    assert.equal(all.data.filter((row) => row.warehouseId === chamberOne).length, 2)

    const keeper = { userId: 'x', role: 'storekeeper', warehouseIds: [chamberOne] } as unknown as AuthContext
    assert.throws(
      () => assertChamberAllowed(keeper, chamberTwo),
      (failure: unknown) => (failure as { code: string }).code === 'WAREHOUSE_NOT_ASSIGNED',
    )
    assert.doesNotThrow(() => assertChamberAllowed(keeper, chamberOne))
  })
})

describe('a storekeeper range of days', () => {
  test('lists only the days his own chambers moved', async () => {
    // The other chamber moved three days ago; his own chambers moved today only.
    const theirs = await makeBatch(chamberTwo, 20, daysAgo(60))
    const out = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/outflow',
      headers: authHeader(adminToken),
      payload: { batchId: theirs, qty: 5, movementDate: daysAgo(3), permitNo: '6001' },
    })
    assert.equal(out.statusCode, 201, out.body)

    const range = `/reports/dispatch-daily?from=${daysAgo(5)}&to=${daysAgo(1)}`
    const admin = await get(range, adminToken)
    assert.equal(admin.statusCode, 200, admin.body)
    const adminDays = (admin.json() as { days: Array<{ date: string }> }).days.map((day) => day.date)
    assert.deepEqual(adminDays, [daysAgo(3)], 'the admin sees the day the other chamber moved')

    const keeper = await get(range, oneToken)
    assert.equal(keeper.statusCode, 200, keeper.body)
    assert.deepEqual(
      (keeper.json() as { days: Array<{ date: string }> }).days.map((day) => day.date),
      [],
      'his sheet is not filled with blank days from chambers that are not his',
    )
  })
})
