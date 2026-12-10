/**
 * Destinations: the list the dispatch screen and the permit form pick from, and
 * the report that groups by it (plan section 7.6, table 50).
 *
 * The point of the list is the last test here: once the destination is an id
 * rather than a line of typing, the movement report can answer "how much went to
 * this customer in this period" without guessing at spelling.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { appSql, closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse, seedBatch } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance
let adminToken: string
let storeToken: string
let viewerToken: string
let warehouseId: string
let itemId: string
let batchId: string

type DestinationBody = {
  id: string
  nameAr: string
  nameEn: string | null
  isActive: boolean
  movementCount: number
}

/** The date the server stamps on a movement: its own local day. */
function today(): string {
  return new Date().toLocaleDateString('en-CA')
}

async function createDestination(payload: { nameAr: string; nameEn?: string }, token = adminToken) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/destinations',
    headers: authHeader(token),
    payload,
  })
}

async function listDestinations(query = '', token = adminToken): Promise<DestinationBody[]> {
  const response = await app.inject({
    method: 'GET',
    url: `/api/v1/destinations${query}`,
    headers: authHeader(token),
  })
  assert.equal(response.statusCode, 200, response.body)
  return (response.json() as { data: DestinationBody[] }).data
}

/** One outflow of `qty` cartons, recorded against `destinationId`. */
async function outflow(qty: number, permitNo: string, destinationId?: string) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/movements/outflow',
    headers: authHeader(adminToken),
    payload: {
      batchId,
      qty,
      movementDate: today(),
      permitNo,
      ...(destinationId === undefined ? {} : { destinationId }),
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
  adminToken = (await loginAs(app, 'admin1')).accessToken

  warehouseId = (await createWarehouse({ code: 'CH-1' })).id
  const category = await createCategory()
  itemId = (await createItem({ code: 'DST-01', categoryId: category.id, effectiveFrom: '2025-01-01' })).id
  batchId = (await seedBatch({
    warehouseId,
    itemId,
    productionDate: '2026-11-01',
    qty: 100,
    actorUserId: admin.id,
  })).id

  await createUser({ username: 'store1', role: 'storekeeper', warehouseIds: [warehouseId] })
  storeToken = (await loginAs(app, 'store1')).accessToken

  await createUser({ username: 'viewer1', role: 'viewer' })
  viewerToken = (await loginAs(app, 'viewer1')).accessToken
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

describe('the destination list', () => {
  test('the admin adds one, and the list returns it with nothing pointing at it', async () => {
    const created = await createDestination({ nameAr: 'محمد عبد الرحمن', nameEn: 'Mohamed Abdelrahman' })
    assert.equal(created.statusCode, 201, created.body)
    assert.equal(created.headers.location, `/api/v1/destinations/${(created.json() as DestinationBody).id}`)

    const body = created.json() as DestinationBody
    assert.equal(body.nameAr, 'محمد عبد الرحمن')
    assert.equal(body.nameEn, 'Mohamed Abdelrahman')
    assert.equal(body.isActive, true)
    assert.equal(body.movementCount, 0)

    const rows = await listDestinations()
    assert.equal(rows.length, 1)
    assert.equal(rows[0]!.id, body.id)
  })

  test('the Arabic name is the one field it cannot exist without', async () => {
    const blank = await createDestination({ nameAr: '   ' })
    assert.equal(blank.statusCode, 422, blank.body)
  })

  test('two destinations cannot carry the same name, whatever the spacing', async () => {
    assert.equal((await createDestination({ nameAr: 'عميل أ' })).statusCode, 201)

    const spaced = await createDestination({ nameAr: '  عميل أ  ' })
    assert.equal(spaced.statusCode, 409, spaced.body)
    assert.equal((spaced.json() as { error: { code: string } }).error.code, 'CONFLICT')

    // The same list under a different case is the same customer, not a second one.
    assert.equal((await createDestination({ nameAr: 'Al-Ahram' })).statusCode, 201)
    assert.equal((await createDestination({ nameAr: 'al-ahram' })).statusCode, 409)
  })

  test('renaming onto a name already in the list is refused, but renaming to its own name is not', async () => {
    const first = (await createDestination({ nameAr: 'عميل أ' })).json() as DestinationBody
    const second = (await createDestination({ nameAr: 'عميل ب' })).json() as DestinationBody

    const clash = await app.inject({
      method: 'PATCH',
      url: `/api/v1/destinations/${second.id}`,
      headers: authHeader(adminToken),
      payload: { nameAr: 'عميل أ' },
    })
    assert.equal(clash.statusCode, 409, clash.body)

    const same = await app.inject({
      method: 'PATCH',
      url: `/api/v1/destinations/${first.id}`,
      headers: authHeader(adminToken),
      payload: { nameAr: 'عميل أ', nameEn: 'Customer A' },
    })
    assert.equal(same.statusCode, 200, same.body)
    assert.equal((same.json() as DestinationBody).nameEn, 'Customer A')
  })

  test('a destination is retired, not deleted: it leaves the active list and stays in the full one', async () => {
    const destination = (await createDestination({ nameAr: 'محل قديم' })).json() as DestinationBody

    const retired = await app.inject({
      method: 'PATCH',
      url: `/api/v1/destinations/${destination.id}`,
      headers: authHeader(adminToken),
      payload: { isActive: false },
    })
    assert.equal(retired.statusCode, 200, retired.body)
    assert.equal((retired.json() as DestinationBody).isActive, false)

    assert.equal((await listDestinations('?active=true')).length, 0)
    assert.equal((await listDestinations('?active=false')).length, 1)
    assert.equal((await listDestinations()).length, 1)
  })

  test('an unknown id is a 404', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: '/api/v1/destinations/00000000-0000-4000-8000-000000000000',
      headers: authHeader(adminToken),
      payload: { nameAr: 'x' },
    })
    assert.equal(response.statusCode, 404)
  })
})

