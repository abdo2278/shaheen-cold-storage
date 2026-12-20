/**
 * The Excel import (plan sections 11.2 to 11.5).
 *
 * The workbook here is built inside the test with exceljs. The owner's real
 * workbook is company data and never becomes a fixture: these tests carry the same
 * shapes the real one has (Arabic headers, a total row, a note merged across a
 * row, formula cells with no cached value) and none of its rows.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import ExcelJS from 'exceljs'
import { buildTestApp } from '../helpers/app.js'
import { appSql, closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createUser, createWarehouse } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'
import { cleanBatchRow, cleanMovementRow } from '../../modules/import/clean.js'
import { commit, preview } from '../../modules/import/service.js'
import { undoRun } from '../../modules/import/undo.js'
import { listRuns } from '../../modules/import/service.js'

const ITEM = 'كبده ناشونال'
const OTHER_ITEM = 'سيارا 1100'

/** A workbook shaped like the owner's, with two items, one chamber and three
 *  movement rows. Nothing here is taken from the real file. */
async function buildWorkbook(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook()

  const items = workbook.addWorksheet('قاعدة البيانات')
  items.addRow(['م', 'اسم الصنف', 'الفئة', 'مدة الصلاحية (أشهر)', 'الوحدة'])
  items.addRow([1, ITEM, 'لحم', 12, 'كرتون'])
  items.addRow([2, OTHER_ITEM, 'لحم', 12, 'كرتون'])

  const chamber = workbook.addWorksheet('عنبر 1')
  chamber.addRow(['كشف جرد', '', 'تاريخ الجرد الأساسي', new Date('2026-01-01')])
  chamber.addRow(['م', 'الصنف', 'تاريخ الانتاج', 'تاريخ الانتهاء', 'الكراتين الأصلي', 'الكراتين الحالي', 'البالتات'])
  chamber.addRow([1, ITEM, new Date('2026-01-01'), new Date('2027-01-01'), 100, null, 5])
  // A batch that opens at zero: a count line, allowed.
  chamber.addRow([2, OTHER_ITEM, new Date('2026-02-01'), new Date('2027-02-01'), 0, null, 0])
  // A fractional original count: rejected, never rounded.
  chamber.addRow([3, ITEM, new Date('2026-03-01'), new Date('2027-03-01'), 2.5, null, 0])
  chamber.addRow(['المجموع', '', '', '', 102.5, null, 5])
  // The instruction note the real sheets carry under the table, merged across the
  // row so the same sentence sits in every cell.
  const note = chamber.addRow([])
  for (let c = 1; c <= 7; c += 1) note.getCell(c).value = 'ℹ️ لإضافة صنف جديد: أدخل البيانات في الأعمدة'

  const movements = workbook.addWorksheet('سجل الحركات')
  movements.addRow(['سجل حركات المخزون'])
  movements.addRow([
    'م', 'اذن عبور', 'رقم الإذن', 'تاريخ الحركة', 'نوع الحركة', 'رقم العنبر',
    'الصنف', 'تاريخ الانتاج', 'الكمية (كراتين)', 'الجهة المنصرف اليها', 'اسم المستلم', 'أمين المخزن',
  ])
  movements.addRow([1, 700, 12, new Date('2026-06-01'), 'صادر', 'عنبر 1', ITEM, new Date('2026-01-01'), 10, 'الشاهين', 'بيومي', 'محمد شوقي'])
  movements.addRow([2, 701, 13, new Date('2026-06-02'), 'وارد', 'عنبر 1', ITEM, new Date('2026-01-01'), 5, '', '', 'محمد شوقي'])
  movements.addRow([3, 702, 14, new Date('2026-06-03'), 'صادر', 'عنبر 1', OTHER_ITEM, new Date('2026-02-01'), 1.5, '', '', 'محمد شوقي'])

  return Buffer.from(await workbook.xlsx.writeBuffer())
}

