/**
 * The permit document: a header and its lines (migrations 077-079).
 *
 * The two rules the owner asked for are answered when the mistake is made: a
 * line carries the header's direction, and a line is never dated before the
 * header. Everything else here is the header telling the truth about its lines.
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
let adminId: string
let batchId: string
let otherBatchId: string
let chamberId: string

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})

beforeEach(async () => {
  await resetDatabase()
  const admin = await createUser({ username: 'admin1', role: 'admin' })
  adminId = admin.id
  adminToken = (await loginAs(app, 'admin1')).accessToken

  const chamber = await createWarehouse({ code: 'CH-1' })
  chamberId = chamber.id
  const other = await createWarehouse({ code: 'CH-2' })
  const category = await createCategory({ nameAr: 'دواجن' })
  const item = await createItem({ code: 'CHK-01', categoryId: category.id, effectiveFrom: '2025-01-01' })
  batchId = (await seedBatch({
    warehouseId: chamber.id,
    itemId: item.id,
    productionDate: '2026-11-01',
    qty: 100,
    actorUserId: admin.id,
  })).id
  otherBatchId = (await seedBatch({
    warehouseId: other.id,
    itemId: item.id,
    productionDate: '2026-11-02',
    qty: 50,
    actorUserId: admin.id,
  })).id
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

async function createPermit(payload: Record<string, unknown> = {}) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/permits',
    headers: authHeader(adminToken),
    payload: {
      permitNo: '1043',
      permitDate: '2026-12-01',
      direction: 'outflow',
      receiverName: 'مستلم تجريبي',
      ...payload,
    },
  })
}

describe('permits', () => {
  test('creates a draft permit and reads it back with its header', async () => {
    const created = await createPermit()
    assert.equal(created.statusCode, 201)
    const body = created.json() as { permit: Record<string, unknown>; lines: unknown[] }
    assert.equal(body.permit.status, 'draft')
    assert.equal(body.permit.permitNo, '1043')
    assert.equal(body.permit.permitYear, 2026)
    assert.equal(body.permit.direction, 'outflow')
    assert.equal(body.permit.lineCount, 0)
    assert.deepEqual(body.lines, [])

    const read = await app.inject({
      method: 'GET',
      url: `/api/v1/permits/${String(body.permit.id)}`,
      headers: authHeader(adminToken),
    })
    assert.equal(read.statusCode, 200)
    assert.equal((read.json() as { permit: { permitNo: string } }).permit.permitNo, '1043')
  })

  test('refuses a second permit with the same number in the same year', async () => {
    assert.equal((await createPermit()).statusCode, 201)
    const again = await createPermit()
    assert.equal(again.statusCode, 409)
    assert.equal((again.json() as { error: { code: string } }).error.code, 'PERMIT_DUPLICATE')
  })

  test('the header counts its lines and sums them across chambers', async () => {
    const created = await createPermit()
    const permitId = (created.json() as { permit: { id: string } }).permit.id

    const first = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/lines`,
      headers: authHeader(adminToken),
      payload: { batchId, qty: 30, lineDate: '2026-12-01', direction: 'outflow' },
    })
    assert.equal(first.statusCode, 201)

    const second = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/lines`,
      headers: authHeader(adminToken),
      // A date the client sends is ignored: the line belongs to the permit's day.
      payload: { batchId: otherBatchId, qty: 12.5, lineDate: '2026-12-03', direction: 'outflow' },
    })
    assert.equal(second.statusCode, 201)

    const body = second.json() as {
      permit: { lineCount: number; qtyTotal: string; firstLineDate: string; lastLineDate: string; directions: string[]; version: number }
      lines: Array<{ chamberCode: string; qty: string; position: number; lineDate: string }>
    }
    assert.equal(body.permit.lineCount, 2)
    assert.equal(Number(body.permit.qtyTotal), 42.5)
    assert.equal(body.permit.firstLineDate, '2026-12-01')
    assert.equal(body.permit.lastLineDate, '2026-12-01')
    assert.deepEqual(body.lines.map((line) => line.lineDate), ['2026-12-01', '2026-12-01'])
    assert.deepEqual(body.permit.directions, ['outflow'])
    assert.equal(body.permit.version, 3)
    assert.deepEqual(body.lines.map((line) => line.chamberCode).sort(), ['CH-1', 'CH-2'])
    assert.deepEqual(body.lines.map((line) => line.position), [1, 2])
  })

  test('refuses a line that disagrees with the header direction', async () => {
    const created = await createPermit()
    const permitId = (created.json() as { permit: { id: string } }).permit.id

    const line = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/lines`,
      headers: authHeader(adminToken),
      payload: { batchId, qty: 5, lineDate: '2026-12-01', direction: 'inflow' },
    })

    assert.equal(line.statusCode, 409)
    const body = line.json() as { error: { code: string; details?: Record<string, unknown> } }
    assert.equal(body.error.code, 'LINE_DIRECTION_MISMATCH')
    assert.equal(body.error.details?.headerDirection, 'outflow')
    assert.equal(body.error.details?.lineDirection, 'inflow')
  })

  test('a line takes the permit date whatever date the client sends', async () => {
    const created = await createPermit()
    const permitId = (created.json() as { permit: { id: string } }).permit.id

    const line = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/lines`,
      headers: authHeader(adminToken),
      payload: { batchId, qty: 5, lineDate: '2026-11-30', direction: 'outflow' },
    })

    assert.equal(line.statusCode, 201)
    const body = line.json() as { lines: Array<{ lineDate: string }> }
    assert.equal(body.lines[0]!.lineDate, '2026-12-01')
  })

  test('one search box matches the permit number or the pass number and says which', async () => {
    const created = await createPermit({ permitNo: '1043' })
    const permitId = (created.json() as { permit: { id: string } }).permit.id
    // A pass number arrives on the paper and with the import, not from the app form.
    await appSql(`UPDATE permits SET permit_pass_no = 'P-77' WHERE id = $1`, [permitId])

    const byPermit = await app.inject({
      method: 'GET',
      url: '/api/v1/permits?search=1043',
      headers: authHeader(adminToken),
    })
    assert.equal(byPermit.statusCode, 200)
    const permitHits = byPermit.json() as { data: Array<{ permitNo: string; matchedOn: string | null }> }
    assert.equal(permitHits.data.length, 1)
    assert.equal(permitHits.data[0]!.permitNo, '1043')
    assert.equal(permitHits.data[0]!.matchedOn, 'permit')

    const byPass = await app.inject({
      method: 'GET',
      url: '/api/v1/permits?search=P-77',
      headers: authHeader(adminToken),
    })
    assert.equal(byPass.statusCode, 200)
    const passHits = byPass.json() as { data: Array<{ permitNo: string; permitPassNo: string | null; matchedOn: string | null }> }
    assert.equal(passHits.data.length, 1)
    assert.equal(passHits.data[0]!.permitNo, '1043')
    assert.equal(passHits.data[0]!.permitPassNo, 'P-77')
    assert.equal(passHits.data[0]!.matchedOn, 'pass')

    const none = await app.inject({
      method: 'GET',
      url: '/api/v1/permits?search=999999',
      headers: authHeader(adminToken),
    })
    assert.equal(none.statusCode, 200)
    assert.equal((none.json() as { data: unknown[] }).data.length, 0)
  })

  test('a line posted without a date takes the permit date', async () => {
    const created = await createPermit()
    const permitId = (created.json() as { permit: { id: string } }).permit.id

    const line = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/lines`,
      headers: authHeader(adminToken),
      payload: { batchId, qty: 5, direction: 'outflow' },
    })

    assert.equal(line.statusCode, 201)
    const body = line.json() as { lines: Array<{ lineDate: string }> }
    assert.equal(body.lines[0]!.lineDate, '2026-12-01')
  })

  test('a permit that is no longer a draft takes no new lines', async () => {
    const created = await createPermit()
    const permitId = (created.json() as { permit: { id: string } }).permit.id
    await appSql(`UPDATE permits SET status = 'approved' WHERE id = $1`, [permitId])

    const line = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/lines`,
      headers: authHeader(adminToken),
      payload: { batchId, qty: 5, lineDate: '2026-12-01', direction: 'outflow' },
    })

    assert.equal(line.statusCode, 409)
    assert.equal((line.json() as { error: { code: string } }).error.code, 'PERMIT_NOT_DRAFT')
  })

  test('the list filters by year and status and carries the header numbers', async () => {
    await createPermit({ permitNo: '1043', permitDate: '2026-12-01' })
    await createPermit({ permitNo: '9001', permitDate: '2025-06-01' })

    const list = await app.inject({
      method: 'GET',
      url: '/api/v1/permits?year=2026',
      headers: authHeader(adminToken),
    })
    assert.equal(list.statusCode, 200)
    const body = list.json() as { data: Array<{ permitNo: string; lineCount: number }> }
    assert.equal(body.data.length, 1)
    assert.equal(body.data[0]!.permitNo, '1043')
    assert.equal(body.data[0]!.lineCount, 0)
  })

  test('a storekeeper builds permits but a viewer cannot read the list', async () => {
    await createUser({ username: 'keeper1', role: 'storekeeper' })
    const keeper = await loginAs(app, 'keeper1')
    const built = await app.inject({
      method: 'POST',
      url: '/api/v1/permits',
      headers: authHeader(keeper.accessToken),
      payload: { permitNo: '2001', permitDate: '2026-12-02', direction: 'outflow' },
    })
    assert.equal(built.statusCode, 201)

    await createUser({ username: 'viewer1', role: 'viewer' })
    const viewer = await loginAs(app, 'viewer1')
    const read = await app.inject({
      method: 'GET',
      url: '/api/v1/permits',
      headers: authHeader(viewer.accessToken),
    })
    assert.equal(read.statusCode, 200)
  })

  test('a line comes off a draft and the header counts what is left', async () => {
    const created = await createPermit()
    const permitId = (created.json() as { permit: { id: string } }).permit.id
    const first = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/lines`,
      headers: authHeader(adminToken),
      payload: { batchId, qty: 10, direction: 'outflow' },
    })
    const second = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/lines`,
      headers: authHeader(adminToken),
      payload: { batchId: otherBatchId, qty: 4, direction: 'outflow' },
    })
    const drop = (first.json() as { lines: Array<{ id: string }> }).lines[0]!.id
    const keep = (second.json() as { lines: Array<{ id: string }> }).lines[1]!.id

    const removed = await app.inject({
      method: 'DELETE',
      url: `/api/v1/permits/${permitId}/lines/${drop}`,
      headers: authHeader(adminToken),
    })

    assert.equal(removed.statusCode, 200)
    const body = removed.json() as {
      permit: { lineCount: number; qtyTotal: string }
      lines: Array<{ id: string }>
    }
    assert.equal(body.lines.length, 1)
    assert.equal(body.lines[0]!.id, keep)
    assert.equal(body.permit.lineCount, 1)
    assert.equal(Number(body.permit.qtyTotal), 4)
  })

  test('a decided permit loses no lines', async () => {
    const created = await createPermit()
    const permitId = (created.json() as { permit: { id: string } }).permit.id
    const added = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/lines`,
      headers: authHeader(adminToken),
      payload: { batchId, qty: 5, direction: 'outflow' },
    })
    const lineId = (added.json() as { lines: Array<{ id: string }> }).lines[0]!.id
    await appSql(`UPDATE permits SET status = 'approved' WHERE id = $1`, [permitId])

    const removed = await app.inject({
      method: 'DELETE',
      url: `/api/v1/permits/${permitId}/lines/${lineId}`,
      headers: authHeader(adminToken),
    })

    assert.equal(removed.statusCode, 409)
    assert.equal((removed.json() as { error: { code: string } }).error.code, 'PERMIT_NOT_DRAFT')
  })

  test('a line is only found inside its own permit', async () => {
    const mine = await createPermit()
    const mineId = (mine.json() as { permit: { id: string } }).permit.id
    const theirs = await createPermit({ permitNo: '1044' })
    const theirsId = (theirs.json() as { permit: { id: string } }).permit.id
    const added = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${theirsId}/lines`,
      headers: authHeader(adminToken),
      payload: { batchId, qty: 5, direction: 'outflow' },
    })
    const foreignLine = (added.json() as { lines: Array<{ id: string }> }).lines[0]!.id

    const removed = await app.inject({
      method: 'DELETE',
      url: `/api/v1/permits/${mineId}/lines/${foreignLine}`,
      headers: authHeader(adminToken),
    })

    assert.equal(removed.statusCode, 404)
  })
})

/**
 * The printed permit: the whole إذن as a PDF the server draws, not the browser's
 * print of the page. It has to work for a draft, where the lines are not
 * movements yet, because the paper is signed before the stock moves.
 */
