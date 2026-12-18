/**
 * الجرد الفعلي (the physical count).
 *
 * The tests pin the rules that make a count safe: it never writes a balance
 * itself, it settles only what was actually counted, an uncounted line keeps its
 * balance, and a chamber that moved while the count was open blocks the close
 * until it is refreshed. The settlements must be ordinary movements with the
 * count's reason, and the audit log must show who counted and what changed.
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
let warehouseId: string
let otherWarehouseId: string
let itemId: string
let batchId: string
let secondBatchId: string

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})

after(async () => {
  await app.close()
  await closePool()
  await closeTestPools()
})

beforeEach(async () => {
  await resetDatabase()
  const admin = await createUser({ username: 'admin1', role: 'admin' })
  adminId = admin.id
  adminToken = (await loginAs(app, 'admin1')).accessToken
  const category = await createCategory()
  itemId = (await createItem({ code: 'CHK-01', categoryId: category.id, effectiveFrom: '2025-01-01' })).id
  warehouseId = (await createWarehouse({ code: 'CH-1', nameAr: 'عنبر 1' })).id
  otherWarehouseId = (await createWarehouse({ code: 'CH-2', nameAr: 'عنبر 2' })).id
  batchId = (
    await seedBatch({ warehouseId, itemId, productionDate: '2026-01-01', qty: 100, actorUserId: adminId })
  ).id
  secondBatchId = (
    await seedBatch({ warehouseId, itemId, productionDate: '2026-02-01', qty: 40, actorUserId: adminId })
  ).id
})

const openCount = (warehouse = warehouseId) =>
  app.inject({
    method: 'POST',
    url: '/api/v1/counts',
    headers: authHeader(adminToken),
    payload: { warehouseId: warehouse },
  })

const countLine = (countId: string, batch: string, countedQty: number | null) =>
  app.inject({
    method: 'PATCH',
    url: `/api/v1/counts/${countId}/lines/${batch}`,
    headers: authHeader(adminToken),
    payload: { countedQty },
  })

const closeCount = (countId: string, note?: string) =>
  app.inject({
    method: 'POST',
    url: `/api/v1/counts/${countId}/close`,
    headers: authHeader(adminToken),
    payload: note === undefined ? {} : { note },
  })

const balanceOf = async (batch: string): Promise<number> => {
  const rows = await appSql<{ qty: number }>(
    'SELECT qty_on_hand::float8 AS qty FROM batch_balances WHERE batch_id = $1',
    [batch],
  )
  return rows[0]!.qty
}

describe('opening a count', () => {
  test('copies the book balance of every batch in the chamber', async () => {
    const response = await openCount()
    assert.equal(response.statusCode, 201, response.body)
    const body = response.json() as {
      count: { id: string; status: string; warehouseNameAr: string }
      lines: { batchId: string; bookQty: number; countedQty: number | null; itemCode: string }[]
    }
    assert.equal(body.count.status, 'draft')
    assert.equal(body.count.warehouseNameAr, 'عنبر 1')
    assert.equal(body.lines.length, 2)
    const first = body.lines.find((line) => line.batchId === batchId)!
    assert.equal(first.bookQty, 100)
    assert.equal(first.countedQty, null)
    assert.equal(first.itemCode, 'CHK-01')
  })

  test('a second count of the same chamber is refused, another chamber is not', async () => {
    assert.equal((await openCount()).statusCode, 201)
    const again = await openCount()
    assert.equal(again.statusCode, 409)
    assert.equal((again.json() as { error: { code: string } }).error.code, 'COUNT_ALREADY_OPEN')
    assert.equal((await openCount(otherWarehouseId)).statusCode, 201)
  })
})

describe('closing a count', () => {
  test('settles only what was counted, through an ordinary movement', async () => {
    const opened = (await openCount()).json() as { count: { id: string } }
    const countId = opened.count.id

    // 100 in the book, 97 counted: a shortage of three cartons.
    assert.equal((await countLine(countId, batchId, 97)).statusCode, 200)
    // The second batch is left uncounted on purpose.

    const closed = await closeCount(countId, 'جرد نصف الشهر')
    assert.equal(closed.statusCode, 200, closed.body)
    const body = closed.json() as {
      count: { status: string; closedBy: string }
      settled: number
      lines: { batchId: string; countedQty: number | null; movementId: string | null }[]
    }
    assert.equal(body.count.status, 'closed')
    assert.equal(body.settled, 1)

    // The book now matches what was counted, and the uncounted batch is untouched.
    assert.equal(await balanceOf(batchId), 97)
    assert.equal(await balanceOf(secondBatchId), 40)

    // The settlement is a movement with the count's reason, not a silent write.
    const movements = await appSql<{ type: string; qty_delta: number; reason: string }>(
      `SELECT type, qty_delta::float8 AS qty_delta, reason FROM movements
        WHERE batch_id = $1 AND type = 'adjustment'`,
      [batchId],
    )
    assert.equal(movements.length, 1)
    assert.equal(movements[0]!.qty_delta, -3)
    assert.match(movements[0]!.reason, /جرد فعلي/)
    assert.match(movements[0]!.reason, /جرد نصف الشهر/)

    // The audit trail says who counted, when, and what changed.
    const audit = await appSql<{ action: string; after_json: Record<string, unknown> }>(
      `SELECT action, after_json FROM audit_log
        WHERE entity = 'stock_count' AND entity_id = $1 ORDER BY id`,
      [countId],
    )
    const actions = audit.map((row) => row.action)
    assert.deepEqual(actions, ['stock_count.opened', 'stock_count.counted', 'stock_count.closed'])
    const closedRow = audit.at(-1)!
    assert.equal(closedRow.after_json.differences, 1)
    assert.equal(closedRow.after_json.settled, 1)
    assert.equal(closedRow.after_json.netQty, -3)
  })

  test('a chamber that moved while the count was open blocks the close until refreshed', async () => {
    const opened = (await openCount()).json() as { count: { id: string } }
    const countId = opened.count.id
    const counted = await countLine(countId, batchId, 95)
    assert.equal(counted.statusCode, 200, counted.body)

    // A dispatch lands after the counter wrote his number down.
    const adjust = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/adjustment',
      headers: authHeader(adminToken),
      payload: { batchId, qtyDelta: -10, reason: 'تسوية أثناء الجرد', movementDate: today() },
    })
    assert.equal(adjust.statusCode, 201, adjust.body)

    const blocked = await closeCount(countId)
    assert.equal(blocked.statusCode, 409)
    assert.equal((blocked.json() as { error: { code: string } }).error.code, 'COUNT_STALE')

    // Refresh takes the new book, then the close settles against it.
    const refreshed = await app.inject({
      method: 'POST',
      url: `/api/v1/counts/${countId}/refresh`,
      headers: authHeader(adminToken),
    })
    assert.equal(refreshed.statusCode, 200, refreshed.body)
    const lines = (refreshed.json() as { lines: { batchId: string; bookQty: number; stale: boolean }[] }).lines
    assert.equal(lines.find((line) => line.batchId === batchId)!.bookQty, 90)
    assert.equal(lines.every((line) => !line.stale), true)

    const closed = await closeCount(countId)
    assert.equal(closed.statusCode, 200, closed.body)
    // Counted 95 against a book of 90: five cartons more than the book.
    assert.equal(await balanceOf(batchId), 95)
  })

  test('closing twice is refused and writes nothing a second time', async () => {
    const opened = (await openCount()).json() as { count: { id: string } }
    const countId = opened.count.id
    await countLine(countId, batchId, 99)
    assert.equal((await closeCount(countId)).statusCode, 200)

    const again = await closeCount(countId)
    assert.equal(again.statusCode, 409)
    assert.equal((again.json() as { error: { code: string } }).error.code, 'COUNT_CLOSED')

    const settled = await appSql<{ n: number }>(
      `SELECT count(*)::int AS n FROM movements WHERE batch_id = $1 AND type = 'adjustment'`,
      [batchId],
    )
    assert.equal(settled[0]!.n, 1)
  })

  test('a line counted equal to the book writes no movement', async () => {
    const opened = (await openCount()).json() as { count: { id: string } }
    const countId = opened.count.id
    await countLine(countId, batchId, 100)
    await countLine(countId, secondBatchId, 40)
    const closed = await closeCount(countId)
    assert.equal(closed.statusCode, 200, closed.body)
    assert.equal((closed.json() as { settled: number }).settled, 0)
    assert.equal(await balanceOf(batchId), 100)
  })
})

describe('two closes at once', () => {
  test('post the difference once, and the second one is refused', async () => {
    const opened = await openCount()
    assert.equal(opened.statusCode, 201, opened.body)
    const countId = (opened.json() as { count: { id: string } }).count.id
    const counted = await countLine(countId, batchId, 95)
    assert.equal(counted.statusCode, 200, counted.body)

    // Both closes read the same draft and both see a difference of -5. Before the
    // close was one transaction, each of them posted its own adjustment and the
    // ledger lost ten cartons instead of five; the second only learned the count
    // was closed after the stock had already moved.
    const [first, second] = await Promise.all([closeCount(countId), closeCount(countId)])
    const codes = [first.statusCode, second.statusCode].sort()
    assert.deepEqual(codes, [200, 409], `${first.body} / ${second.body}`)

    const adjustments = await appSql<{ qty: string }>(
      `SELECT qty::text AS qty FROM movements WHERE batch_id = $1 AND type = 'adjustment'`,
      [batchId],
    )
    assert.equal(adjustments.length, 1, 'the difference is in the ledger once')
    assert.equal(Number(adjustments[0]!.qty), 5)
    assert.equal(await balanceOf(batchId), 95)
  })
})

describe('the count list and a cancelled draft', () => {
  test('lists counts with their totals and their difference count', async () => {
    const opened = (await openCount()).json() as { count: { id: string } }
    await countLine(opened.count.id, batchId, 90)

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/counts?status=draft',
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200)
    const body = response.json() as {
      data: { id: string; lines: number; counted: number; differences: number }[]
      page: { total: number }
    }
    assert.equal(body.page.total, 1)
    assert.equal(body.data[0]!.lines, 2)
    assert.equal(body.data[0]!.counted, 1)
    assert.equal(body.data[0]!.differences, 1)
  })

  test('a draft can be cancelled; a closed count cannot', async () => {
    const opened = (await openCount()).json() as { count: { id: string } }
    const countId = opened.count.id

    const cancelled = await app.inject({
      method: 'DELETE',
      url: `/api/v1/counts/${countId}`,
      headers: authHeader(adminToken),
    })
    assert.equal(cancelled.statusCode, 204)

    const gone = await app.inject({
      method: 'GET',
      url: `/api/v1/counts/${countId}`,
      headers: authHeader(adminToken),
    })
    assert.equal(gone.statusCode, 404)

    // A closed one stays.
    const second = (await openCount()).json() as { count: { id: string } }
    await countLine(second.count.id, batchId, 100)
    assert.equal((await closeCount(second.count.id)).statusCode, 200)
    const refused = await app.inject({
      method: 'DELETE',
      url: `/api/v1/counts/${second.count.id}`,
      headers: authHeader(adminToken),
    })
    assert.equal(refused.statusCode, 409)
  })

  test('the blank sheet carries the count\'s own lines, in its order, and no balance', async () => {
    const opened = await openCount()
    const detail = opened.json()
    const sheet = await app.inject({
      method: 'GET',
      url: `/api/v1/counts/sheet?warehouseId=${warehouseId}`,
      headers: authHeader(adminToken),
    })
    assert.equal(sheet.statusCode, 200)
    const body = sheet.json()
    assert.equal(body.warehouse.code, 'CH-1')
    assert.equal(body.warehouse.nameAr, 'عنبر 1')
    assert.deepEqual(
      body.lines.map((line: { batchId: string }) => line.batchId),
      detail.lines.map((line: { batchId: string }) => line.batchId),
      'the paper must line up with the screen, line for line',
    )
    // Blind on purpose: no book quantity, and none of it reaches the browser.
    const payload = JSON.stringify(body)
    assert.equal(payload.includes('bookQty'), false)
    assert.equal(payload.includes('countedQty'), false)
    assert.equal(payload.includes('qty'), false)
  })

  test('a sheet for a chamber the actor does not hold answers 404', async () => {
    const keeper = await createUser({ username: 'store1', role: 'storekeeper' })
    await appSql('INSERT INTO user_warehouses (user_id, warehouse_id) VALUES ($1, $2)', [
      keeper.id,
      otherWarehouseId,
    ])
    const session = await loginAs(app, 'store1')
    const refused = await app.inject({
      method: 'GET',
      url: `/api/v1/counts/sheet?warehouseId=${warehouseId}`,
      headers: authHeader(session.accessToken),
    })
    assert.equal(refused.statusCode, 404)
    const own = await app.inject({
      method: 'GET',
      url: `/api/v1/counts/sheet?warehouseId=${otherWarehouseId}`,
      headers: authHeader(session.accessToken),
    })
    assert.equal(own.statusCode, 200)
    assert.equal(own.json().lines.length, 0, 'a chamber with no batches has an empty sheet, not an error')
  })

  test('a storekeeper runs the count of his own chamber, end to end', async () => {
    const keeper = await createUser({ username: 'store1', role: 'storekeeper' })
    await appSql('INSERT INTO user_warehouses (user_id, warehouse_id) VALUES ($1, $2)', [keeper.id, warehouseId])
    const session = await loginAs(app, 'store1')

    const opened = await app.inject({
      method: 'POST',
      url: '/api/v1/counts',
      headers: authHeader(session.accessToken),
      payload: { warehouseId },
    })
    assert.equal(opened.statusCode, 201)
    const countId = opened.json().count.id

    const counted = await app.inject({
      method: 'PATCH',
      url: `/api/v1/counts/${countId}/lines/${batchId}`,
      headers: authHeader(session.accessToken),
      payload: { countedQty: 100 },
    })
    assert.equal(counted.statusCode, 200)

    const refreshed = await app.inject({
      method: 'POST',
      url: `/api/v1/counts/${countId}/refresh`,
      headers: authHeader(session.accessToken),
    })
    assert.equal(refreshed.statusCode, 200)

    const closed = await app.inject({
      method: 'POST',
      url: `/api/v1/counts/${countId}/close`,
      headers: authHeader(session.accessToken),
      payload: {},
    })
    assert.equal(closed.statusCode, 200)
    assert.equal(closed.json().count.status, 'closed')
  })

  test("a storekeeper cannot open a count in a chamber he does not hold", async () => {
    const keeper = await createUser({ username: 'store1', role: 'storekeeper' })
    await appSql('INSERT INTO user_warehouses (user_id, warehouse_id) VALUES ($1, $2)', [
      keeper.id,
      otherWarehouseId,
    ])
    const session = await loginAs(app, 'store1')

    // A write in another chamber is the dispatch path's refusal: 403.
    const opened = await app.inject({
      method: 'POST',
      url: '/api/v1/counts',
      headers: authHeader(session.accessToken),
      payload: { warehouseId },
    })
    assert.equal(opened.statusCode, 403)

    // And another chamber's count, by id, is a 404: he has no business knowing
    // it exists, the same answer an unknown id gets.
    const admin = await openCount()
    const adminCountId = admin.json().count.id
    const peek = await app.inject({
      method: 'GET',
      url: `/api/v1/counts/${adminCountId}`,
      headers: authHeader(session.accessToken),
    })
    assert.equal(peek.statusCode, 404)
    for (const [method, url, payload] of [
      ['PATCH', `/api/v1/counts/${adminCountId}/lines/${batchId}`, { countedQty: 5 }],
      ['POST', `/api/v1/counts/${adminCountId}/refresh`, undefined],
      ['POST', `/api/v1/counts/${adminCountId}/close`, {}],
      ['DELETE', `/api/v1/counts/${adminCountId}`, undefined],
    ] as const) {
      const refused = await app.inject({
        method,
        url,
        headers: authHeader(session.accessToken),
        ...(payload === undefined ? {} : { payload }),
      })
      assert.equal(refused.statusCode, 404, `${method} ${url} must not reach another chamber's count`)
    }
  })
})

function today(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`
}
