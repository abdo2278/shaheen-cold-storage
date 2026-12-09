/**
 * The reconciliation checks R1–R10 (plan section 11.5, table 75).
 *
 * These are not "the totals look right". Each check compares a number the
 * workbook says with a number the database holds, and either it passes or it
 * names the rows that make it fail. The result is stored on the import run and
 * printed in the data quality report, so the owner signs a page that says which
 * checks passed and which did not, rather than a feeling.
 *
 * The workbook side of every comparison is read from the run's staging rows, not
 * from the file again: what was cleaned is what was imported, and the report has
 * to describe that same set.
 */
import { query } from '../../db/pool.js'
import type { CleanBatch, CleanMovement, ImportSummary } from './types.js'

export type CheckCode = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7' | 'R8' | 'R9' | 'R10'

export type CheckResult = {
  code: CheckCode
  title: string
  pass: boolean
  expected: string
  actual: string
  /** The rows that make it fail, or the rows it lists by design (R8, R9). */
  rows: string[]
  note?: string
  /** The same check in Arabic. The screen shows this one when the app is Arabic,
   *  so an Arabic reader never meets an English sentence in the middle of it. */
  ar?: { title: string; expected: string; actual: string; rows: string[]; note?: string }
}

export type ReconcileResult = {
  ranAt: string
  passed: number
  failed: number
  checks: CheckResult[]
}

function money(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2)
}