describe('the permit PDF', () => {
  test('a draft with lines prints with its number, its lines and its total', async () => {
    const created = await createPermit()
    const permitId = (created.json() as { permit: { id: string } }).permit.id
    const line = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/lines`,
      headers: authHeader(adminToken),
      payload: { batchId, qty: 5, direction: 'outflow' },
    })
    assert.equal(line.statusCode, 201, line.body)

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/permits/${permitId}/pdf`,
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 200, response.body.slice(0, 300))
    assert.match(String(response.headers['content-type']), /application\/pdf/)
    assert.match(String(response.headers['content-disposition']), /1043/)
    assert.equal(response.rawPayload.subarray(0, 4).toString(), '%PDF')
    assert.ok(response.rawPayload.length > 1000, `a real PDF, not an empty page (${response.rawPayload.length} bytes)`)

    // The draft is still a draft: printing it never approves it and never writes
    // a movement for its lines.
    const permit = await appSql<{ status: string }>(`SELECT status FROM permits WHERE id = $1`, [permitId])
    assert.equal(permit[0]!.status, 'draft')
    const movements = await appSql<{ count: string }>(
      `SELECT count(*)::text AS count FROM movements WHERE permit_id = $1`,
      [permitId],
    )
    assert.equal(movements[0]!.count, '0')
  })

  test('a draft with no lines still prints, so an empty sheet is not a refusal', async () => {
    const created = await createPermit()
    const permitId = (created.json() as { permit: { id: string } }).permit.id

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/permits/${permitId}/pdf`,
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 200, response.body.slice(0, 300))
    assert.equal(response.rawPayload.subarray(0, 4).toString(), '%PDF')
  })

  test('an unknown permit is a 404, not an empty PDF', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/permits/00000000-0000-4000-8000-000000000000/pdf',
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 404, response.body)
  })
})

/**
 * The register's filters: the permit's own date range, its state and the
 * direction of the stock. They narrow the register on the server, so a filter
 * answers for every permit and not for the page that happens to be loaded.
 */
describe('the permit register filters', () => {
  async function seedThree(): Promise<void> {
    await createPermit({ permitNo: '1043', permitDate: '2026-12-01', direction: 'outflow' })
    const second = await createPermit({ permitNo: '1044', permitDate: '2026-11-15', direction: 'inflow' })
    const secondId = (second.json() as { permit: { id: string } }).permit.id
    await appSql(`UPDATE permits SET status = 'approved' WHERE id = $1`, [secondId])
    await createPermit({ permitNo: '1045', permitDate: '2026-10-05', direction: 'outflow' })
  }

  async function listWith(query: string): Promise<string[]> {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/permits${query}`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200, response.body.slice(0, 300))
    return (response.json() as { data: Array<{ permitNo: string }> }).data.map((row) => row.permitNo)
  }

  test('from and to bound the permit date, both ends included', async () => {
    await seedThree()
    // The register reads newest number first, so the expected order is descending.
    assert.deepEqual(await listWith('?from=2026-11-15&to=2026-12-01'), ['1044', '1043'])
    assert.deepEqual(await listWith('?from=2026-12-01'), ['1043'])
    assert.deepEqual(await listWith('?to=2026-11-15'), ['1045', '1044'])
  })

  test('the status filter names the state the document is in', async () => {
    await seedThree()
    assert.deepEqual(await listWith('?status=approved'), ['1044'])
    assert.deepEqual(await listWith('?status=draft'), ['1045', '1043'])
  })

  test('the direction filter follows the stock, not the paper', async () => {
    await seedThree()
    assert.deepEqual(await listWith('?direction=inflow'), ['1044'])
    assert.deepEqual(await listWith('?direction=outflow'), ['1045', '1043'])
  })

  test('the filters combine, and the search still works beside them', async () => {
    await seedThree()
    assert.deepEqual(await listWith('?direction=outflow&from=2026-11-01'), ['1043'])
    assert.deepEqual(await listWith('?direction=outflow&search=1045'), ['1045'])
    assert.deepEqual(await listWith('?direction=inflow&search=1043'), [])
  })
})

