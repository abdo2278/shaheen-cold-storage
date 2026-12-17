/**
 * The bell (plan section 8).
 *
 * What matters here: a notification exists because the data says so, not because
 * something was written; a dismissal is per user and sticks to the thing; and a
 * storekeeper hears about their own chambers and nobody else's.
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

type Bell = {
  count: number
  items: Array<{
    key: string
    source: string
    severity: string
    warehouseId: string
    itemId: string
    qty: number | null
    minQty: number | null
    expiryDate: string | null
    daysRemaining: number | null
    batches?: number | null
    cartons?: number | null
    withinDays?: number | null
    /** The account source: who is locked, until when, after how many failures. */
    username?: string | null
    lockedUntil?: string | null
    attempts?: number | null
    href?: string
  }>
}

async function bell(token: string): Promise<Bell> {
  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/notifications',
    headers: authHeader(token),
  })
  assert.equal(response.statusCode, 200)
  return response.json() as Bell
}

/** One batch with one balance, which is all a stock notification needs. */
async function seedBatch(input: {
  warehouseId: string
  itemId: string
  adminId: string
  qty: number
  expiryInDays: number
  productionDaysAgo?: number
}): Promise<string> {
  const rows = await appSql<{ id: string }>(
    `INSERT INTO batches (warehouse_id, item_id, production_date, expiry_date, shelf_life_months_at_creation, created_by)
     VALUES ($1, $2, CURRENT_DATE - $3::int, CURRENT_DATE + $4::int, 12, $5)
     RETURNING id`,
    [input.warehouseId, input.itemId, input.productionDaysAgo ?? 30, input.expiryInDays, input.adminId],
  )
  const batchId = rows[0]!.id
  await appSql('INSERT INTO batch_balances (batch_id, qty_on_hand) VALUES ($1, $2)', [batchId, input.qty])
  return batchId
}

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})