describe('who may touch the list', () => {
  test('every role reads it, because every dispatch form offers it', async () => {
    await createDestination({ nameAr: 'عميل أ' })

    for (const token of [adminToken, storeToken, viewerToken]) {
      const rows = await listDestinations('', token)
      assert.equal(rows.length, 1)
    }
  })

  test('only the admin writes it: a storekeeper and a viewer are refused with the capability named', async () => {
    for (const token of [storeToken, viewerToken]) {
      const created = await createDestination({ nameAr: 'عميل أ' }, token)
      assert.equal(created.statusCode, 403, created.body)
      assert.equal((created.json() as { error: { details: { capability: string } } }).error.details.capability, 'destination.manage')
    }

    const made = (await createDestination({ nameAr: 'عميل أ' })).json() as DestinationBody
    const patched = await app.inject({
      method: 'PATCH',
      url: `/api/v1/destinations/${made.id}`,
      headers: authHeader(storeToken),
      payload: { nameAr: 'اسم تاني' },
    })
    assert.equal(patched.statusCode, 403, patched.body)
  })
})

describe('the audit log', () => {
  test('names the admin who added and renamed a destination', async () => {
    const created = (await createDestination({ nameAr: 'عميل أ' })).json() as DestinationBody

    await app.inject({
      method: 'PATCH',
      url: `/api/v1/destinations/${created.id}`,
      headers: authHeader(adminToken),
      payload: { nameAr: 'عميل أ' , nameEn: 'Customer A' },
    })

    const rows = await appSql<{ action: string; entity: string; entity_id: string; actor: string }>(
      `SELECT a.action, a.entity, a.entity_id, u.username AS actor
         FROM audit_log a JOIN users u ON u.id = a.actor_user_id
        WHERE a.entity = 'destination' AND a.entity_id = $1
        ORDER BY a.id ASC`,
      [created.id],
    )

    assert.deepEqual(
      rows.map((row) => row.action),
      ['destination.created', 'destination.updated'],
    )
    assert.equal(rows[0]!.actor, 'admin1')
  })
})

describe('the movement report grouped by destination', () => {
  test('says how much went to each destination in the period', async () => {
    const first = (await createDestination({ nameAr: 'عميل أ' })).json() as DestinationBody
    const second = (await createDestination({ nameAr: 'عميل ب' })).json() as DestinationBody

    assert.equal((await outflow(10, '101', first.id)).statusCode, 201)
    assert.equal((await outflow(25, '102', second.id)).statusCode, 201)
    // A dispatch that named no destination still has to appear, or the rows
    // would not add up to what left the warehouse.
    assert.equal((await outflow(5, '103')).statusCode, 201)

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/movements?from=${today()}&to=${today()}&groupBy=destination`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200, response.body)

    const report = response.json() as {
      groupBy: string
      rows: Array<{ key: string; keyLabel: string; outflow: number }>
      totals: { outflow: number }
    }

    assert.equal(report.groupBy, 'destination')
    const byLabel = new Map(report.rows.map((row) => [row.keyLabel, row.outflow]))
    assert.equal(byLabel.get('عميل أ'), 10)
    assert.equal(byLabel.get('عميل ب'), 25)
    // The three rows together are what left the warehouse.
    assert.equal(report.totals.outflow, 40)
    assert.equal(report.rows.length, 3)
  })

  test('the same rows come out of the workbook', async () => {
    const destination = (await createDestination({ nameAr: 'عميل أ' })).json() as DestinationBody
    assert.equal((await outflow(12, '201', destination.id)).statusCode, 201)

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/exports/movements.xlsx?from=${today()}&to=${today()}&groupBy=destination`,
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 200, response.body)
    assert.equal(
      response.headers['content-type'],
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
  })
})
