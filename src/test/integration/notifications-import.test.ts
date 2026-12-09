/**
 * The bell's import sources: a run that came back with refused rows, a run whose
 * reconciliation did not pass, and a chamber holding stock with no opening count.
 *
 * All three are read from the import's own rows, so the bell and the import screen
 * cannot disagree, and each notice carries the link that lands on the thing.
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
let adminId: string
let warehouseId: string
let itemId: string

type BellItem = {
  key: string
  source: string
  severity: string
  warehouseId: string
  runId?: string | null
  fileName?: string | null
  rejectedRows?: number | null
  reconcileFailed?: number | null
  batches?: number | null
  href: string
}

async function bell(): Promise<BellItem[]> {
  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/notifications',
    headers: authHeader(adminToken),
  })
  assert.equal(response.statusCode, 200, response.body.slice(0, 200))
  return (response.json() as { items: BellItem[] }).items
}

async function insertRun(input: {
  status?: string
  rejectedBatches?: number
  rejectedMovements?: number
  failedChecks?: number
}): Promise<string> {
  const summary = {
    counts: {
      items: 1,
      chamberRows: 1,
      movementRows: 1,
      validMovements: 1,
      rejectedMovements: input.rejectedMovements ?? 0,
      validBatches: 1,
      rejectedBatches: input.rejectedBatches ?? 0,
      distinctPermits: 0,
      distinctDestinations: 0,
      distinctStorekeepers: 0,
    },
  }
  const reconciliation = {
    ranAt: new Date().toISOString(),
    passed: 0,
    failed: input.failedChecks ?? 0,
    checks: [],
  }
  const rows = await appSql<{ id: string }>(
    `INSERT INTO import_runs (token, file_name, file_sha256, byte_size, status, created_by, expires_at, summary, reconciliation)
     VALUES (gen_random_uuid(), 'كشف تجريبي.xlsx', repeat('a', 64), 184320, $1, $2, now() + interval '1 day', $3::jsonb, $4::jsonb)
     RETURNING id`,
    [input.status ?? 'preview', adminId, JSON.stringify(summary), JSON.stringify(reconciliation)],
  )
  return rows[0]!.id
}

/** One batch with a balance: the stock a chamber holds. */
async function seedStock(qty: number): Promise<void> {
  const rows = await appSql<{ id: string }>(
    `INSERT INTO batches (warehouse_id, item_id, production_date, expiry_date, shelf_life_months_at_creation, created_by)
     VALUES ($1, $2, CURRENT_DATE - 30, CURRENT_DATE + 300, 12, $3) RETURNING id`,
    [warehouseId, itemId, adminId],
  )
  await appSql(`INSERT INTO batch_balances (batch_id, qty_on_hand) VALUES ($1, $2)`, [rows[0]!.id, qty])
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
  warehouseId = (await createWarehouse({ code: 'CH-1', nameAr: 'عنبر ١' })).id
  const category = await createCategory()
  itemId = (await createItem({ code: 'IMP-01', categoryId: category.id, effectiveFrom: '2025-01-01' })).id
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

describe('the bell and the import', () => {
  test('a run with refused rows rings, names the file and links to the run', async () => {
    const runId = await insertRun({ rejectedBatches: 2, rejectedMovements: 1 })

    const items = await bell()
    const notice = items.find((item) => item.source === 'import_rejected')

    assert.ok(notice, 'the refused rows are a notice')
    assert.equal(notice.key, `import_rejected:${runId}`)
    assert.equal(notice.severity, 'warning')
    assert.equal(notice.fileName, 'كشف تجريبي.xlsx')
    assert.equal(notice.rejectedRows, 3)
    assert.equal(notice.href, `/?tab=import&run=${runId}`)
  })

  test('a reconciliation that did not pass is critical, not a warning', async () => {
    const runId = await insertRun({ failedChecks: 2 })

    const items = await bell()
    const notice = items.find((item) => item.source === 'reconciliation_difference')

    assert.ok(notice)
    assert.equal(notice.severity, 'critical')
    assert.equal(notice.reconcileFailed, 2)
    assert.equal(notice.href, `/?tab=import&run=${runId}`)
  })

  test('a run that was undone says nothing', async () => {
    await insertRun({ status: 'undone', rejectedBatches: 5, failedChecks: 1 })

    const items = await bell()
    assert.equal(items.filter((item) => item.source.startsWith('import_') || item.source === 'reconciliation_difference').length, 0)
  })

  test('a chamber holding stock with no opening count is a notice, and posting the count silences it', async () => {
    await seedStock(40)

    const before = (await bell()).find((item) => item.source === 'opening_missing')
    assert.ok(before, 'stock with no counted origin is a notice')
    assert.equal(before.severity, 'info')
    assert.equal(before.batches, 1)
    assert.equal(before.href, `/?tab=import&chamber=${warehouseId}`)

    await appSql(
      `INSERT INTO opening_counts (warehouse_id, count_date, counted_by, created_by)
       VALUES ($1, CURRENT_DATE, 'لجنة الجرد', $2)`,
      [warehouseId, adminId],
    )

    const after = (await bell()).find((item) => item.source === 'opening_missing')
    assert.equal(after, undefined, 'a posted opening count closes the notice')
  })

  test('every notice carries a link to the screen it is about', async () => {
    await insertRun({ rejectedBatches: 1 })
    await seedStock(10)

    const items = await bell()
    assert.ok(items.length >= 2)
    for (const item of items) {
      assert.match(item.href, /^\/(\?tab=[a-z]+)?/, `${item.source} has a link`)
      assert.match(item.href, /tab=/)
    }
  })
})
