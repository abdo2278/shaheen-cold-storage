/**
 * The import preview lists chambers the workbook names that the system lacks.
 * A synthetic workbook, built here; nothing from the real file.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import ExcelJS from 'exceljs'
import { appSql, closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createUser, createWarehouse } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'
import { preview } from '../../modules/import/service.js'
import { createMissingChambers, foldName } from '../../modules/import/chambers.js'

const ITEM = 'كبده ناشونال'

async function workbook(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  const items = wb.addWorksheet('قاعدة البيانات')
  items.addRow(['م', 'اسم الصنف', 'الفئة', 'مدة الصلاحية (أشهر)', 'الوحدة'])
  items.addRow([1, ITEM, 'لحم', 12, 'كرتون'])
  for (const name of ['عنبر 1', 'عنبر 2']) {
    const sheet = wb.addWorksheet(name)
    sheet.addRow(['كشف جرد', '', 'تاريخ الجرد الأساسي', new Date('2026-01-01')])
    sheet.addRow(['م', 'الصنف', 'تاريخ الانتاج', 'تاريخ الانتهاء', 'الكراتين الأصلي', 'الكراتين الحالي', 'البالتات'])
    sheet.addRow([1, ITEM, new Date('2026-01-01'), new Date('2027-01-01'), 10, null, 1])
  }
  const mv = wb.addWorksheet('سجل الحركات')
  mv.addRow(['سجل حركات المخزون'])
  mv.addRow(['م', 'اذن عبور', 'رقم الإذن', 'تاريخ الحركة', 'نوع الحركة', 'رقم العنبر', 'الصنف', 'تاريخ الانتاج', 'الكمية (كراتين)', 'الجهة المنصرف اليها', 'اسم المستلم', 'أمين المخزن'])
  mv.addRow([1, 700, 12, new Date('2026-06-01'), 'صادر', 'عنبر 2', ITEM, new Date('2026-01-01'), 1, 'ش', 'ب', 'م'])
  mv.addRow([2, 701, 13, new Date('2026-06-02'), 'صادر', 'عنبر 3', ITEM, new Date('2026-01-01'), 1, 'ش', 'ب', 'م'])
  mv.addRow([3, 702, 14, new Date('2026-06-03'), 'صادر', 'عنبر الامل', ITEM, new Date('2026-01-01'), 1, 'ش', 'ب', 'م'])
  return Buffer.from(await wb.xlsx.writeBuffer())
}

describe('chambers in the import preview', () => {
  let adminId: string
  before(async () => {
    await ensureSchema()
  })
  beforeEach(async () => {
    await resetDatabase()
    adminId = (await createUser({ username: 'admin1', role: 'admin' })).id
    await createWarehouse({ code: 'CH01', nameAr: 'عنبر 1' })
    await createWarehouse({ code: 'CH09', nameAr: 'عنبر الأمل' })
  })
  after(async () => {
    await closePool()
    await closeTestPools()
  })

  test('folds letter variants, spaces and case', () => {
    assert.equal(foldName('عنبر الأمل'), foldName(' عنبر  الامل'))
    assert.equal(foldName('مخزن ABC'), foldName('مخزن abc'))
    assert.notEqual(foldName('عنبر 2'), foldName('عنبر 3'))
  })

  test('lists missing chambers and near misses; reading creates nothing; one call adds only the missing', async () => {
    const result = await preview({ fileName: 's.xlsx', buffer: await workbook(), actor: { userId: adminId, role: 'admin' } })
    const found = result.summary.chambers!
    assert.deepEqual(found.missing.map((m) => m.name).sort(), ['عنبر 2', 'عنبر 3'])
    assert.equal(found.nearMisses.length, 1)
    assert.equal(found.nearMisses[0]!.name, 'عنبر الامل')
    assert.equal(found.nearMisses[0]!.existingCode, 'CH09')

    const before = await appSql<{ n: string }>('SELECT count(*)::text AS n FROM warehouses')
    assert.equal(before[0]!.n, '2', 'a preview must not create chambers')

    const made = await createMissingChambers(result.runId, { userId: adminId, role: 'admin' })
    assert.equal(made.created.length, 2)
    const names = await appSql<{ name_ar: string }>('SELECT name_ar FROM warehouses ORDER BY name_ar')
    assert.equal(names.length, 4, 'the near miss was not added as a new chamber')

    const again = await preview({ fileName: 's.xlsx', buffer: await workbook(), actor: { userId: adminId, role: 'admin' } })
    assert.deepEqual(again.summary.chambers!.missing, [])
    assert.equal(again.summary.counts.rejectedMovements, 1, 'only the near-miss row is still refused')
    const twice = await createMissingChambers(again.runId, { userId: adminId, role: 'admin' })
    assert.equal(twice.created.length, 0)
  })
})