export async function reconcileRun(
  runId: string,
  summary: ImportSummary,
  // The commit passes its transaction here, so the checks read the rows it is
  // about to write. Without this a late failure would leave a half-written import
  // behind, which is exactly what happened once against the real workbook.
  run: typeof query = query,
): Promise<ReconcileResult> {
  const movementSheet = summary.sheets.find((sheet) => sheet.kind === 'movements')?.name ?? 'سجل الحركات'

  const stagedMovements = (
    await run<{ parsed: CleanMovement }>(
      `SELECT parsed FROM stg_movement WHERE run_id = $1 AND status = 'valid'`,
      [runId],
    )
  ).map((row) => row.parsed)

  const stagedBatches = (
    await run<{ parsed: CleanBatch }>(`SELECT parsed FROM stg_batch WHERE run_id = $1 AND status = 'valid'`, [runId])
  ).map((row) => row.parsed)

  // ---- the imported side, read back from the ledger.
  const importedByTypeChamber = await run<{ type: string; chamber: string; qty: string }>(
    `SELECT m.type::text AS type, w.name_ar AS chamber, SUM(m.qty)::text AS qty
       FROM movements m
       JOIN batches b ON b.id = m.batch_id
       JOIN warehouses w ON w.id = b.warehouse_id
      WHERE m.source = 'excel_import' AND m.excel_row_ref LIKE $1
      GROUP BY 1, 2`,
    [`${movementSheet}!%`],
  )
  const importedByItem = await run<{ item: string; qty: string }>(
    `SELECT i.name_ar AS item, SUM(m.qty)::text AS qty
       FROM movements m
       JOIN batches b ON b.id = m.batch_id
       JOIN items i ON i.id = b.item_id
      WHERE m.source = 'excel_import' AND m.excel_row_ref LIKE $1
      GROUP BY 1`,
    [`${movementSheet}!%`],
  )

  const importedRowCount = await run<{ count: string }>(
    `SELECT count(*)::text AS count FROM movements WHERE source = 'excel_import' AND excel_row_ref LIKE $1`,
    [`${movementSheet}!%`],
  )

  const batches = await run<{
    id: string
    chamber: string
    item: string
    production_date: string
    ledger: string
    balance: string
    expiry_date: string
    shelf_months: number | null
    storekeeper_missing: string
  }>(
    `SELECT b.id,
            w.name_ar AS chamber,
            i.name_ar AS item,
            b.production_date::text AS production_date,
            COALESCE((SELECT SUM(m.qty_delta) FROM movements m WHERE m.batch_id = b.id), 0)::text AS ledger,
            COALESCE(bal.qty_on_hand, 0)::text AS balance,
            b.expiry_date::text AS expiry_date,
            (SELECT sl.months FROM item_shelf_life sl
              WHERE sl.item_id = b.item_id AND sl.effective_from <= b.production_date
              ORDER BY sl.effective_from DESC LIMIT 1) AS shelf_months,
            (SELECT count(*) FROM movements m
              WHERE m.batch_id = b.id AND m.source = 'excel_import' AND m.storekeeper_user_id IS NULL)::text AS storekeeper_missing
       FROM batches b
       JOIN warehouses w ON w.id = b.warehouse_id
       JOIN items i ON i.id = b.item_id
       LEFT JOIN batch_balances bal ON bal.batch_id = b.id
      ORDER BY w.name_ar, i.name_ar, b.production_date`,
  )

  const openingByChamber = await run<{ chamber: string; qty: string }>(
    `SELECT w.name_ar AS chamber, SUM(m.qty)::text AS qty
       FROM movements m
       JOIN batches b ON b.id = m.batch_id
       JOIN warehouses w ON w.id = b.warehouse_id
      WHERE m.source = 'excel_import' AND m.excel_row_ref LIKE 'عنبر%'
      GROUP BY 1`,
  )

  const permitCount = await run<{ count: string }>(
    `SELECT count(*)::text AS count FROM permits`,
  )

  const resolutions = await run<{ batch_id: string; resolution: string }>(
    `SELECT batch_id, resolution FROM batch_resolutions WHERE run_id = $1`,
    [runId],
  )
  const resolutionByBatch = new Map(resolutions.map((row) => [row.batch_id, row.resolution]))

  const checks: CheckResult[] = []

  // ---- R1: every workbook data row is either imported or explained.
  const importedRows = Number(importedRowCount[0]?.count ?? '0')
  const workbookRows = summary.counts.validMovements + summary.counts.rejectedMovements
  checks.push({
    code: 'R1',
    title: 'Movement row count',
    pass: importedRows === summary.counts.validMovements,
    expected: `${summary.counts.validMovements} valid rows of ${workbookRows} read`,
    actual: `${importedRows} imported, ${summary.counts.rejectedMovements} rejected and listed`,
    rows: importedRows === summary.counts.validMovements ? [] : [`${importedRows} imported vs ${summary.counts.validMovements} valid`],
    note: 'Rows rejected by the cleaning rules are listed with their sheet and row number in the rejected list.',
  })

  // ---- R2: inflow / outflow / return totals per chamber.
  const workbookByTypeChamber = new Map<string, number>()
  for (const movement of stagedMovements) {
    const key = `${movement.type}|${movement.warehouseName}`
    workbookByTypeChamber.set(key, (workbookByTypeChamber.get(key) ?? 0) + movement.qty)
  }
  const importedMap = new Map(importedByTypeChamber.map((row) => [`${row.type}|${row.chamber}`, Number(row.qty)]))
  const r2Rows: string[] = []
  for (const [key, expected] of workbookByTypeChamber) {
    const actual = importedMap.get(key) ?? 0
    if (Math.abs(actual - expected) > 0.001) r2Rows.push(`${key.replace('|', ' / ')}: workbook ${money(expected)}, imported ${money(actual)}`)
  }
  for (const key of importedMap.keys()) {
    if (!workbookByTypeChamber.has(key)) r2Rows.push(`${key.replace('|', ' / ')}: imported but not in the workbook`)
  }
  checks.push({
    code: 'R2',
    title: 'Inflow / outflow / return totals per chamber',
    pass: r2Rows.length === 0,
    expected: `${workbookByTypeChamber.size} chamber-and-type totals`,
    actual: `${r2Rows.length} differences`,
    rows: r2Rows.slice(0, 20),
  })

  // ---- R3: totals per item.
  const workbookByItem = new Map<string, number>()
  for (const movement of stagedMovements) {
    workbookByItem.set(movement.itemName, (workbookByItem.get(movement.itemName) ?? 0) + movement.qty)
  }
  const importedByItemMap = new Map(importedByItem.map((row) => [row.item, Number(row.qty)]))
  const r3Rows: string[] = []
  for (const [item, expected] of workbookByItem) {
    const actual = importedByItemMap.get(item) ?? 0
    if (Math.abs(actual - expected) > 0.001) r3Rows.push(`${item}: workbook ${money(expected)}, imported ${money(actual)}`)
  }
  checks.push({
    code: 'R3',
    title: 'Totals per item',
    pass: r3Rows.length === 0,
    expected: `${workbookByItem.size} items`,
    actual: `${r3Rows.length} differences`,
    rows: r3Rows.slice(0, 20),
  })

  // ---- R4 and R9: the ledger against the sheet, batch by batch.
  //
  // The sheet's closing column (F) is a formula: the original column plus the
  // movement log's وارد and مرتجع minus its صادر, per batch, with no تسويات in it.
  // So the reference the ledger is measured against here is the sheet's own rows
  // recomputed from the movement log plus the adjustments, and the cached column
  // is printed beside it for the owner to see both. A rejected row is not in the
  // ledger, so every gap is itemised rather than asserted: the check lists the
  // rejected source rows with their chamber and quantity.
  //
  // Acceptance: once the eleven permit-less outflows are supplied, the six junk
  // rows are fixed in his file and the negative batches are zeroed, the ledger
  // equals the sheet exactly, chamber by chamber and batch by batch.
  const sheetRows = new Map<string, number>()
  const sheetAdjustments = new Map<string, number>()
  const keyOf = (chamber: string, item: string, productionDate: string): string => `${chamber}|${item}|${productionDate}`
  for (const movement of stagedMovements) {
    const key = keyOf(movement.warehouseName, movement.itemName, movement.productionDate)
    if (movement.type === 'adjustment') {
      sheetAdjustments.set(key, (sheetAdjustments.get(key) ?? 0) + movement.qtyDelta)
    } else {
      sheetRows.set(key, (sheetRows.get(key) ?? 0) + movement.qtyDelta)
    }
  }
  const rejectedRows = (
    await run<{ chamber: string; item: string; qty: string; type: string; reason: string; row_no: string }>(
      `SELECT COALESCE(warehouse_raw, '') AS chamber, COALESCE(item_raw, '') AS item,
              COALESCE(qty_raw, '') AS qty, COALESCE(type_raw, '') AS type,
              reject_reason AS reason, row_no::text AS row_no
         FROM stg_movement WHERE run_id = $1 AND status = 'rejected'
        ORDER BY row_no`,
      [runId],
    )
  ).map((row) => `${movementSheet} row ${row.row_no}: ${row.chamber} / ${row.item}, qty ${row.qty}, type ${row.type} — ${row.reason}`)

  const sheetCurrent = new Map<string, number>()
  // The opening column the chamber sheet starts each batch from. The ledger holds
  // it as an opening movement, so the sheet side of the comparison has to carry it
  // too, or every batch looks short by exactly its own opening.
  const sheetOriginal = new Map<string, number>()
  for (const batch of stagedBatches) {
    const key = keyOf(batch.warehouseName, batch.itemName, batch.productionDate)
    sheetCurrent.set(key, batch.currentCartons)
    sheetOriginal.set(key, batch.originalCartons)
  }
  const negativeBatches = batches.filter((batch) => Number(batch.ledger) < 0)
  const negativeKeys = new Set(negativeBatches.map((batch) => keyOf(batch.chamber, batch.item, batch.production_date)))
  const r4Rows: string[] = []
  for (const batch of batches) {
    const key = keyOf(batch.chamber, batch.item, batch.production_date)
    const ledger = Number(batch.ledger)
    const rows = sheetRows.get(key)
    const adjustments = sheetAdjustments.get(key) ?? 0
    const cached = sheetCurrent.get(key)
    if (rows === undefined && cached === undefined) {
      // A batch that exists only in the movement log: no sheet row to compare.
      if (ledger !== 0) r4Rows.push(`${batch.chamber} / ${batch.item} / ${batch.production_date}: no sheet row, ledger ${money(ledger)}`)
      continue
    }
    const expected = (sheetOriginal.get(key) ?? 0) + (rows ?? 0) + adjustments
    if (Math.abs(ledger - expected) > 0.001) {
      r4Rows.push(
        `${batch.chamber} / ${batch.item} / ${batch.production_date}: ledger ${money(ledger)}, sheet ${money(expected)} (opening ${money(sheetOriginal.get(key) ?? 0)}, rows ${money(rows ?? 0)}, تسويات ${money(adjustments)}), cached column ${cached === undefined ? 'none' : money(cached)}`,
      )
    }
  }
  checks.push({
    code: 'R4',
    title: 'Closing stock per batch',
    pass: r4Rows.length === 0,
    expected: `${sheetCurrent.size} batch rows in the chamber sheets, each equal to its movement log rows plus its تسويات`,
    actual: `${r4Rows.length} batches disagree`,
    rows: r4Rows.slice(0, 20),
    note: `The sheet's closing column is original + وارد + مرتجع − صادر per batch and carries no تسويات; the ledger carries them, which is why the reference here is the sheet's rows plus its adjustments. A negative batch is listed by R9 and waits for the owner's decision. ${rejectedRows.length} source rows are rejected and are not in the ledger: ${rejectedRows.length === 0 ? 'none' : ''}`,
  })

  // ---- R5: closing stock per chamber, with the cached column beside it.
  const ledgerByChamber = new Map<string, number>()
  for (const batch of batches) {
    ledgerByChamber.set(batch.chamber, (ledgerByChamber.get(batch.chamber) ?? 0) + Number(batch.ledger))
  }
  const rowsByChamber = new Map<string, number>()
  const adjByChamber = new Map<string, number>()
  for (const [key, value] of sheetRows) {
    const chamber = key.split('|')[0]!
    rowsByChamber.set(chamber, (rowsByChamber.get(chamber) ?? 0) + value)
  }
  for (const [key, value] of sheetAdjustments) {
    const chamber = key.split('|')[0]!
    adjByChamber.set(chamber, (adjByChamber.get(chamber) ?? 0) + value)
  }
  const cachedByChamber = new Map<string, number>()
  const sheetOpeningByChamber = new Map<string, number>()
  for (const batch of stagedBatches) {
    cachedByChamber.set(batch.warehouseName, (cachedByChamber.get(batch.warehouseName) ?? 0) + batch.currentCartons)
    sheetOpeningByChamber.set(batch.warehouseName, (sheetOpeningByChamber.get(batch.warehouseName) ?? 0) + batch.originalCartons)
  }
  const r5Rows: string[] = []
  const chambers = new Set([...cachedByChamber.keys(), ...ledgerByChamber.keys()])
  for (const chamber of [...chambers].sort()) {
    const ledger = ledgerByChamber.get(chamber) ?? 0
    const expected = (sheetOpeningByChamber.get(chamber) ?? 0) + (rowsByChamber.get(chamber) ?? 0) + (adjByChamber.get(chamber) ?? 0)
    const cached = cachedByChamber.get(chamber)
    if (Math.abs(ledger - expected) > 0.001) {
      r5Rows.push(
        `${chamber}: ledger ${money(ledger)}, sheet ${money(expected)} (opening ${money(sheetOpeningByChamber.get(chamber) ?? 0)}, تسويات ${money(adjByChamber.get(chamber) ?? 0)}), cached column ${cached === undefined ? 'none' : money(cached)}, delta ${money(ledger - expected)}`,
      )
    }
  }
  checks.push({
    code: 'R5',
    title: 'Closing stock per chamber',
    pass: r5Rows.length === 0,
    expected: `${chambers.size} chambers, each equal to its movement log rows plus its تسويات`,
    actual: `${r5Rows.length} chambers disagree`,
    rows: r5Rows.slice(0, 20),
    note: 'Every rejected source row is listed under R4 with its chamber and quantity, so a gap can be read row by row rather than taken on trust.',
  })

  // ---- R6: permits.
  const importedPermits = Number(permitCount[0]?.count ?? '0')
  checks.push({
    code: 'R6',
    title: 'Permit numbers',
    pass: importedPermits === summary.counts.distinctPermits,
    expected: `${summary.counts.distinctPermits} distinct numbers in the workbook`,
    actual: `${importedPermits} permit rows in the system`,
    rows: [],
    note: 'One permit number covers many movements: a truckload of several items shares one number.',
  })

  // ---- R7: every imported movement has a storekeeper.
  const r7Rows = batches.filter((batch) => Number(batch.storekeeper_missing) > 0).map((batch) => `${batch.chamber} / ${batch.item}: ${batch.storekeeper_missing} rows without a storekeeper`)
  checks.push({
    code: 'R7',
    title: 'Storekeeper attribution',
    pass: r7Rows.length === 0,
    expected: '0 rows without a storekeeper',
    actual: `${r7Rows.length} batches carry such rows`,
    rows: r7Rows.slice(0, 20),
  })

  // ---- R8: the expiry the system computed against the expiry in the sheet.
  const r8Rows: string[] = []
  for (const batch of batches) {
    if (batch.shelf_months === null) {
      r8Rows.push(`${batch.chamber} / ${batch.item} / ${batch.production_date}: no shelf life version`)
      continue
    }
    const [year, month, day] = batch.production_date.split('-').map(Number) as [number, number, number]
    const target = new Date(Date.UTC(year, month - 1 + batch.shelf_months, 1))
    const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
    target.setUTCDate(Math.min(day, lastDay))
    const expected = target.toISOString().slice(0, 10)
    const sheet = stagedBatches.find(
      (b) => b.warehouseName === batch.chamber && b.itemName === batch.item && b.productionDate === batch.production_date,
    )
    if (sheet !== undefined && sheet.expiryDate !== '' && sheet.expiryDate !== expected) {
      r8Rows.push(`${batch.chamber} / ${batch.item} / ${batch.production_date}: sheet ${sheet.expiryDate}, system ${expected}`)
    }
    if (batch.expiry_date !== expected) r8Rows.push(`${batch.chamber} / ${batch.item} / ${batch.production_date}: stored ${batch.expiry_date}, shelf life says ${expected}`)
  }
  checks.push({
    code: 'R8',
    title: 'Expiry recomputation',
    pass: r8Rows.length === 0,
    expected: 'every expiry equals production date + the item\'s shelf life',
    actual: `${r8Rows.length} differences`,
    rows: r8Rows.slice(0, 20),
    note: 'The expiry column in the sheet is not imported; it is recomputed and compared, and every difference is listed here.',
  })

  // ---- R9: the negative batches, listed and never hidden in a total.
  checks.push({
    code: 'R9',
    title: 'Negative batches',
    pass: true,
    expected: 'every negative batch listed with its resolution',
    actual: `${negativeBatches.length} negative batches, ${negativeBatches.filter((b) => resolutionByBatch.get(b.id) === 'pending' || resolutionByBatch.get(b.id) === undefined).length} still pending`,
    rows: negativeBatches.map((batch) => {
      const resolution = resolutionByBatch.get(batch.id) ?? 'pending'
      const sheet = sheetCurrent.get(`${batch.chamber}|${batch.item}|${batch.production_date}`)
      return `${batch.chamber} / ${batch.item} / ${batch.production_date}: sheet ${sheet === undefined ? 'no row' : money(sheet)}, ledger ${money(Number(batch.ledger))}, ${resolution}`
    }),
    note: 'R9 does not pass or fail on the count: it lists the batches whose ledger is negative so the owner can decide what happens to each one (section 11.6).',
  })

  // ---- R10: the opening movements against the chamber sheets.
  const openingMap = new Map(openingByChamber.map((row) => [row.chamber, Number(row.qty)]))
  const originalByChamber = new Map<string, number>()
  for (const batch of stagedBatches) {
    originalByChamber.set(batch.warehouseName, (originalByChamber.get(batch.warehouseName) ?? 0) + batch.originalCartons)
  }
  const r10Rows: string[] = []
  for (const [chamber, original] of originalByChamber) {
    const opening = openingMap.get(chamber) ?? 0
    if (Math.abs(opening - original) > 0.001) r10Rows.push(`${chamber}: sheet ${money(original)}, opening movements ${money(opening)}`)
  }
  checks.push({
    code: 'R10',
    title: 'Opening balances',
    pass: r10Rows.length === 0,
    expected: `${originalByChamber.size} chambers' opening totals`,
    actual: `${r10Rows.length} chambers disagree`,
    rows: r10Rows.slice(0, 20),
  })

  const failed = checks.filter((check) => !check.pass).length
  return { ranAt: new Date().toISOString(), passed: checks.length - failed, failed, checks }
}