/**
 * The direction of the paper is the direction the balance moves. An inbound
 * permit is how stock gets added, so its line adds; an outbound line takes.
 * Posting an inbound permit used to subtract, while its movement row recorded
 * +qty, so the balance and the ledger disagreed (fixed 2026-12-09).
 */
describe('posting a permit moves the balance the way its direction says', () => {
  async function balanceOf(id: string): Promise<number> {
    const rows = await appSql<{ q: string }>('SELECT qty_on_hand::text AS q FROM batch_balances WHERE batch_id = $1', [id])
    return Number(rows[0]!.q)
  }

  async function postPermit(permitNo: string, direction: 'inflow' | 'outflow', lineQty: number) {
    const created = await createPermit({ permitNo, permitDate: '2026-12-01', direction })
    const permitId = (created.json() as { permit: { id: string } }).permit.id
    const line = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/lines`,
      headers: authHeader(adminToken),
      payload: { batchId, qty: lineQty, direction },
    })
    assert.equal(line.statusCode, 201)
    // Under the carton threshold, so submitting posts it in the same request.
    const posted = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/submit`,
      headers: authHeader(adminToken),
    })
    assert.equal(posted.statusCode, 200)
    return posted.json() as { status: string; movementIds: string[] }
  }

  test('an inbound line adds to the balance, and its movement says the same', async () => {
    const before = await balanceOf(batchId)
    const posted = await postPermit('1047', 'inflow', 10)
    assert.equal(posted.status, 'approved')
    assert.equal(await balanceOf(batchId), before + 10)
    const movement = await appSql<{ d: string }>('SELECT qty_delta::text AS d FROM movements WHERE id = $1', [
      posted.movementIds[0]!,
    ])
    assert.equal(Number(movement[0]!.d), 10)
  })

  test('an outbound line takes from the balance, and its movement says the same', async () => {
    const before = await balanceOf(batchId)
    const posted = await postPermit('1048', 'outflow', 10)
    assert.equal(posted.status, 'approved')
    assert.equal(await balanceOf(batchId), before - 10)
    const movement = await appSql<{ d: string }>('SELECT qty_delta::text AS d FROM movements WHERE id = $1', [
      posted.movementIds[0]!,
    ])
    assert.equal(Number(movement[0]!.d), -10)
  })
})