describe('cleaning rules', () => {
  const context = {
    itemNames: new Set([ITEM]),
    warehouseNames: new Set(['عنبر 1']),
    shelfLifeMonths: new Map([[ITEM, 12]]),
  }

  test('a zero original count is a count line, not an error', () => {
    const outcome = cleanBatchRow(
      { sheet: 'عنبر 1', rowNo: 4, warehouseName: 'عنبر 1', cells: [2, ITEM, new Date('2026-02-01'), null, 0, null, 0], movementEffect: 0 },
      context,
    )
    assert.equal(outcome.status, 'valid')
    if (outcome.status !== 'valid') return
    assert.equal(outcome.value.originalCartons, 0)
  })

  test('a fractional original count is imported exactly as written', () => {
    // The owner corrected the plan on 2026-12-08: a carton is not always whole.
    const outcome = cleanBatchRow(
      { sheet: 'عنبر 1', rowNo: 5, warehouseName: 'عنبر 1', cells: [3, ITEM, new Date('2026-03-01'), null, 2.5, null, 0], movementEffect: 0 },
      context,
    )
    assert.equal(outcome.status, 'valid')
    if (outcome.status !== 'valid') return
    assert.equal(outcome.value.originalCartons, 2.5)
  })

  test('the note under the table is skipped, not reported as an unknown item', () => {
    const noteText = 'ℹ️ لإضافة صنف جديد: أدخل البيانات في الأعمدة'
    const outcome = cleanBatchRow(
      { sheet: 'عنبر 1', rowNo: 9, warehouseName: 'عنبر 1', cells: [noteText, noteText, noteText, noteText, noteText], movementEffect: 0 },
      context,
    )
    assert.equal(outcome.status, 'skipped')
    if (outcome.status !== 'skipped') return
    assert.equal(outcome.code, 'NOTE_ROW')
  })

  const movementCells = (type: string, qty: unknown, tail: string[] = ['', '', '', '']) => [
    1, 700, 12, new Date('2026-06-01'), type, 'عنبر 1', ITEM, new Date('2026-01-01'), qty, ...tail,
  ]

  test('a negative quantity on a normal movement is rejected', () => {
    const outcome = cleanMovementRow({ sheet: 'سجل الحركات', rowNo: 3, cells: movementCells('صادر', -5) }, context)
    assert.equal(outcome.status, 'rejected')
    if (outcome.status !== 'rejected') return
    assert.equal(outcome.code, 'QTY_NEGATIVE')
  })

  test('an adjustment row keeps the sign the sheet gave it', () => {
    const outcome = cleanMovementRow(
      { sheet: 'سجل الحركات', rowNo: 4, cells: movementCells('صادر', -5, ['تسويه', '', '', '']) },
      context,
    )
    assert.equal(outcome.status, 'valid')
    if (outcome.status !== 'valid') return
    assert.equal(outcome.value.type, 'adjustment')
    assert.equal(outcome.value.qty, 5)
    assert.equal(outcome.value.qtyDelta, -5)
  })

  test('Arabic-Indic digits in a permit number are normalised', () => {
    const cells = movementCells('وارد', 3)
    cells[2] = '٤٥٦'
    const outcome = cleanMovementRow({ sheet: 'سجل الحركات', rowNo: 5, cells }, context)
    assert.equal(outcome.status, 'valid')
    if (outcome.status !== 'valid') return
    assert.equal(outcome.value.permitNo, '456')
  })
})

describe('preview', () => {
  let adminId: string

  before(async () => {
    await ensureSchema()
  })

  beforeEach(async () => {
    await resetDatabase()
    const admin = await createUser({ username: 'admin1', role: 'admin' })
    adminId = admin.id
    await createWarehouse({ code: 'CH01', nameAr: 'عنبر 1' })
  })

  after(async () => {
    // The pools are shared by the whole file; the last describe closes them.
  })

  test('reads the workbook and writes nothing to the live schema', async () => {
    const before = await appSql<{ batches: string; movements: string }>(
      `SELECT (SELECT count(*)::text FROM batches) AS batches, (SELECT count(*)::text FROM movements) AS movements`,
    )

    const result = await preview({ fileName: 'synthetic.xlsx', buffer: await buildWorkbook(), actor: { userId: adminId, role: 'admin' } })

    assert.equal(result.summary.counts.items, 2)
    assert.equal(result.summary.counts.validBatches, 3)
    assert.equal(result.summary.counts.rejectedBatches, 0)
    assert.equal(result.summary.counts.validMovements, 3)
    assert.equal(result.summary.counts.rejectedMovements, 0)

    const after = await appSql<{ batches: string; movements: string }>(
      `SELECT (SELECT count(*)::text FROM batches) AS batches, (SELECT count(*)::text FROM movements) AS movements`,
    )
    assert.deepEqual(after[0], before[0], 'the preview must not touch the live schema')

    const staged = await appSql<{ count: string }>(`SELECT count(*)::text AS count FROM stg_movement WHERE run_id = $1`, [result.runId])
    assert.equal(staged[0]!.count, '3', 'every movement row is staged, importable or not')
  })

  test('the reconciliation compares against the workbook, not against itself', async () => {
    const result = await preview({ fileName: 'synthetic.xlsx', buffer: await buildWorkbook(), actor: { userId: adminId, role: 'admin' } })
    const byCode = new Map(result.reconciliation.checks.map((check) => [check.code, check]))

    assert.equal(byCode.get('R1')?.pass, true)
    assert.equal(byCode.get('R2')?.pass, true)
    assert.equal(byCode.get('R3')?.pass, true)
    assert.equal(byCode.get('R10')?.pass, true)
    // R7 fails until the storekeeper name is mapped to a user, which is the point.
    assert.equal(byCode.get('R7')?.pass, false)
    assert.match(byCode.get('R7')?.actual ?? '', /محمد شوقي/)
  })
})