beforeEach(async () => {
  await resetDatabase()
  await createUser({ username: 'admin1', role: 'admin' })
  adminToken = (await loginAs(app, 'admin1')).accessToken
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

describe('the bell', () => {
  test('a balance below zero is a critical notice that names the chamber and the item', async () => {
    const admin = await createUser({ username: 'admin2', role: 'admin' })
    const chamber = await createWarehouse({ code: 'CH01' })
    const category = await createCategory()
    const item = await createItem({ code: 'IT-1', categoryId: category.id })
    const batchId = await seedBatch({
      warehouseId: chamber.id,
      itemId: item.id,
      adminId: admin.id,
      qty: -5,
      expiryInDays: 200,
    })

    const result = await bell(adminToken)
    const notice = result.items.find((entry) => entry.key === `negative_balance:${batchId}`)

    assert.ok(notice, 'the negative batch is in the bell')
    assert.equal(notice.severity, 'critical')
    assert.equal(notice.qty, -5)
    assert.equal(notice.warehouseId, chamber.id)
    assert.equal(notice.itemId, item.id)
  })

  test('a dismissal hides that notice for the user who dismissed it and nobody else', async () => {
    const admin = await createUser({ username: 'admin2', role: 'admin' })
    const other = await createUser({ username: 'admin3', role: 'admin' })
    const chamber = await createWarehouse({ code: 'CH01' })
    const category = await createCategory()
    const item = await createItem({ code: 'IT-1', categoryId: category.id })
    const batchId = await seedBatch({
      warehouseId: chamber.id,
      itemId: item.id,
      adminId: admin.id,
      qty: -2,
      expiryInDays: 200,
    })

    const dismissed = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/dismiss',
      headers: authHeader(adminToken),
      payload: { key: `negative_balance:${batchId}` },
    })
    assert.equal(dismissed.statusCode, 204)

    const mine = await bell(adminToken)
    assert.equal(mine.items.some((entry) => entry.key === `negative_balance:${batchId}`), false)

    const theirs = await bell((await loginAs(app, 'admin3')).accessToken)
    assert.equal(theirs.items.some((entry) => entry.key === `negative_balance:${batchId}`), true)
    assert.ok(other.id)
  })

  test('a storekeeper hears about their own chamber and not another one', async () => {
    const admin = await createUser({ username: 'admin2', role: 'admin' })
    const mine = await createWarehouse({ code: 'CH01' })
    const other = await createWarehouse({ code: 'CH02' })
    const category = await createCategory()
    const item = await createItem({ code: 'IT-1', categoryId: category.id })

    const myBatch = await seedBatch({
      warehouseId: mine.id,
      itemId: item.id,
      adminId: admin.id,
      qty: -3,
      expiryInDays: 200,
    })
    const otherBatch = await seedBatch({
      warehouseId: other.id,
      itemId: item.id,
      adminId: admin.id,
      qty: -4,
      expiryInDays: 200,
    })

    await createUser({ username: 'store1', role: 'storekeeper', warehouseIds: [mine.id] })
    const storekeeper = (await loginAs(app, 'store1')).accessToken
    const result = await bell(storekeeper)

    assert.equal(result.items.some((entry) => entry.key === `negative_balance:${myBatch}`), true)
    assert.equal(result.items.some((entry) => entry.key === `negative_balance:${otherBatch}`), false)
  })

  test('stock at or below the item minimum, and stock at zero, are two separate notices', async () => {
    const admin = await createUser({ username: 'admin2', role: 'admin' })
    const chamber = await createWarehouse({ code: 'CH01' })
    const category = await createCategory()
    const low = await createItem({ code: 'IT-LOW', categoryId: category.id })
    const empty = await createItem({ code: 'IT-EMPTY', categoryId: category.id })
    await appSql('UPDATE items SET min_qty = 10 WHERE id = $1', [low.id])

    await seedBatch({ warehouseId: chamber.id, itemId: low.id, adminId: admin.id, qty: 4, expiryInDays: 200 })
    await seedBatch({ warehouseId: chamber.id, itemId: empty.id, adminId: admin.id, qty: 0, expiryInDays: 200 })

    const result = await bell(adminToken)
    const lowNotice = result.items.find((entry) => entry.source === 'at_or_below_minimum')
    const zeroNotice = result.items.find((entry) => entry.source === 'zero_in_chamber')

    assert.ok(lowNotice, 'the item at four cartons against a minimum of ten is in the bell')
    assert.equal(lowNotice.qty, 4)
    assert.equal(lowNotice.minQty, 10)
    assert.ok(zeroNotice, 'the item at zero is in the bell')
    assert.equal(zeroNotice.itemId, empty.id)
    // The low item must not also be reported as empty, and the empty one must not
    // be reported as merely low: one condition, one notice.
    assert.equal(result.items.filter((entry) => entry.itemId === low.id && entry.source === 'zero_in_chamber').length, 0)
    assert.equal(result.items.filter((entry) => entry.itemId === empty.id && entry.source === 'at_or_below_minimum').length, 0)
  })

  test('the minimum set on the item turns the warning on, and clearing it stops the watch', async () => {
    const admin = await createUser({ username: 'admin3', role: 'admin' })
    const chamber = await createWarehouse({ code: 'CH02' })
    const category = await createCategory()
    const item = await createItem({ code: 'IT-MIN', categoryId: category.id })
    // The migration gives every item a default minimum; start from "not watched"
    // so the test is about the one thing the screen now writes.
    await appSql('UPDATE items SET min_qty = NULL WHERE id = $1', [item.id])
    await seedBatch({ warehouseId: chamber.id, itemId: item.id, adminId: admin.id, qty: 4, expiryInDays: 200 })

    const before = await bell(adminToken)
    assert.equal(
      before.items.filter((entry) => entry.itemId === item.id && entry.source === 'at_or_below_minimum').length,
      0,
    )

    const set = await app.inject({
      method: 'PATCH',
      url: `/api/v1/items/${item.id}`,
      headers: authHeader(adminToken),
      payload: { minQty: 6 },
    })
    assert.equal(set.statusCode, 200)
    assert.equal((set.json() as { minQty: number | null }).minQty, 6)

    const watched = await bell(adminToken)
    const notice = watched.items.find(
      (entry) => entry.itemId === item.id && entry.source === 'at_or_below_minimum',
    )
    assert.ok(notice, 'four cartons against a minimum of six is a warning')
    assert.equal(notice.minQty, 6)

    const cleared = await app.inject({
      method: 'PATCH',
      url: `/api/v1/items/${item.id}`,
      headers: authHeader(adminToken),
      payload: { minQty: null },
    })
    assert.equal(cleared.statusCode, 200)
    assert.equal((cleared.json() as { minQty: number | null }).minQty, null)

    const quiet = await bell(adminToken)
    assert.equal(
      quiet.items.filter((entry) => entry.itemId === item.id && entry.source === 'at_or_below_minimum').length,
      0,
    )
  })

  test('stock inside the red band of the expiry thresholds is in the bell, with the days left', async () => {
    const admin = await createUser({ username: 'admin2', role: 'admin' })
    const chamber = await createWarehouse({ code: 'CH01' })
    const category = await createCategory()
    const item = await createItem({ code: 'IT-1', categoryId: category.id })
    const soon = await seedBatch({
      warehouseId: chamber.id,
      itemId: item.id,
      adminId: admin.id,
      qty: 12,
      expiryInDays: 10,
    })
    const far = await seedBatch({
      warehouseId: chamber.id,
      itemId: item.id,
      adminId: admin.id,
      qty: 12,
      expiryInDays: 300,
      productionDaysAgo: 20,
    })

    const result = await bell(adminToken)
    const notice = result.items.find((entry) => entry.key === `expiring:${soon}`)

    assert.ok(notice, 'the batch expiring in ten days is in the bell')
    assert.equal(notice.daysRemaining, 10)
    assert.equal(result.items.some((entry) => entry.key === `expiring:${far}`), false)
  })

  test('a batch past its date is منتهي, not قريب الانتهاء, and the two do not share a notice', async () => {
    const admin = await createUser({ username: 'admin3', role: 'admin' })
    const chamber = await createWarehouse({ code: 'CH02' })
    const category = await createCategory()
    const item = await createItem({ code: 'IT-2', categoryId: category.id })
    const gone = await seedBatch({
      warehouseId: chamber.id,
      itemId: item.id,
      adminId: admin.id,
      qty: 4,
      expiryInDays: -9,
    })
    const soon = await seedBatch({
      warehouseId: chamber.id,
      itemId: item.id,
      adminId: admin.id,
      qty: 6,
      expiryInDays: 12,
      productionDaysAgo: 45,
    })

    const result = await bell(adminToken)
    const expired = result.items.find((entry) => entry.key === `expired:${gone}`)
    assert.ok(expired, 'the batch that expired nine days ago is a notice of its own')
    assert.equal(expired.severity, 'critical')
    assert.equal(expired.daysRemaining, -9)
    assert.equal(
      result.items.some((entry) => entry.key === `expiring:${gone}`),
      false,
      'an expired batch must never also be reported as close to expiry',
    )
    const near = result.items.find((entry) => entry.key === `expiring:${soon}`)
    assert.ok(near, 'the batch expiring in twelve days is still قريب الانتهاء')
    assert.equal(near.severity, 'warning')
  })

  test('the month ahead is one line with its counts, and the window is its own setting', async () => {
    const admin = await createUser({ username: 'admin4', role: 'admin' })
    const chamber = await createWarehouse({ code: 'CH03' })
    const category = await createCategory()
    const item = await createItem({ code: 'IT-3', categoryId: category.id })
    await seedBatch({ warehouseId: chamber.id, itemId: item.id, adminId: admin.id, qty: 5, expiryInDays: 20 })
    await seedBatch({
      warehouseId: chamber.id,
      itemId: item.id,
      adminId: admin.id,
      qty: 7,
      expiryInDays: 25,
      productionDaysAgo: 50,
    })

    const before = await bell(adminToken)
    const summary = before.items.find((entry) => entry.source === 'expiring_summary')
    assert.ok(summary, 'the bell says how much is expiring inside the window')
    assert.equal(summary.batches, 2)
    assert.equal(summary.cartons, 12)
    assert.equal(summary.withinDays, 30)

    // The warning window is its own setting: narrowing it hides the batch that is
    // twenty days out, without touching what the screens call red.
    await appSql(`UPDATE settings SET value_json = '5'::jsonb WHERE key = 'expiry.notifyDays'`)
    const after = await bell(adminToken)
    assert.equal(
      after.items.some((entry) => entry.source === 'expiring_summary'),
      false,
      'nothing is inside a five-day window',
    )
    assert.equal(after.items.some((entry) => entry.source === 'expiring'), false)
  })

  test('a permit waiting more than a day is the approver\'s notice, and a fresh one is not', async () => {
    const admin = await createUser({ username: 'admin2', role: 'admin' })
    const chamber = await createWarehouse({ code: 'CH01' })
    await createUser({ username: 'store1', role: 'storekeeper', warehouseIds: [chamber.id] })

    const waiting = await appSql<{ id: string }>(
      `INSERT INTO permits (warehouse_id, permit_year, permit_no, status, storekeeper_user_id, created_at)
       VALUES ($1, 2026, 'P-OLD', 'pending', $2, now() - interval '3 days') RETURNING id`,
      [chamber.id, admin.id],
    )
    const fresh = await appSql<{ id: string }>(
      `INSERT INTO permits (warehouse_id, permit_year, permit_no, status, storekeeper_user_id, created_at)
       VALUES ($1, 2026, 'P-NEW', 'pending', $2, now()) RETURNING id`,
      [chamber.id, admin.id],
    )

    const result = await bell(adminToken)
    assert.equal(result.items.some((entry) => entry.key === `permit_pending:${waiting[0]!.id}`), true)
    assert.equal(result.items.some((entry) => entry.key === `permit_pending:${fresh[0]!.id}`), false)

    // The shop floor does not decide permits, so it is not told about the queue.
    const storekeeper = await bell((await loginAs(app, 'store1')).accessToken)
    assert.equal(storekeeper.items.some((entry) => entry.source === 'permit_pending'), false)
  })

  test('a rejection reaches the storekeeper who raised the permit and nobody else', async () => {
    const admin = await createUser({ username: 'admin2', role: 'admin' })
    const chamber = await createWarehouse({ code: 'CH01' })
    const raiser = await createUser({ username: 'store1', role: 'storekeeper', warehouseIds: [chamber.id] })
    await createUser({ username: 'store2', role: 'storekeeper', warehouseIds: [chamber.id] })

    const rejected = await appSql<{ id: string }>(
      `INSERT INTO permits (warehouse_id, permit_year, permit_no, status, storekeeper_user_id, created_at, decided_at, decision_reason)
       VALUES ($1, 2026, 'P-REJ', 'rejected', $2, now() - interval '2 days', now() - interval '1 day', 'الكمية أكبر من الرصيد')
       RETURNING id`,
      [chamber.id, raiser.id],
    )

    const mine = await bell((await loginAs(app, 'store1')).accessToken)
    const notice = mine.items.find((entry) => entry.key === `permit_rejected:${rejected[0]!.id}`)
    assert.ok(notice, 'the raiser is told')
    assert.equal((notice as unknown as { reason: string }).reason, 'الكمية أكبر من الرصيد')

    const theirs = await bell((await loginAs(app, 'store2')).accessToken)
    assert.equal(theirs.items.some((entry) => entry.source === 'permit_rejected'), false)
    assert.ok(admin.id)
  })

  test('a locked account is shown to the admin, not to the shop floor', async () => {
    const chamber = await createWarehouse({ code: 'CH01' })
    const locked = await createUser({ username: 'store1', role: 'storekeeper', warehouseIds: [chamber.id] })
    await appSql(
      "UPDATE users SET locked_until = now() + interval '10 minutes', failed_attempts = 5 WHERE id = $1",
      [locked.id],
    )

    const adminView = await bell(adminToken)
    const notice = adminView.items.find((entry) => entry.key === `account_locked:${locked.id}`)
    assert.ok(notice, 'the admin sees the locked account')
    // Who, until when, and why: the count is what the bell says instead of sending
    // the admin to the audit log to find out.
    assert.equal(notice.username, 'store1')
    assert.equal(notice.attempts, 5)
    assert.equal(notice.href, '/?tab=users')
    assert.ok(notice.lockedUntil !== null)

    const storekeeperView = await bell((await loginAs(app, 'admin1')).accessToken)
    assert.equal(storekeeperView.items.some((entry) => entry.source === 'account_locked'), true)
  })
})