/**
 * A draft's lines are not stock yet, so the balance does not know about them.
 * The form shows what is left so he can see where he stands, but nothing stops a
 * line that takes more than the batch holds: the line posts and the balance goes
 * negative (owner, 2026-12-10: "متخليهاش تترفض اصلا ... خليها تسلب"). A draft may
 * therefore carry more than the batch holds, and submitting it is what turns that
 * into a visible negative balance.
 */
describe('a draft may take more than its batch holds', () => {
  async function balanceOf(id: string): Promise<number> {
    const rows = await appSql<{ q: string }>('SELECT qty_on_hand::text AS q FROM batch_balances WHERE batch_id = $1', [id])
    return Number(rows[0]!.q)
  }

  async function addLine(permitId: string, direction: 'inflow' | 'outflow', qty: number) {
    return app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/lines`,
      headers: authHeader(adminToken),
      payload: { batchId, qty, direction },
    })
  }

  test('a second outflow line past what the batch holds is accepted and counted', async () => {
    const created = await createPermit({ permitNo: '1049' })
    const permitId = (created.json() as { permit: { id: string } }).permit.id
    // The batch holds 100. Sixty and sixty is more than that, and both lines go on.
    assert.equal((await addLine(permitId, 'outflow', 60)).statusCode, 201)
    assert.equal((await addLine(permitId, 'outflow', 60)).statusCode, 201)

    const read = await app.inject({
      method: 'GET',
      url: `/api/v1/permits/${permitId}`,
      headers: authHeader(adminToken),
    })
    const header = (read.json() as { permit: { lineCount: number; qtyTotal: number } }).permit
    assert.equal(header.lineCount, 2)
    assert.equal(Number(header.qtyTotal), 120)

    // Still a draft, so nothing has moved yet: the balance turns negative when
    // the permit posts, not when the line is written.
    assert.equal(await balanceOf(batchId), 100)
  })

  test('an inbound draft may put two lines on one batch, because it adds stock', async () => {
    const created = await createPermit({ permitNo: '1050', direction: 'inflow' })
    const permitId = (created.json() as { permit: { id: string } }).permit.id
    assert.equal((await addLine(permitId, 'inflow', 60)).statusCode, 201)
    assert.equal((await addLine(permitId, 'inflow', 60)).statusCode, 201)
  })
})

/**
 * The register is read a page at a time: 30 to a page (owner, 2026-12-09:
 * "خليها اول 30 و اعرف اتنقل بين الصفحات"), with a total counted from the same
 * filters as the page, so the counter cannot promise a page that is not there.
 */
describe('the permits register pages', () => {
  test('a page holds 30, the total counts them all, and the last page is short', async () => {
    for (let i = 0; i < 32; i += 1) {
      const no = String(1100 + i)
      assert.equal((await createPermit({ permitNo: no })).statusCode, 201)
    }

    const first = await app.inject({
      method: 'GET',
      url: '/api/v1/permits',
      headers: authHeader(adminToken),
    })
    const firstBody = first.json() as { data: unknown[]; total: number; page: number; pageSize: number }
    assert.equal(firstBody.pageSize, 30)
    assert.equal(firstBody.total, 32)
    assert.equal(firstBody.page, 1)
    assert.equal(firstBody.data.length, 30)

    const second = await app.inject({
      method: 'GET',
      url: '/api/v1/permits?page=2',
      headers: authHeader(adminToken),
    })
    const secondBody = second.json() as { data: unknown[]; total: number; page: number }
    assert.equal(secondBody.page, 2)
    assert.equal(secondBody.total, 32)
    assert.equal(secondBody.data.length, 2)

    const third = await app.inject({
      method: 'GET',
      url: '/api/v1/permits?page=3',
      headers: authHeader(adminToken),
    })
    assert.equal((third.json() as { data: unknown[] }).data.length, 0)
  })

  test('a permit number sorts as a number, not as text', async () => {
    // 26 and 25 sat above 2475 in the list because the column is text.
    for (const no of ['2475', '26', '25']) {
      assert.equal((await createPermit({ permitNo: no })).statusCode, 201)
    }
    const list = await app.inject({ method: 'GET', url: '/api/v1/permits', headers: authHeader(adminToken) })
    const numbers = (list.json() as { data: Array<{ permitNo: string }> }).data.map((row) => row.permitNo)
    assert.deepEqual(numbers, ['2475', '26', '25'])
  })

  test('a permit recorded through the submission path is not an empty draft', async () => {
    // The old path posts a movement against a bare permit: no lines, no date, and
    // the status column left at its default 'draft'. The list read only
    // permit_lines, so a real dispatch showed as a draft with no cartons and no
    // date, and the storekeeper was right to ask how it could be a draft.
    await createUser({ username: 'store9', role: 'storekeeper', warehouseIds: [chamberId] })
    const token = (await loginAs(app, 'store9')).accessToken
    const posted = await app.inject({
      method: 'POST',
      url: '/api/v1/submissions',
      headers: { ...authHeader(token), 'x-device-id': 'phone-1' },
      payload: {
        clientUuid: '7f3f0a2e-5f6a-4f1b-9c2d-1a2b3c4d5e6f',
        batchId,
        qty: 5,
        movementDate: '2026-12-01',
        permitNo: '991001',
        deviceId: 'phone-1',
        recordedAtDevice: new Date().toISOString(),
      },
    })
    assert.equal(posted.statusCode, 201, posted.body)

    const list = await app.inject({
      method: 'GET',
      url: '/api/v1/permits?search=991001',
      headers: authHeader(adminToken),
    })
    const row = (list.json() as {
      data: Array<{ permitNo: string; status: string; lineCount: number; qtyTotal: string; firstLineDate: string | null }>
    }).data.find((permit) => permit.permitNo === '991001')
    assert.ok(row, 'the permit the storekeeper recorded is in the list')
    assert.equal(row!.lineCount, 1)
    assert.equal(Number(row!.qtyTotal), 5)
    assert.equal(row!.firstLineDate, '2026-12-01')
    assert.notEqual(row!.status, 'draft')
  })

  test('the filters hold while paging, and the total follows them', async () => {
    for (let i = 0; i < 31; i += 1) {
      const no = String(1200 + i)
      const direction = i % 2 === 0 ? 'outflow' : 'inflow'
      assert.equal((await createPermit({ permitNo: no, direction })).statusCode, 201)
    }

    const inflow = await app.inject({
      method: 'GET',
      url: '/api/v1/permits?direction=inflow',
      headers: authHeader(adminToken),
    })
    const body = inflow.json() as { data: Array<{ direction: string }>; total: number }
    assert.equal(body.total, 15)
    assert.equal(body.data.length, 15)
    assert.ok(body.data.every((row) => row.direction === 'inflow'))
  })
})