describe('commit and undo', () => {
  let adminId: string
  let storekeeperId: string
  const actor = () => ({ userId: adminId, role: 'admin' as const })

  before(async () => {
    await ensureSchema()
  })

  beforeEach(async () => {
    await resetDatabase()
    const admin = await createUser({ username: 'admin1', role: 'admin' })
    adminId = admin.id
    const storekeeper = await createUser({ username: 'محمد شوقي', role: 'storekeeper' })
    storekeeperId = storekeeper.id
    await createWarehouse({ code: 'CH01', nameAr: 'عنبر 1' })
  })

  after(async () => {
    await closeTestPools()
    await closePool()
  })

  async function seedRun(name: string): Promise<void> {
    await appSql(
      `INSERT INTO import_runs (token, file_name, file_sha256, byte_size, status, created_by, expires_at, summary, reconciliation)
       VALUES (gen_random_uuid(), $1, repeat('a', 64), 1024, 'preview', $2, now() + interval '1 day', '{}'::jsonb, '{}'::jsonb)`,
      [name, adminId],
    )
  }

  async function commitOnce(): Promise<{ runId: string; imported: number }> {
    const previewed = await preview({ fileName: 'synthetic.xlsx', buffer: await buildWorkbook(), actor: actor() })
    const committed = await commit({
      token: previewed.token,
      actor: actor(),
      storekeeperMap: { 'محمد شوقي': storekeeperId },
      allowPartial: true,
    })
    return { runId: previewed.runId, imported: committed.imported }
  }

  test('an imported opening balance carries a permit number', async () => {
    await commitOnce()
    // The manual opening balance issues a permit, so an imported one must too:
    // every movement written from now on carries a number.
    const unnumbered = await appSql<{ n: string }>(
      `SELECT count(*)::text AS n
         FROM movements
        WHERE source = 'excel_import' AND reason LIKE 'رصيد افتتاحي%' AND permit_id IS NULL`,
    )
    assert.equal(unnumbered[0]!.n, '0', 'no opening balance is left without a permit')

    const opening = await appSql<{ permitNo: string; origin: string }>(
      `SELECT DISTINCT p.id, p.permit_no AS "permitNo", p.origin
         FROM movements m
         JOIN permits p ON p.id = m.permit_id
        WHERE m.source = 'excel_import' AND p.origin = 'opening'`,
    )
    assert.equal(opening.length, 1, 'one opening document per import, however many balance rows it covers')
    assert.match(opening[0]!.permitNo, /^[0-9]+$/, 'it sits in the year series')
  })

  test('undo removes exactly what the run created', async () => {
    const { runId, imported } = await commitOnce()
    const before = await appSql<{ movements: string; batches: string; items: string }>(
      `SELECT (SELECT count(*)::text FROM movements) AS movements,
              (SELECT count(*)::text FROM batches) AS batches,
              (SELECT count(*)::text FROM items) AS items`,
    )
    assert.ok(Number(before[0]!.movements) > 0, 'the commit imports movements')

    const undone = await undoRun(runId, actor())

    assert.equal(undone.removed.movements, imported)
    const after = await appSql<{ movements: string; batches: string; items: string; status: string }>(
      `SELECT (SELECT count(*)::text FROM movements) AS movements,
              (SELECT count(*)::text FROM batches) AS batches,
              (SELECT count(*)::text FROM items) AS items,
              (SELECT status FROM import_runs WHERE id = $1) AS status`,
      [runId],
    )
    assert.deepEqual(
      { movements: after[0]!.movements, batches: after[0]!.batches, items: after[0]!.items },
      { movements: '0', batches: '0', items: '0' },
    )
    assert.equal(after[0]!.status, 'undone')
  })

  test('a movement recorded by hand on a batch from the run blocks the undo', async () => {
    const { runId } = await commitOnce()
    const batch = await appSql<{ id: string }>(`SELECT id FROM batches LIMIT 1`)
    await appSql(
      `INSERT INTO movements (batch_id, type, qty, qty_delta, movement_date, source, storekeeper_user_id)
       VALUES ($1, 'inflow', 5, 5, CURRENT_DATE, 'app', $2)`,
      [batch[0]!.id, adminId],
    )
    await assert.rejects(() => undoRun(runId, actor()), (error: unknown) => {
      assert.match(String(error), /IMPORT_HAS_LATER_ACTIVITY|recorded by hand/)
      return true
    })
  })

  test('undoing the same run twice is refused', async () => {
    const { runId } = await commitOnce()
    await undoRun(runId, actor())
    await assert.rejects(() => undoRun(runId, actor()), (error: unknown) => {
      assert.match(String(error), /IMPORT_ALREADY_UNDONE|already been undone/)
      return true
    })
  })
  test('pages with the true count, and a second page holds different runs', async () => {
    for (const name of ['one.xlsx', 'two.xlsx', 'three.xlsx']) await seedRun(name)

    const first = await listRuns({ limit: 2, page: 1 })
    const second = await listRuns({ limit: 2, page: 2 })

    // The count is every run, not just the two on the page.
    assert.equal(first.page.total, 3)
    assert.equal(first.page.hasMore, true)
    assert.equal(first.data.length, 2)
    assert.equal(second.data.length, 1)
    assert.equal(second.page.total, 3)

    const firstIds = first.data.map((row) => row.id)
    for (const row of second.data) assert.ok(!firstIds.includes(row.id))
  })
})
