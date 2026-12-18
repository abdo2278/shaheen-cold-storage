/**
 * Correcting a permit: the header, the whole document, and undoing it.
 *
 * The owner's case (2026-12-11): the number on the paper is the truth, and the
 * app could not fix it. A mistyped number left a junk draft holding the number
 * the right permit needed, a draft could not be removed at all, and undoing a
 * thirty-line permit took thirty reversals.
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
let keeperToken: string
let warehouseId: string
let itemId: string
let destinationId: string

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

  // The keeper works in this chamber: the write paths check the chamber a line's
  // batch lives in, so a keeper with none can build no permit.
  await createUser({ username: 'keeper1', role: 'storekeeper', warehouseIds: [warehouseId] })
  keeperToken = (await loginAs(app, 'keeper1')).accessToken
  const category = await createCategory()
  itemId = (await createItem({ code: 'CHK-01', categoryId: category.id, effectiveFrom: '2025-01-01' })).id

  const destinations = await appSql<{ id: string }>(
    `INSERT INTO destinations (name_ar) VALUES ('عميل القاهرة') RETURNING id`,
  )
  destinationId = destinations[0]!.id
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

let batchDay = 10
async function stocked(qty: number): Promise<string> {
  batchDay += 1
  const batch = await seedBatch({
    warehouseId,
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
  assert.equal(loaded.statusCode, 201, loaded.body)
  return batch.id
}

async function draft(permitNo: string, permitDate: string = TODAY): Promise<string> {
  const created = await app.inject({
    method: 'POST',
    url: '/api/v1/permits',
    headers: authHeader(keeperToken),
    payload: { permitNo, permitDate, direction: 'outflow' },
  })
  assert.equal(created.statusCode, 201, created.body)
  return (created.json() as { permit: { id: string } }).permit.id
}

function addLine(permitId: string, batchId: string, qty: number) {
  return app.inject({
    method: 'POST',
    url: `/api/v1/permits/${permitId}/lines`,
    headers: authHeader(keeperToken),
    payload: { batchId, qty, direction: 'outflow' },
  })
}

function patch(id: string, body: Record<string, unknown>, token: string = keeperToken) {
  return app.inject({
    method: 'PATCH',
    url: `/api/v1/permits/${id}`,
    headers: authHeader(token),
    payload: body,
  })
}

const read = async (id: string) =>
  (
    (await app.inject({ method: 'GET', url: `/api/v1/permits/${id}`, headers: authHeader(adminToken) })).json() as {
      permit: {
        permitNo: string
        permitDate: string | null
        destinationId: string | null
        destinationName: string | null
        receiverName: string | null
        status: string
        lineCount: number
        reversedLines: number
        reversalReason: string | null
      }
      lines: Array<{ id: string; lineDate: string | null; movementId: string | null }>
    }
  )

async function audit(id: string, action: string) {
  return appSql<{ before_json: Record<string, unknown> | null; after_json: Record<string, unknown> | null }>(
    `SELECT before_json, after_json FROM audit_log WHERE entity_id = $1 AND action = $2 ORDER BY id`,
    [id, action],
  )
}

async function balance(batchId: string) {
  const rows = await appSql<{ qty: string }>(
    `SELECT qty_on_hand::text AS qty FROM batch_balances WHERE batch_id = $1`,
    [batchId],
  )
  return Number(rows[0]!.qty)
}

describe('correcting the header of a permit that is still open', () => {
  test('the number, the date, the destination and the receiver can all be fixed, and the audit keeps both sides', async () => {
    const id = await draft('1043')
    const res = await patch(id, {
      permitNo: '1044',
      permitDate: '2026-12-05',
      destinationId,
      receiverName: 'أحمد',
    })
    assert.equal(res.statusCode, 200, res.body)

    const after = await read(id)
    assert.equal(after.permit.permitNo, '1044')
    assert.equal(after.permit.permitDate, '2026-12-05')
    assert.equal(after.permit.destinationId, destinationId)
    assert.equal(after.permit.destinationName, 'عميل القاهرة')
    assert.equal(after.permit.receiverName, 'أحمد')

    const rows = await audit(id, 'permit.header_changed')
    assert.equal(rows.length, 1)
    assert.deepEqual(rows[0]!.before_json, {
      permitNo: '1043',
      permitYear: 2026,
      permitDate: TODAY,
      destinationId: null,
      receiverName: null,
    })
    assert.equal(rows[0]!.after_json?.permitNo, '1044')
    assert.equal(rows[0]!.after_json?.permitDate, '2026-12-05')
  })

  test('a pending permit can be corrected too, because nothing has been written yet', async () => {
    const batch = await stocked(200)
    await appSql(`UPDATE settings SET value_json = '0'::jsonb WHERE key = 'approval.cartonThreshold'`)
    const id = await draft('2001')
    assert.equal((await addLine(id, batch, 5)).statusCode, 201)
    const sent = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${id}/submit`,
      headers: authHeader(keeperToken),
    })
    assert.equal((sent.json() as { status: string }).status, 'pending')

    assert.equal((await patch(id, { permitNo: '2002' })).statusCode, 200)
    assert.equal((await read(id)).permit.permitNo, '2002')
  })

  test('a decided permit is not edited: what undoes it is a reversal', async () => {
    const batch = await stocked(40)
    const id = await draft('3001')
    assert.equal((await addLine(id, batch, 5)).statusCode, 201)
    const sent = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${id}/submit`,
      headers: authHeader(keeperToken),
    })
    assert.equal((sent.json() as { status: string }).status, 'approved')

    const res = await patch(id, { permitNo: '3002' })
    assert.equal(res.statusCode, 409)
    assert.equal((res.json() as { error: { code: string } }).error.code, 'PERMIT_NOT_OPEN')
  })

  test('a number another permit already holds is refused, and the holder is named', async () => {
    const mine = await draft('4001')
    const theirs = await draft('4002')

    const res = await patch(mine, { permitNo: '4002' })
    assert.equal(res.statusCode, 409)
    const body = res.json() as { error: { code: string; details: { permitId: string } } }
    assert.equal(body.error.code, 'PERMIT_DUPLICATE')
    assert.equal(body.error.details.permitId, theirs)
  })

  test('saving the values it already has writes nothing', async () => {
    const id = await draft('5001')
    const res = await patch(id, { permitNo: '5001', permitDate: TODAY, receiverName: null })
    assert.equal(res.statusCode, 200)
    assert.equal((await audit(id, 'permit.header_changed')).length, 0)
  })

  test('a corrected date carries the lines that were on the header day with it', async () => {
    const batch = await stocked(60)
    const id = await draft('6001', '2026-12-05')
    assert.equal((await addLine(id, batch, 10)).statusCode, 201)
    assert.equal((await read(id)).lines[0]!.lineDate, '2026-12-05')

    assert.equal((await patch(id, { permitDate: '2026-12-07' })).statusCode, 200)
    const after = await read(id)
    assert.equal(after.permit.permitDate, '2026-12-07')
    assert.equal(after.lines[0]!.lineDate, '2026-12-07')
  })

  test('a line dated another day keeps its day, and the header may not move past it', async () => {
    const batch = await stocked(60)
    const id = await draft('7001', '2026-12-05')
    assert.equal((await addLine(id, batch, 10)).statusCode, 201)
    // An imported permit can hold a line on its own day; the app never writes one.
    await appSql(`UPDATE permit_lines SET line_date = '2026-12-08' WHERE permit_id = $1`, [id])

    const moved = await patch(id, { permitDate: '2026-12-09' })
    assert.equal(moved.statusCode, 409)
    assert.equal((moved.json() as { error: { code: string } }).error.code, 'LINE_BEFORE_HEADER')

    assert.equal((await patch(id, { permitDate: '2026-12-06' })).statusCode, 200)
    const after = await read(id)
    assert.equal(after.permit.permitDate, '2026-12-06')
    assert.equal(after.lines[0]!.lineDate, '2026-12-08', 'the other day is not rewritten')
  })
})

describe('removing a permit the ledger never saw', () => {
  test('a draft goes away with its lines, the audit keeps the whole document, and the number is free again', async () => {
    const batch = await stocked(30)
    const id = await draft('8001')
    assert.equal((await addLine(id, batch, 12)).statusCode, 201)

    const removed = await app.inject({
      method: 'DELETE',
      url: `/api/v1/permits/${id}`,
      headers: authHeader(keeperToken),
    })
    assert.equal(removed.statusCode, 200, removed.body)

    const gone = await app.inject({ method: 'GET', url: `/api/v1/permits/${id}`, headers: authHeader(adminToken) })
    assert.equal(gone.statusCode, 404)
    const lines = await appSql(`SELECT id FROM permit_lines WHERE permit_id = $1`, [id])
    assert.equal(lines.length, 0)

    const rows = await audit(id, 'permit.deleted')
    assert.equal(rows.length, 1)
    const before = rows[0]!.before_json as { permitNo: string; lines: Array<{ qty: string }> }
    assert.equal(before.permitNo, '8001')
    assert.equal(before.lines.length, 1)
    assert.equal(Number(before.lines[0]!.qty), 12)

    // The reason the delete exists: the number can be used by the right permit now.
    assert.equal((await draft('8001')).length > 0, true)
  })

  test('an approved permit is not deleted', async () => {
    const batch = await stocked(30)
    const id = await draft('9001')
    assert.equal((await addLine(id, batch, 5)).statusCode, 201)
    await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${id}/submit`,
      headers: authHeader(keeperToken),
    })

    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/permits/${id}`,
      headers: authHeader(keeperToken),
    })
    assert.equal(res.statusCode, 409)
    assert.equal((res.json() as { error: { code: string } }).error.code, 'PERMIT_NOT_OPEN')
  })
})

describe('undoing a whole permit', () => {
  async function approved(permitNo: string, lines: Array<{ batchId: string; qty: number }>) {
    const id = await draft(permitNo)
    for (const line of lines) {
      assert.equal((await addLine(id, line.batchId, line.qty)).statusCode, 201)
    }
    const sent = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${id}/submit`,
      headers: authHeader(keeperToken),
    })
    assert.equal((sent.json() as { status: string }).status, 'approved')
    return id
  }

  test('every line is undone in one action, the stock comes back, and the audit holds the whole act', async () => {
    const first = await stocked(40)
    const second = await stocked(40)
    const id = await approved('A-1', [
      { batchId: first, qty: 10 },
      { batchId: second, qty: 15 },
    ])
    assert.equal(await balance(first), 30)
    assert.equal(await balance(second), 25)

    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${id}/reverse`,
      headers: authHeader(adminToken),
      payload: { reason: 'الإذن اتعمل برقم غلط' },
    })
    assert.equal(res.statusCode, 200, res.body)
    const body = res.json() as { reversalIds: string[]; alreadyReversed: number; permit: { reversedLines: number; lineCount: number } }
    assert.equal(body.reversalIds.length, 2)
    assert.equal(body.alreadyReversed, 0)
    assert.equal(body.permit.reversedLines, body.permit.lineCount)

    assert.equal(await balance(first), 40)
    assert.equal(await balance(second), 40)

    const reversals = await appSql<{ reason: string | null }>(
      `SELECT reason FROM movements WHERE type = 'reversal' AND permit_id = $1`,
      [id],
    )
    assert.equal(reversals.length, 2)
    assert.equal(reversals[0]!.reason, 'الإذن اتعمل برقم غلط')

    const rows = await audit(id, 'permit.reversed')
    assert.equal(rows.length, 1)
    const before = rows[0]!.before_json as { reversed: Array<{ movementId: string }> }
    assert.equal(before.reversed.length, 2)

    // The permit's own page reads the reversal from the ledger.
    const after = await read(id)
    assert.equal(after.permit.reversedLines, 2)
    assert.equal(after.permit.reversalReason, 'الإذن اتعمل برقم غلط')
  })

  test('asking twice does not double-reverse anything', async () => {
    const batch = await stocked(20)
    const id = await approved('A-2', [{ batchId: batch, qty: 5 }])

    const reverse = () =>
      app.inject({
        method: 'POST',
        url: `/api/v1/permits/${id}/reverse`,
        headers: authHeader(adminToken),
        payload: { reason: 'خطأ في الإذن' },
      })

    assert.equal((await reverse()).statusCode, 200)
    const again = await reverse()
    assert.equal(again.statusCode, 409)
    assert.equal((again.json() as { error: { code: string } }).error.code, 'ALREADY_REVERSED')
    assert.equal(await balance(batch), 20)
  })

  test('a line already reversed on its own is counted and left alone', async () => {
    const first = await stocked(30)
    const second = await stocked(30)
    const id = await approved('A-3', [
      { batchId: first, qty: 10 },
      { batchId: second, qty: 10 },
    ])

    const movements = await appSql<{ id: string; batch_id: string }>(
      `SELECT id, batch_id FROM movements WHERE permit_id = $1 ORDER BY id`,
      [id],
    )
    const one = movements.find((row) => row.batch_id === first)!
    const single = await app.inject({
      method: 'POST',
      url: `/api/v1/movements/${one.id}/reverse`,
      headers: authHeader(adminToken),
      payload: { reason: 'سطر واحد بس' },
    })
    assert.equal(single.statusCode, 201, single.body)

    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${id}/reverse`,
      headers: authHeader(adminToken),
      payload: { reason: 'باقي الإذن' },
    })
    assert.equal(res.statusCode, 200, res.body)
    const body = res.json() as { reversalIds: string[]; alreadyReversed: number }
    assert.equal(body.alreadyReversed, 1)
    assert.equal(body.reversalIds.length, 1)
    assert.equal(await balance(first), 30)
    assert.equal(await balance(second), 30)
  })

  test('a permit that was never approved has nothing to reverse', async () => {
    const id = await draft('A-4')
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${id}/reverse`,
      headers: authHeader(adminToken),
      payload: { reason: 'لا شيء' },
    })
    assert.equal(res.statusCode, 409)
    assert.equal((res.json() as { error: { code: string } }).error.code, 'PERMIT_NOT_APPROVED')
  })

  test('reversing a whole permit is the admin alone', async () => {
    const batch = await stocked(20)
    const id = await approved('A-5', [{ batchId: batch, qty: 5 }])
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${id}/reverse`,
      headers: authHeader(keeperToken),
      payload: { reason: 'خطأ' },
    })
    assert.equal(res.statusCode, 403)
  })

  test('a reason is required', async () => {
    const batch = await stocked(20)
    const id = await approved('A-6', [{ batchId: batch, qty: 5 }])
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${id}/reverse`,
      headers: authHeader(adminToken),
      payload: { reason: '  ' },
    })
    assert.equal(res.statusCode, 422)
  })
})
