/**
 * A permit is a storekeeper's own paper, and it lives in a chamber.
 *
 * The reads were narrowed first (getForActor): a keeper may open a permit that
 * touches one of his chambers, or one of his own drafts. The writes were not.
 * By id alone a storekeeper could add a line to another chamber's permit, submit
 * somebody else's draft, or dispatch stock out of a chamber he is not assigned
 * to, because the only chamber rule in the module sat on the read path.
 *
 * These tests are the write path: each of the five routes that build or decide a
 * permit answers the chamber rule, and a draft belongs to the keeper who opened
 * it. The admin is never narrowed, and both sides are checked.
 *
 * The last describe is the other half of the same work: the permit row is now
 * locked inside the transaction, before its status is read, so a line added
 * while the permit is being submitted cannot land on a permit that has already
 * posted its movements.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance
let adminToken: string
let keeperOneToken: string
let keeperTwoToken: string
let chamberOne: string
let chamberTwo: string
let itemId: string
let batchOne: string
let batchTwo: string

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)
}

async function makeBatch(warehouseId: string, qty: number): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/batches',
    headers: authHeader(adminToken),
    payload: { warehouseId, itemId, productionDate: daysAgo(30), openingQty: qty },
  })
  assert.equal(response.statusCode, 201, response.body)
  return (response.json() as { id: string }).id
}

async function createPermit(
  token: string,
  permitNo: string,
  extra: Record<string, unknown> = {},
): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/permits',
    headers: authHeader(token),
    payload: { permitNo, permitDate: '2026-12-10', direction: 'outflow', ...extra },
  })
  assert.equal(response.statusCode, 201, response.body)
  return (response.json() as { permit: { id: string } }).permit.id
}

function addLine(token: string, permitId: string, batchId: string, qty = 1) {
  return app.inject({
    method: 'POST',
    url: `/api/v1/permits/${permitId}/lines`,
    headers: authHeader(token),
    payload: { batchId, qty, lineDate: '2026-12-10', direction: 'outflow' },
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

  chamberOne = (await createWarehouse({ code: 'CH01', nameAr: 'عنبر 1' })).id
  chamberTwo = (await createWarehouse({ code: 'CH02', nameAr: 'عنبر 2' })).id
  const category = await createCategory()
  itemId = (await createItem({ code: 'BEEF-01', categoryId: category.id, months: 12, effectiveFrom: '2025-01-01' })).id

  await createUser({ username: 'keeper1', role: 'storekeeper', warehouseIds: [chamberOne] })
  await createUser({ username: 'keeper2', role: 'storekeeper', warehouseIds: [chamberTwo] })
  keeperOneToken = (await loginAs(app, 'keeper1')).accessToken
  keeperTwoToken = (await loginAs(app, 'keeper2')).accessToken

  batchOne = await makeBatch(chamberOne, 50)
  batchTwo = await makeBatch(chamberTwo, 50)
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

describe('opening a permit in a chamber', () => {
  test('a draft may name a chamber he does not work in, but no line may come from it', async () => {
    // The header names the chamber the paper is about, and it exists before any
    // line does, so naming it is not the act that moves stock. The line is.
    const permitId = await createPermit(keeperOneToken, '6001', { warehouseId: chamberTwo })

    const line = await addLine(keeperOneToken, permitId, batchTwo)
    assert.equal(line.statusCode, 403, line.body)
    assert.equal((line.json() as { error: { code: string } }).error.code, 'WAREHOUSE_NOT_ASSIGNED')
  })

  test('his own chamber is fine, and the admin is not narrowed', async () => {
    await createPermit(keeperOneToken, '6002', { warehouseId: chamberOne })
    await createPermit(adminToken, '6003', { warehouseId: chamberTwo })
  })
})

describe('adding a line to a permit', () => {
  test('a line from another chamber is refused, even on his own draft', async () => {
    const permitId = await createPermit(keeperOneToken, '6101')
    const response = await addLine(keeperOneToken, permitId, batchTwo)
    assert.equal(response.statusCode, 403, response.body)
    assert.equal((response.json() as { error: { code: string } }).error.code, 'WAREHOUSE_NOT_ASSIGNED')

    const lines = await app.inject({
      method: 'GET',
      url: `/api/v1/permits/${permitId}`,
      headers: authHeader(keeperOneToken),
    })
    assert.equal((lines.json() as { lines: unknown[] }).lines.length, 0, 'nothing was written')
  })

  test('his own chamber goes on the line', async () => {
    const permitId = await createPermit(keeperOneToken, '6102')
    const response = await addLine(keeperOneToken, permitId, batchOne)
    assert.equal(response.statusCode, 201, response.body)
  })

  test("another keeper's draft is not his to write on, even in his own chamber", async () => {
    // keeper2 opened it; the batch he wants to add is in keeper1's chamber, which
    // is exactly the case the read rule would let keeper1 see.
    const permitId = await createPermit(keeperTwoToken, '6103')
    const response = await addLine(keeperOneToken, permitId, batchOne)
    assert.equal(response.statusCode, 404, response.body)

    const adminLine = await addLine(adminToken, permitId, batchOne)
    assert.equal(adminLine.statusCode, 201, 'the admin writes on any draft')
  })
})

describe('taking a line off a permit', () => {
  test("another keeper's draft is not his to change", async () => {
    const permitId = await createPermit(keeperTwoToken, '6201')
    const added = await addLine(keeperTwoToken, permitId, batchTwo)
    assert.equal(added.statusCode, 201, added.body)
    const lineId = (added.json() as { lines: Array<{ id: string }> }).lines[0]!.id

    const response = await app.inject({
      method: 'DELETE',
      url: `/api/v1/permits/${permitId}/lines/${lineId}`,
      headers: authHeader(keeperOneToken),
    })
    assert.equal(response.statusCode, 404, response.body)

    const still = await app.inject({
      method: 'GET',
      url: `/api/v1/permits/${permitId}`,
      headers: authHeader(adminToken),
    })
    assert.equal((still.json() as { lines: unknown[] }).lines.length, 1, 'the line is still there')

    const own = await app.inject({
      method: 'DELETE',
      url: `/api/v1/permits/${permitId}/lines/${lineId}`,
      headers: authHeader(adminToken),
    })
    assert.equal(own.statusCode, 200, own.body)
  })
})

describe('submitting a permit', () => {
  test("another keeper's draft cannot be submitted by him", async () => {
    const permitId = await createPermit(keeperTwoToken, '6301')
    await addLine(keeperTwoToken, permitId, batchTwo)

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/submit`,
      headers: authHeader(keeperOneToken),
    })
    assert.equal(response.statusCode, 404, response.body)
  })

  test('his own draft is refused while it holds a line from another chamber', async () => {
    // The admin put the line there; keeper1 may see it, but it is not his chamber
    // to post stock out of.
    const permitId = await createPermit(adminToken, '6302')
    await addLine(adminToken, permitId, batchTwo)

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/submit`,
      headers: authHeader(keeperOneToken),
    })
    assert.equal(response.statusCode, 404, 'the draft is not his either')
  })

  test('his own draft, in his own chamber, still submits', async () => {
    const permitId = await createPermit(keeperOneToken, '6303')
    await addLine(keeperOneToken, permitId, batchOne)

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/submit`,
      headers: authHeader(keeperOneToken),
    })
    assert.equal(response.statusCode, 200, response.body)
    assert.equal((response.json() as { status: string }).status, 'approved')
  })
})

describe('dispatching from the floor', () => {
  test('a dispatch out of another chamber is refused, line by line', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/dispatch',
      headers: authHeader(keeperOneToken),
      payload: {
        clientUuid: randomUUID(),
        permitNo: '6401',
        lines: [{ batchId: batchOne, qty: 1 }, { batchId: batchTwo, qty: 1 }],
      },
    })
    assert.equal(response.statusCode, 403, response.body)
    assert.equal((response.json() as { error: { code: string } }).error.code, 'WAREHOUSE_NOT_ASSIGNED')

    const movements = await app.inject({
      method: 'GET',
      url: `/api/v1/movements?itemId=${itemId}&limit=50`,
      headers: authHeader(adminToken),
    })
    const outflow = (movements.json() as { data: Array<{ type: string }> }).data.filter((row) => row.type === 'outflow')
    assert.deepEqual(outflow, [], 'a refused dispatch posts nothing, not even the line it could have posted')
  })

  test('his own chamber dispatches', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/dispatch',
      headers: authHeader(keeperOneToken),
      payload: { clientUuid: randomUUID(), permitNo: '6402', lines: [{ batchId: batchOne, qty: 2 }] },
    })
    assert.equal(response.statusCode, 201, response.body)
  })
})

describe('the header, the note and the delete belong to the keeper who opened it', () => {
  // The case the read rule lets through: a keeper who works in two chambers can
  // open another keeper's draft because one of its lines comes from a chamber he
  // works in. That reach used to be enough to renumber it, re-date it, note it or
  // delete it. Writing is narrower: the draft is one man's paper until it is decided.
  let reachToken: string

  async function foreignDraftInHisChamber(): Promise<string> {
    await createUser({ username: 'keeperboth', role: 'storekeeper', warehouseIds: [chamberOne, chamberTwo] })
    reachToken = (await loginAs(app, 'keeperboth')).accessToken

    const permitId = await createPermit(keeperTwoToken, '6301')
    const line = await addLine(keeperTwoToken, permitId, batchTwo)
    assert.equal(line.statusCode, 201, line.body)

    // He can read it, which is the whole point: the write rule has to be narrower
    // than the read rule, not the same as it.
    const read = await app.inject({
      method: 'GET',
      url: `/api/v1/permits/${permitId}`,
      headers: authHeader(reachToken),
    })
    assert.equal(read.statusCode, 200, read.body)
    return permitId
  }

  test("another keeper's draft cannot be renumbered or re-dated", async () => {
    const permitId = await foreignDraftInHisChamber()
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/v1/permits/${permitId}`,
      headers: authHeader(reachToken),
      payload: { permitNo: '6399', permitDate: '2026-12-11' },
    })
    assert.equal(response.statusCode, 404, response.body)

    const still = await app.inject({
      method: 'GET',
      url: `/api/v1/permits/${permitId}`,
      headers: authHeader(keeperTwoToken),
    })
    const permit = (still.json() as { permit: { permitNo: string; permitDate: string } }).permit
    assert.equal(permit.permitNo, '6301', 'the number did not move')
    assert.equal(permit.permitDate, '2026-12-10', 'the date did not move')
  })

  test("another keeper's draft cannot be noted", async () => {
    const permitId = await foreignDraftInHisChamber()
    const response = await app.inject({
      method: 'PUT',
      url: `/api/v1/permits/${permitId}/note`,
      headers: authHeader(reachToken),
      payload: { note: 'not his to write' },
    })
    assert.equal(response.statusCode, 404, response.body)

    const still = await app.inject({
      method: 'GET',
      url: `/api/v1/permits/${permitId}`,
      headers: authHeader(keeperTwoToken),
    })
    assert.equal((still.json() as { permit: { notes: string | null } }).permit.notes, null, 'the note was not written')
  })

  test("another keeper's draft cannot be deleted", async () => {
    const permitId = await foreignDraftInHisChamber()
    const response = await app.inject({
      method: 'DELETE',
      url: `/api/v1/permits/${permitId}`,
      headers: authHeader(reachToken),
    })
    assert.equal(response.statusCode, 404, response.body)

    const still = await app.inject({
      method: 'GET',
      url: `/api/v1/permits/${permitId}`,
      headers: authHeader(keeperTwoToken),
    })
    assert.equal(still.statusCode, 200, 'the permit is still there')
  })

  test('the keeper who opened it and the admin still may', async () => {
    const permitId = await foreignDraftInHisChamber()
    const note = await app.inject({
      method: 'PUT',
      url: `/api/v1/permits/${permitId}/note`,
      headers: authHeader(keeperTwoToken),
      payload: { note: 'mine to write' },
    })
    assert.equal(note.statusCode, 200, note.body)

    const header = await app.inject({
      method: 'PATCH',
      url: `/api/v1/permits/${permitId}`,
      headers: authHeader(keeperTwoToken),
      payload: { permitNo: '6302' },
    })
    assert.equal(header.statusCode, 200, header.body)

    const removed = await app.inject({
      method: 'DELETE',
      url: `/api/v1/permits/${permitId}`,
      headers: authHeader(adminToken),
    })
    assert.equal(removed.statusCode, 200, removed.body)
  })
})

describe('the permit row is locked before its status is read', () => {
  test('a line added while the permit is being submitted never lands on a decided permit', async () => {
    for (let round = 0; round < 6; round += 1) {
      const permitNo = `650${round}`
      const permitId = await createPermit(keeperOneToken, permitNo)
      const first = await addLine(keeperOneToken, permitId, batchOne, 1)
      assert.equal(first.statusCode, 201, first.body)

      // The two requests race: whichever wins the row lock decides the order, and
      // the loser must see the truth. Before the lock was taken inside the
      // transaction, addLine read "draft" outside it and inserted after the
      // movements had already posted, leaving a line on an approved permit that
      // never became stock.
      await Promise.all([
        addLine(keeperOneToken, permitId, batchOne, 1),
        app.inject({
          method: 'POST',
          url: `/api/v1/permits/${permitId}/submit`,
          headers: authHeader(keeperOneToken),
        }),
      ])

      const read = await app.inject({
        method: 'GET',
        url: `/api/v1/permits/${permitId}`,
        headers: authHeader(adminToken),
      })
      const body = read.json() as {
        permit: { status: string }
        lines: Array<{ movementId: string | null }>
      }
      if (body.permit.status !== 'draft') {
        assert.deepEqual(
          body.lines.filter((line) => line.movementId === null).map((line) => line.movementId),
          [],
          `round ${round}: a ${body.permit.status} permit has a line that never became a movement`,
        )
      }
    }
  })

  test('two lines added at once both land, at two positions', async () => {
    const permitId = await createPermit(keeperOneToken, '6601')
    await Promise.all([addLine(keeperOneToken, permitId, batchOne, 1), addLine(keeperOneToken, permitId, batchOne, 2)])

    const read = await app.inject({
      method: 'GET',
      url: `/api/v1/permits/${permitId}`,
      headers: authHeader(adminToken),
    })
    const lines = (read.json() as { lines: Array<{ position: number }> }).lines
    assert.equal(lines.length, 2)
    assert.deepEqual(lines.map((line) => line.position).sort((a, b) => a - b), [1, 2])
  })
})
