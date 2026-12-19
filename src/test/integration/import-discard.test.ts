/**
 * حذف an import attempt that wrote nothing.
 *
 * The owner's early uploads came back with errors and stayed in the list. A
 * preview writes only its own staging rows, so the attempt can go: the record,
 * the rows read from the file, and nothing else. A run that committed keeps its
 * record and keeps the تراجع action; these tests hold that line.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import ExcelJS from 'exceljs'
import { appSql, closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse, seedBatch } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'
import { preview } from '../../modules/import/service.js'
import { discardRun } from '../../modules/import/discard.js'

const ITEM = 'كبده ناشونال'

/** A workbook shaped like the owner's, with one item, one chamber and one
 *  movement row. Nothing here is taken from the real file. */
async function buildWorkbook(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook()

  const items = workbook.addWorksheet('قاعدة البيانات')
  items.addRow(['م', 'اسم الصنف', 'الفئة', 'مدة الصلاحية (أشهر)', 'الوحدة'])
  items.addRow([1, ITEM, 'لحم', 12, 'كرتون'])

  const chamber = workbook.addWorksheet('عنبر 1')
  chamber.addRow(['كشف جرد', '', 'تاريخ الجرد الأساسي', new Date('2026-01-01')])
  chamber.addRow(['م', 'الصنف', 'تاريخ الانتاج', 'تاريخ الانتهاء', 'الكراتين الأصلي', 'الكراتين الحالي', 'البالتات'])
  chamber.addRow([1, ITEM, new Date('2026-01-01'), new Date('2027-01-01'), 100, null, 5])

  const movements = workbook.addWorksheet('سجل الحركات')
  movements.addRow(['سجل حركات المخزون'])
  movements.addRow([
    'م', 'اذن عبور', 'رقم الإذن', 'تاريخ الحركة', 'نوع الحركة', 'رقم العنبر',
    'الصنف', 'تاريخ الانتاج', 'الكمية (كراتين)', 'الجهة المنصرف اليها', 'اسم المستلم', 'أمين المخزن',
  ])
  movements.addRow([1, 700, 12, new Date('2026-06-01'), 'صادر', 'عنبر 1', ITEM, new Date('2026-01-01'), 10, 'الشاهين', 'بيومي', 'محمد شوقي'])

  return Buffer.from(await workbook.xlsx.writeBuffer())
}

let adminId: string
let batchId: string

function actor() {
  return { userId: adminId, role: 'admin' as const }
}

async function previewOnce(): Promise<string> {
  const result = await preview({ fileName: 'synthetic.xlsx', buffer: await buildWorkbook(), actor: actor() })
  return result.runId
}

async function ledgerCounts() {
  const rows = await appSql<{ movements: string; batches: string; items: string; permits: string }>(
    `SELECT (SELECT count(*)::text FROM movements) AS movements,
            (SELECT count(*)::text FROM batches) AS batches,
            (SELECT count(*)::text FROM items) AS items,
            (SELECT count(*)::text FROM permits) AS permits`,
  )
  return rows[0]!
}

before(async () => {
  await ensureSchema()
})

beforeEach(async () => {
  await resetDatabase()
  const admin = await createUser({ username: 'admin1', role: 'admin' })
  adminId = admin.id
  const chamber = await createWarehouse({ code: 'CH01', nameAr: 'عنبر 1' })
  // A batch to hang the guard test's movement on: a preview never creates one,
  // which is the whole point of the discard.
  const category = await createCategory()
  const item = await createItem({ code: 'DSC-01', categoryId: category.id, effectiveFrom: '2025-01-01' })
  batchId = (
    await seedBatch({
      warehouseId: chamber.id,
      itemId: item.id,
      productionDate: '2026-11-01',
      qty: 10,
      actorUserId: adminId,
    })
  ).id
})

after(async () => {
  await closeTestPools()
  await closePool()
})

describe('discarding an import attempt', () => {
  test('a preview leaves with its staged rows, and the ledger never moved', async () => {
    const runId = await previewOnce()
    const stagedBefore = await appSql<{ n: string }>(`SELECT count(*)::text AS n FROM stg_movement WHERE run_id = $1`, [runId])
    assert.ok(Number(stagedBefore[0]!.n) > 0, 'the preview staged its rows')
    const before = await ledgerCounts()

    const result = await discardRun(runId, actor())

    assert.equal(result.runId, runId)
    assert.equal(result.fileName, 'synthetic.xlsx')
    assert.ok(result.removedStagingRows > 0)

    const run = await appSql(`SELECT id FROM import_runs WHERE id = $1`, [runId])
    assert.equal(run.length, 0, 'the record is gone from the list')
    const staged = await appSql<{ n: string }>(`SELECT count(*)::text AS n FROM stg_movement WHERE run_id = $1`, [runId])
    assert.equal(staged[0]!.n, '0', 'its staged rows went with it')
    assert.deepEqual(await ledgerCounts(), before, 'no movement, batch, item or permit was touched')

    const audit = await appSql<{ n: string }>(
      `SELECT count(*)::text AS n FROM audit_log WHERE action = 'import.discarded' AND entity_id = $1`,
      [runId],
    )
    assert.equal(audit[0]!.n, '1', 'the removal is in the audit log')
  })

  test('a committed run is refused and keeps its record', async () => {
    const runId = await previewOnce()
    await appSql(`UPDATE import_runs SET status = 'committed', committed_at = now() WHERE id = $1`, [runId])

    await assert.rejects(() => discardRun(runId, actor()), (error: unknown) => {
      assert.match(String(error), /IMPORT_ALREADY_COMMITTED|wrote data/)
      return true
    })

    const run = await appSql(`SELECT id FROM import_runs WHERE id = $1`, [runId])
    assert.equal(run.length, 1, 'the record of a real import stays')
  })

  test('an undone run can be removed from the list', async () => {
    // The owner asked to clear old attempts out of the history so he could start
    // over (2026-12-19): an undone run wrote nothing that is still there, and the
    // undo itself stays in the audit log.
    const runId = await previewOnce()
    await appSql(`UPDATE import_runs SET status = 'undone', undone_at = now() WHERE id = $1`, [runId])

    const result = await discardRun(runId, actor())
    assert.equal(result.runId, runId)

    const run = await appSql(`SELECT id FROM import_runs WHERE id = $1`, [runId])
    assert.equal(run.length, 0, 'the undone run is gone from the list')
  })

  test('a run that owns a ledger row is refused even when it says preview', async () => {
    const runId = await previewOnce()
    // The guard behind the status check: one tagged movement is enough to stop
    // the delete, so a mislabelled run can never take stock history with it.
    await appSql(
      `INSERT INTO movements (batch_id, type, qty, qty_delta, movement_date, storekeeper_user_id, import_run_id)
       VALUES ($3, 'inflow', 1, 1, '2026-06-01', $2, $1)`,
      [runId, adminId, batchId],
    )

    await assert.rejects(() => discardRun(runId, actor()), (error: unknown) => {
      assert.match(String(error), /IMPORT_HAS_DATA|not a harmless preview/)
      return true
    })
  })

  test('an unknown run is a 404', async () => {
    await assert.rejects(() => discardRun('00000000-0000-4000-8000-000000000000', actor()), (error: unknown) => {
      assert.match(String(error), /not found|NOT_FOUND/i)
      return true
    })
  })
})
