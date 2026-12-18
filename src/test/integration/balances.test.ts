/**
 * A balance is the sum of its movements, whatever the sign.
 *
 * The owner's rule is that stock may go negative and the app shows it, so the
 * balance is never floored at zero. Two paths broke that: the import wrote
 * GREATEST(SUM(qty_delta), 0) and the negative-batch resolution did the same on
 * its update, so a batch whose history came to -4 read as 0. A batch with no
 * movements at all got no balance row either, which reads as a missing batch.
 *
 * These tests hold the balance to the ledger, hold the resolution to one posting
 * per batch, and run the one-off reconcile migration over rows that disagree.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { after, before, beforeEach, describe, test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { appSql, closeTestPools, ensureSchema, ownerSql, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse } from '../helpers/factories.js'
import { withTransaction } from '../../db/pool.js'
import { closePool } from '../../db/pool.js'
import { recomputeChamberBalances } from '../../modules/import/service.js'
import { resolveNegativeBatch } from '../../modules/import/opening.js'

let adminId: string
let warehouseId: string
let itemId: string

async function makeBatch(productionDate: string, movements: number[]): Promise<string> {
  const rows = await appSql<{ id: string }>(
    `INSERT INTO batches (warehouse_id, item_id, production_date, expiry_date, shelf_life_months_at_creation, created_by)
     VALUES ($1, $2, $3::date, ($3::date + interval '12 months')::date, 12, $4)
     RETURNING id`,
    [warehouseId, itemId, productionDate, adminId],
  )
  const batchId = rows[0]!.id
  for (const delta of movements) {
    await appSql(
      `INSERT INTO movements (batch_id, type, qty, qty_delta, movement_date, storekeeper_user_id, reason)
       VALUES ($1, $2, $3, $4, CURRENT_DATE, $5, 'test')`,
      [batchId, delta >= 0 ? 'inflow' : 'outflow', Math.abs(delta), delta, adminId],
    )
  }
  return batchId
}

async function balanceOf(batchId: string): Promise<number | null> {
  const rows = await appSql<{ qty: number }>(
    'SELECT qty_on_hand::float8 AS qty FROM batch_balances WHERE batch_id = $1',
    [batchId],
  )
  return rows[0] === undefined ? null : rows[0]!.qty
}

before(async () => {
  await ensureSchema()
})

beforeEach(async () => {
  await resetDatabase()
  const admin = await createUser({ username: 'admin1', role: 'admin' })
  adminId = admin.id
  warehouseId = (await createWarehouse({ code: 'CH01', nameAr: 'عنبر 1' })).id
  const category = await createCategory()
  itemId = (await createItem({ code: 'BEEF-01', categoryId: category.id, months: 12, effectiveFrom: '2025-01-01' })).id
})

after(async () => {
  await closeTestPools()
  await closePool()
})

describe('the balance follows the ledger', () => {
  test('a batch whose history comes to a negative number keeps the negative', async () => {
    const batchId = await makeBatch('2026-01-01', [10, -14])
    await withTransaction((tx) => recomputeChamberBalances(tx, warehouseId))
    assert.equal(await balanceOf(batchId), -4, 'the shortage is the number, not zero')
  })

  test('a batch with no movements at all still gets a balance row', async () => {
    const batchId = await makeBatch('2026-02-01', [])
    await withTransaction((tx) => recomputeChamberBalances(tx, warehouseId))
    assert.equal(await balanceOf(batchId), 0, 'a zero-crate batch is not a missing batch')
  })

  test('a balance that had drifted is put back to the sum', async () => {
    const batchId = await makeBatch('2026-03-01', [7])
    await appSql('INSERT INTO batch_balances (batch_id, qty_on_hand) VALUES ($1, 99)', [batchId])
    await withTransaction((tx) => recomputeChamberBalances(tx, warehouseId))
    assert.equal(await balanceOf(batchId), 7)
  })
})

describe('resolving a negative batch', () => {
  async function seedNegativeBatch(): Promise<{ runId: string; batchId: string }> {
    const batchId = await makeBatch('2026-04-01', [5, -9])
    await appSql('INSERT INTO batch_balances (batch_id, qty_on_hand) VALUES ($1, 0)', [batchId])

    const run = await appSql<{ id: string }>(
      `INSERT INTO import_runs (token, file_name, file_sha256, byte_size, status, created_by, expires_at)
       VALUES ($1, 'book.xlsx', 'deadbeef', 10, 'committed', $2, now() + interval '1 day')
       RETURNING id`,
      [randomUUID(), adminId],
    )
    const runId = run[0]!.id
    await appSql(
      `INSERT INTO batch_resolutions (run_id, batch_id, excel_qty, ledger_qty, resolution)
       VALUES ($1, $2, 0, -4, 'pending')`,
      [runId, batchId],
    )
    return { runId, batchId }
  }

  const actor = () => ({
    userId: adminId,
    role: 'admin' as const,
    requestId: 'req_test',
    deviceId: 'test',
  })

  test('posts one adjustment, and the balance equals the target even when it is negative', async () => {
    const { runId, batchId } = await seedNegativeBatch()
    const result = await resolveNegativeBatch({
      runId,
      batchId,
      resolution: 'counted',
      targetQty: -2,
      reason: 'الجرد الفعلي',
      actor: actor(),
    })
    assert.ok(result.movementId !== null)
    assert.equal(await balanceOf(batchId), -2, 'a negative target is a negative balance, not zero')

    const movements = await appSql<{ qty_delta: number }>(
      'SELECT qty_delta::float8 AS qty_delta FROM movements WHERE batch_id = $1',
      [batchId],
    )
    const sum = movements.reduce((total, row) => total + row.qty_delta, 0)
    assert.equal(sum, -2, 'the ledger agrees with the balance')
  })

  test('a second call is refused, so the difference is never posted twice', async () => {
    const { runId, batchId } = await seedNegativeBatch()
    await resolveNegativeBatch({
      runId,
      batchId,
      resolution: 'counted',
      targetQty: 0,
      reason: 'الجرد الفعلي',
      actor: actor(),
    })

    await assert.rejects(
      () =>
        resolveNegativeBatch({
          runId,
          batchId,
          resolution: 'counted',
          targetQty: -4,
          reason: 'الجرد الفعلي',
          actor: actor(),
        }),
      /already been resolved/i,
    )

    const adjustments = await appSql<{ count: string }>(
      `SELECT count(*)::text AS count FROM movements WHERE batch_id = $1 AND type = 'adjustment'`,
      [batchId],
    )
    assert.equal(adjustments[0]!.count, '1', 'one decision, one movement')
  })
})

describe('the one-off reconcile migration', () => {
  test('puts every balance back to its ledger, including the missing rows', async () => {
    const drifted = await makeBatch('2026-05-01', [3])
    await appSql('INSERT INTO batch_balances (batch_id, qty_on_hand) VALUES ($1, 40)', [drifted])
    const floored = await makeBatch('2026-06-01', [2, -6])
    await appSql('INSERT INTO batch_balances (batch_id, qty_on_hand) VALUES ($1, 0)', [floored])
    const missing = await makeBatch('2026-07-01', [])

    // The migration as it ships, run the way the migration runner runs it.
    const sql = readFileSync(resolve(process.cwd(), 'src/db/migrations/102_reconcile_balances.sql'), 'utf8')
    await ownerSql(sql)

    assert.equal(await balanceOf(drifted), 3)
    assert.equal(await balanceOf(floored), -4)
    assert.equal(await balanceOf(missing), 0)

    // The repair is not one-way: every row it touched is in the backup table with
    // the number it held before and the number it was set to.
    const backup = await appSql<{
      batch_id: string
      warehouse_code: string
      old_qty: number | null
      new_qty: number
      action: string
    }>(
      `SELECT batch_id, warehouse_code, old_qty::float8 AS old_qty, new_qty::float8 AS new_qty, action
         FROM batch_balance_reconcile_backup
        WHERE batch_id = ANY($1::uuid[])`,
      [[drifted, floored, missing]],
    )
    const byBatch = new Map(backup.map((row) => [row.batch_id, row]))

    assert.deepEqual(
      { old: byBatch.get(drifted)!.old_qty, next: byBatch.get(drifted)!.new_qty, action: byBatch.get(drifted)!.action },
      { old: 40, next: 3, action: 'updated' },
    )
    assert.deepEqual(
      { old: byBatch.get(floored)!.old_qty, next: byBatch.get(floored)!.new_qty, action: byBatch.get(floored)!.action },
      { old: 0, next: -4, action: 'updated' },
    )
    assert.deepEqual(
      { old: byBatch.get(missing)!.old_qty, next: byBatch.get(missing)!.new_qty, action: byBatch.get(missing)!.action },
      { old: null, next: 0, action: 'inserted' },
    )
    assert.equal(byBatch.get(drifted)!.warehouse_code, 'CH01', 'the record names the chamber')
  })
})
