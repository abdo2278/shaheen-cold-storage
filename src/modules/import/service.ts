/**
 * The Excel import: preview, commit, and the run history (plan section 11.3).
 *
 * The two properties this file exists to guarantee:
 *
 *  1. A preview writes nothing to the live schema. It writes the run and its
 *     staging rows, and nothing else, so the owner can read the rejected list,
 *     fix the workbook in Excel, and upload again as many times as he likes.
 *  2. A commit is idempotent per workbook row. Every imported row carries
 *     excel_row_ref = 'sheet!row', and the partial unique index in 070 refuses a
 *     second copy of the same workbook row. Re-committing the same file either
 *     finds the rows already there or fails, never duplicates.
 *
 * Decisions this phase had to make, with the reason, because the plan leaves
 * them to the implementation:
 *
 *  • A permit number is not unique per movement. The real workbook uses one
 *    permit for a whole truckload: 3,204 of its 3,909 movement rows share a
 *    permit number with another row in the same chamber and year. The permits
 *    table is one row per number and the movements point at it, which is what
 *    the schema already says and what reconciliation check R6 counts.
 *  • A negative ledger sum is imported, but the balance is stored as 0 and the
 *    batch is written to batch_resolutions as 'pending'. The ledger keeps the
 *    truth (movements are append-only and their sum can be negative), the
 *    balance cannot be negative, and the owner decides what happens next
 *    (section 11.6). Nothing here decides it for him.
 *  • Items are matched on their Arabic name after trimming and collapsing
 *    spaces. The workbook has no item codes, so a new item gets a generated code
 *    (EX-001) that the owner can rename; the name is what the sheets carry.
 */
import { createHash, randomUUID } from 'node:crypto'
import { query, queryOne, withTransaction, type Tx } from '../../db/pool.js'
import { todayInCairo } from '../../lib/dates.js'
import * as permitsRepo from '../permits/repository.js'
import { errors } from '../../lib/errors.js'
import { appendAudit } from '../../plugins/audit.js'
import type { Role } from '../../lib/capabilities.js'
import { readWorkbook } from './parse.js'
import {
  cleanBatchRow,
  cleanItemRow,
  cleanMovementRow,
  looksLikePermitNo,
  parseDate,
  parseNumber,
  text,
  type CleanContext,
} from './clean.js'
import type {
  CleanBatch,
  CleanItem,
  CleanMovement,
  ImportSummary,
  IssueCode,
  IssueReport,
  SheetReport,
} from './types.js'
import { reconcilePreview } from './reconcile-preview.js'
import { analyseChambers, loadExisting } from './chambers.js'
import { reasonAr, reasonArFromText } from './reasons-ar.js'
import { reconcileRun, type ReconcileResult } from './reconcile.js'

export type ImportActor = {
  userId: string
  role: Role
  requestId?: string | null
  deviceId?: string | null
}

/** A preview is a draft: two hours is enough to read the rejected list. */
const PREVIEW_HOURS = 2

/** Adds months to an ISO date, clamping the day: 31 January + 1 month is 28/29 February. */
export function addMonths(iso: string, months: number): string {
  const [year, month, day] = iso.split('-').map(Number) as [number, number, number]
  const target = new Date(Date.UTC(year, month - 1 + months, 1))
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  target.setUTCDate(Math.min(day, lastDay))
  return target.toISOString().slice(0, 10)
}

/** Chambers known to the system, keyed by their normalised Arabic name. */
async function loadWarehouses(): Promise<Map<string, { id: string; code: string }>> {
  const rows = await query<{ id: string; code: string; name_ar: string }>(
    'SELECT id, code, name_ar FROM warehouses WHERE is_active = true',
  )
  return new Map(rows.map((row) => [text(row.name_ar), { id: row.id, code: row.code }]))
}

export type PreviewInput = { fileName: string; buffer: Buffer; actor: ImportActor }

export type PreviewResult = {
  runId: string
  token: string
  expiresAt: string
  summary: ImportSummary
  /** What the reconciliation checks find on this workbook, before anything is
   *  written to the live schema. The same checks run again after the commit. */
  reconciliation: ReconcileResult
}

/**
 * Reads the workbook, cleans every row and stores the result as a run.
 *
 * Nothing in the live schema is touched: the batches, permits and movements the
 * preview talks about are numbers in the summary, not rows.
 */
export async function preview(input: PreviewInput): Promise<PreviewResult> {
  const sha256 = createHash('sha256').update(input.buffer).digest('hex')
  const workbook = await readWorkbook(input.buffer)
  const warehouses = await loadWarehouses()

  // ---- the items sheet: master data, and the context every other row needs.
  const itemOutcomes = workbook.items.map((row) =>
    cleanItemRow({ sheet: row.sheet, rowNo: row.rowNo, cells: row.cells }),
  )
  const validItems: CleanItem[] = itemOutcomes.flatMap((outcome) => (outcome.status === 'valid' ? [outcome.value] : []))
  const itemNames = new Set(validItems.map((item) => item.name))
  const shelfLifeMonths = new Map(validItems.map((item) => [item.name, item.months]))
  const context: CleanContext = {
    itemNames,
    warehouseNames: new Set(warehouses.keys()),
    shelfLifeMonths,
  }

  // ---- the workbook's own "current cartons" figure.
  //
  // That column is a formula over the movement log, and the file stores no result
  // for it (exceljs reads the formula and nothing else), so the number the owner
  // sees in Excel is computed here with the sheet's own rule: the original
  // cartons, plus وارد and مرتجع, minus صادر. Every raw movement row counts,
  // including the ones the cleaning rules will reject, because this is the figure
  // R4 has to be compared against.
  const movementEffect = new Map<string, number>()
  for (const row of workbook.movements) {
    const chamberName = text(row.cells[5])
    const itemName = text(row.cells[6])
    const productionDate = parseDate(row.cells[7]).iso
    if (chamberName === '' || itemName === '' || productionDate === null) continue
    const qty = parseNumber(row.cells[8])
    const value = 'value' in qty ? qty.value : qty.kind === 'zero' ? 0 : null
    if (value === null) continue
    const type = text(row.cells[4])
    const key = `${chamberName}|${itemName}|${productionDate}`
    if (/^(وارد|مرتجع)/.test(type)) movementEffect.set(key, (movementEffect.get(key) ?? 0) + value)
    else if (/^صادر/.test(type)) movementEffect.set(key, (movementEffect.get(key) ?? 0) - value)
  }

  // ---- the chamber sheets: the opening inventory.
  const batchOutcomes: { row: CleanBatch | null; status: 'valid' | 'rejected' | 'skipped'; code?: IssueCode; reason?: string; sheet: string; rowNo: number; cells: unknown[] }[] = []
  for (const chamber of workbook.chambers) {
    for (const row of chamber.rows) {
      const outcome = cleanBatchRow(
        {
          sheet: row.sheet,
          rowNo: row.rowNo,
          warehouseName: chamber.warehouseName,
          cells: row.cells,
          movementEffect: movementEffect.get(`${chamber.warehouseName}|${text(row.cells[1])}|${parseDate(row.cells[2]).iso ?? ''}`) ?? 0,
        },
        context,
      )
      batchOutcomes.push({
        row: outcome.status === 'valid' ? outcome.value : null,
        status: outcome.status,
        code: outcome.status === 'valid' ? undefined : outcome.code,
        reason: outcome.status === 'valid' ? undefined : outcome.reason,
        sheet: row.sheet,
        rowNo: row.rowNo,
        cells: row.cells,
      })
    }
  }
  const validBatches = batchOutcomes.flatMap((outcome) => (outcome.row === null ? [] : [outcome.row]))

  // ---- the movement log.
  const movementOutcomes = workbook.movements.map((row) => {
    const outcome = cleanMovementRow(
      { sheet: row.sheet, rowNo: row.rowNo, cells: row.cells, headerRepeated: row.headerRepeated },
      context,
    )
    return {
      row: outcome.status === 'valid' ? outcome.value : null,
      status: outcome.status,
      code: outcome.status === 'valid' ? undefined : outcome.code,
      reason: outcome.status === 'valid' ? undefined : outcome.reason,
      sheet: row.sheet,
      rowNo: row.rowNo,
      cells: row.cells,
    }
  })
  const validMovements = movementOutcomes.flatMap((outcome) => (outcome.row === null ? [] : [outcome.row]))

  // ---- the warnings. These do not reject a row; they are what the owner reads.
  const issues: IssueReport[] = []
  const addIssue = (
    code: IssueCode,
    severity: 'warning' | 'blocking',
    message: string,
    rows: { sheet: string; rowNo: number; detail: string; detailAr?: string }[],
  ) => {
    if (rows.length === 0) return
    issues.push({
      code,
      severity,
      message,
      count: rows.length,
      examples: rows.slice(0, 5).map((row) => ({ ...row, detailAr: row.detailAr ?? reasonAr(code, row.detail) })),
    })
  }

  const rejectedBatches = batchOutcomes.filter((o) => o.status === 'rejected')
  const rejectedMovements = movementOutcomes.filter((o) => o.status === 'rejected')
  const groupByCode = (rows: { code?: IssueCode; reason?: string; sheet: string; rowNo: number }[]) => {
    const groups = new Map<IssueCode, { sheet: string; rowNo: number; detail: string }[]>()
    for (const row of rows) {
      if (row.code === undefined || row.reason === undefined) continue
      const list = groups.get(row.code) ?? []
      list.push({ sheet: row.sheet, rowNo: row.rowNo, detail: row.reason })
      groups.set(row.code, list)
    }
    return groups
  }
  for (const [code, rows] of groupByCode(rejectedBatches)) {
    addIssue(code, 'blocking', 'rejected opening-inventory rows', rows)
  }
  for (const [code, rows] of groupByCode(rejectedMovements)) {
    addIssue(code, 'blocking', 'rejected movement rows', rows)
  }

  // The two permit columns hold the same value: that is the case where the row
  // cannot be read, and the only case worth listing. Both columns being numbers is
  // normal (a permit number and a permit-pass number are both numbers), so
  // flagging that would bury the real problem in 3,760 rows of noise.
  const ambiguousPermits = validMovements
    .filter((m) => m.permitNo !== null && m.permitPassNo !== null && m.permitNo === m.permitPassNo)
    .map((m) => ({
      sheet: m.sheet,
      rowNo: m.rowNo,
      detail: `both columns say "${m.permitNo}"`,
      detailAr: `العمودان يحملان القيمة "${m.permitNo}" نفسها`,
    }))
  addIssue('PERMIT_AMBIGUOUS', 'warning', 'rows where the permit and the permit-pass hold the same value', ambiguousPermits)

  // A production date after the movement date: imported, because a late entry is real.
  const productionAfter = validMovements
    .filter((m) => m.productionDate > m.movementDate)
    .map((m) => ({
      sheet: m.sheet,
      rowNo: m.rowNo,
      detail: `produced ${m.productionDate}, moved ${m.movementDate}`,
      detailAr: `الإنتاج ${m.productionDate}، والحركة ${m.movementDate}`,
    }))
  addIssue('PRODUCTION_AFTER_MOVEMENT', 'warning', 'rows whose production date is after the movement date', productionAfter)

  // The expiry column is not imported: it is recomputed. Every difference is listed.
  const expiryMismatch = validBatches
    .filter((b) => b.expiryDate !== '' && shelfLifeMonths.has(b.itemName))
    .filter((b) => addMonths(b.productionDate, shelfLifeMonths.get(b.itemName)!) !== b.expiryDate)
    .map((b) => ({
      sheet: b.sheet,
      rowNo: b.rowNo,
      detail: `${b.itemName}: sheet says ${b.expiryDate}, production ${b.productionDate} + ${shelfLifeMonths.get(b.itemName)} months says ${addMonths(b.productionDate, shelfLifeMonths.get(b.itemName)!)}`,
      detailAr: `${b.itemName}: الملف يقول ${b.expiryDate}، والإنتاج ${b.productionDate} + ${shelfLifeMonths.get(b.itemName)} شهرًا يقول ${addMonths(b.productionDate, shelfLifeMonths.get(b.itemName)!)}`,
    }))
  addIssue('EXPIRY_MISMATCH', 'warning', 'batches whose expiry does not match the shelf life', expiryMismatch)

  // The same movement written twice. Reported, never silently removed: two real
  // dispatches of the same quantity on the same day are possible.
  const seen = new Map<string, CleanMovement>()
  const duplicates: { sheet: string; rowNo: number; detail: string; detailAr?: string }[] = []
  for (const m of validMovements) {
    const key = [m.warehouseName, m.itemName, m.productionDate, m.movementDate, m.type, m.qty, m.permitNo].join('|')
    const first = seen.get(key)
    if (first !== undefined) {
      duplicates.push({
        sheet: m.sheet,
        rowNo: m.rowNo,
        detail: `same as ${first.sheet} row ${first.rowNo}`,
        detailAr: `مثل ${first.sheet} صف ${first.rowNo}`,
      })
    } else seen.set(key, m)
  }
  addIssue('DUPLICATE_MOVEMENT_ROW', 'warning', 'movement rows that look like a copy of an earlier row', duplicates)

  // Storekeepers are matched to users by the admin before commit (check R7).
  const storekeeperCounts = new Map<string, number>()
  for (const m of validMovements) {
    if (m.storekeeperName === null) continue
    storekeeperCounts.set(m.storekeeperName, (storekeeperCounts.get(m.storekeeperName) ?? 0) + 1)
  }
  const knownUsers = new Set(
    (await query<{ username: string }>('SELECT username FROM users WHERE is_active = true')).map((u) => text(u.username)),
  )
  const unmapped = [...storekeeperCounts.entries()].filter(([name]) => !knownUsers.has(name))
  addIssue(
    'STOREKEEPER_UNKNOWN',
    'blocking',
    'storekeeper names that must be mapped to a user before commit',
    unmapped.map(([name, count]) => ({
      sheet: 'سجل الحركات',
      rowNo: 0,
      detail: `${name}: ${count} rows`,
      detailAr: `${name}: ${count} صف`,
    })),
  )

  // ---- the totals the reconciliation will compare against.
  const byType: Record<string, number> = { inflow: 0, outflow: 0, return: 0, adjustment: 0 }
  const byChamber: Record<string, { inflow: number; outflow: number; return: number; adjustment: number }> = {}
  for (const m of validMovements) {
    byType[m.type] = (byType[m.type] ?? 0) + m.qty
    const chamber = (byChamber[m.warehouseName] ??= { inflow: 0, outflow: 0, return: 0, adjustment: 0 })
    chamber[m.type] += m.qty
  }

  const permitKeys = new Set(
    validMovements.filter((m) => m.permitNo !== null).map((m) => `${m.warehouseName}|${m.movementDate.slice(0, 4)}|${m.permitNo}`),
  )
  const destinationKeys = new Set(validMovements.flatMap((m) => (m.destinationName === null ? [] : [m.destinationName])))

  const sheets: SheetReport[] = workbook.sheets.map((sheet) => {
    if (sheet.kind === 'items') {
      const rows = itemOutcomes.length
      return {
        name: sheet.name,
        kind: 'items',
        dataRows: rows,
        validRows: validItems.length,
        rejectedRows: itemOutcomes.filter((o) => o.status === 'rejected').length,
        skippedRows: itemOutcomes.filter((o) => o.status === 'skipped').length,
      }
    }
    if (sheet.kind === 'chamber') {
      const mine = batchOutcomes.filter((o) => o.sheet === sheet.name)
      return {
        name: sheet.name,
        kind: 'chamber',
        dataRows: mine.length,
        validRows: mine.filter((o) => o.status === 'valid').length,
        rejectedRows: mine.filter((o) => o.status === 'rejected').length,
        skippedRows: mine.filter((o) => o.status === 'skipped').length,
      }
    }
    if (sheet.kind === 'movements') {
      return {
        name: sheet.name,
        kind: 'movements',
        dataRows: movementOutcomes.length,
        validRows: validMovements.length,
        rejectedRows: rejectedMovements.length,
        skippedRows: movementOutcomes.filter((o) => o.status === 'skipped').length,
      }
    }
    return { name: sheet.name, kind: 'ignored', dataRows: 0, validRows: 0, rejectedRows: 0, skippedRows: 0, note: sheet.note }
  })

  // ---- chambers the workbook names that the register does not have.
  const namedChambers = new Map<string, number>()
  for (const chamber of workbook.chambers) {
    namedChambers.set(chamber.warehouseName, (namedChambers.get(chamber.warehouseName) ?? 0) + chamber.rows.length)
  }
  for (const row of workbook.movements) {
    const name = text(row.cells[5])
    if (name !== '') namedChambers.set(name, (namedChambers.get(name) ?? 0) + 1)
  }
  const chamberFindings = analyseChambers(namedChambers, await loadExisting())

  const summary: ImportSummary = {
    chambers: chamberFindings,
    file: { name: input.fileName, sha256, byteSize: input.buffer.byteLength },
    sheets,
    counts: {
      items: validItems.length,
      chamberRows: validBatches.length,
      movementRows: movementOutcomes.length,
      validMovements: validMovements.length,
      rejectedMovements: rejectedMovements.length,
      validBatches: validBatches.length,
      rejectedBatches: rejectedBatches.length,
      distinctPermits: permitKeys.size,
      distinctDestinations: destinationKeys.size,
      distinctStorekeepers: storekeeperCounts.size,
    },
    workbookCurrent: Object.fromEntries(
      validBatches.map((b) => [`${b.warehouseName}|${b.itemName}|${b.productionDate}`, b.currentCartons]),
    ),
    workbookTotals: {
      chamberOriginalCartons: validBatches.reduce((sum, b) => sum + b.originalCartons, 0),
      chamberCurrentCartons: Math.round(validBatches.reduce((sum, b) => sum + b.currentCartons, 0) * 100) / 100,
      byType,
      byChamber,
    },
    storekeepers: [...storekeeperCounts.entries()].map(([name, rows]) => ({ name, rows })).sort((a, b) => b.rows - a.rows),
    issues,
  }

  // ---- the reconciliation, on the cleaned rows and the workbook's own figures.
  //
  // A preview has no live ledger to compare with, so every check here compares the
  // cleaned rows against a number the workbook computes for itself. That is the
  // question the owner is asking anyway: will the system hold the same numbers the
  // workbook does?
  const reconciliation = reconcilePreview({
    checks: workbook.checks,
    movements: {
      valid: movementOutcomes.flatMap((outcome) => {
        if (outcome.row === null) return []
        const sheetQty = parseNumber(outcome.cells[8])
        return [
          {
            movement: outcome.row,
            typeRaw: text(outcome.cells[4]),
            sheetQty: 'value' in sheetQty ? sheetQty.value : sheetQty.kind === 'zero' ? 0 : null,
          },
        ]
      }),
      rejected: rejectedMovements.map((o) => ({ cells: o.cells, typeRaw: text(o.cells[4]) })),
      skipped: movementOutcomes.filter((o) => o.status === 'skipped').length,
      rowsRead: movementOutcomes.length,
    },
    batches: {
      valid: validBatches,
      rejected: rejectedBatches.map((o) => ({ cells: o.cells, warehouseName: o.row?.warehouseName ?? text(o.cells[1]) })),
      rowsRead: batchOutcomes.length,
    },
    summary,
    issues,
  })

  // ---- store it. The run and its staging rows are the only writes.
  const token = randomUUID()
  const run = await queryOne<{ id: string; expires_at: Date }>(
    `INSERT INTO import_runs (token, file_name, file_sha256, byte_size, status, created_by, expires_at, summary, reconciliation)
     VALUES ($1, $2, $3, $4, 'preview', $5, now() + ($6 || ' hours')::interval, $7::jsonb, $8::jsonb)
     RETURNING id, expires_at`,
    [
      token,
      input.fileName,
      sha256,
      input.buffer.byteLength,
      input.actor.userId,
      String(PREVIEW_HOURS),
      JSON.stringify(summary),
      JSON.stringify(reconciliation),
    ],
  )
  if (run == null) throw errors.dbUnavailable()

  // Only rows that could be imported, or that were rejected for a reason, are
  // staged. A blank row, a repeated header, a total row or the note under a table
  // is skipped and counted in the summary: staging it as a rejection would put it
  // in the data quality report as if the owner had something to fix.
  await insertStagingItems(
    run.id,
    itemOutcomes.flatMap((outcome, index) =>
      outcome.status === 'skipped' ? [] : [{ ...workbook.items[index]!, outcome }],
    ),
  )
  await insertStagingBatches(
    run.id,
    batchOutcomes.filter((o) => o.status !== 'skipped').map((o) => ({
      sheet: o.sheet,
      rowNo: o.rowNo,
      cells: o.cells,
      row: o.row,
      status: o.status === 'valid' ? 'valid' : 'rejected',
      reason: o.reason,
      warehouseName: o.row?.warehouseName ?? text(o.cells[1]),
    })),
  )
  await insertStagingMovements(
    run.id,
    movementOutcomes.filter((o) => o.status !== 'skipped').map((o) => ({
      sheet: o.sheet,
      rowNo: o.rowNo,
      cells: o.cells,
      row: o.row,
      status: o.status === 'valid' ? 'valid' : 'rejected',
      reason: o.reason,
    })),
  )
  await insertIssues(run.id, issues)

  return { runId: run.id, token, expiresAt: run.expires_at.toISOString(), summary, reconciliation }
}

type ItemStaging = { sheet: string; rowNo: number; cells: unknown[]; outcome: ReturnType<typeof cleanItemRow> }
type BatchStaging = {
  sheet: string
  rowNo: number
  cells: unknown[]
  row: CleanBatch | null
  status: string
  reason?: string
  warehouseName: string
}
type MovementStaging = {
  sheet: string
  rowNo: number
  cells: unknown[]
  row: CleanMovement | null
  status: string
  reason?: string
}

/** The staging insert, one statement per 500 rows: a jsonb array is cheaper than
 *  thousands of round trips and keeps the whole preview inside one transaction. */
async function insertStagingItems(runId: string, rows: ItemStaging[]): Promise<void> {
  for (let start = 0; start < rows.length; start += 500) {
    const payload = rows.slice(start, start + 500).map((row) => ({
      sheet: row.sheet,
      rowNo: row.rowNo,
      raw: row.cells.map((cell) => text(cell)),
      nameRaw: text(row.cells[1]),
      categoryRaw: text(row.cells[2]),
      monthsRaw: text(row.cells[3]),
      unitRaw: text(row.cells[4]),
      parsed: row.outcome.status === 'valid' ? row.outcome.value : null,
      status: row.outcome.status === 'valid' ? 'valid' : 'rejected',
      rejectReason: row.outcome.status === 'valid' ? null : row.outcome.reason,
    }))
    await query(
      `INSERT INTO stg_item (run_id, sheet, row_no, raw, name_raw, category_raw, months_raw, unit_raw, parsed, status, reject_reason)
       SELECT $1::uuid, x->>'sheet', (x->>'rowNo')::int, x->'raw', x->>'nameRaw', x->>'categoryRaw', x->>'monthsRaw', x->>'unitRaw', x->'parsed', x->>'status', x->>'rejectReason'
       FROM jsonb_array_elements($2::jsonb) AS x`,
      [runId, JSON.stringify(payload)],
    )
  }
}

async function insertStagingBatches(runId: string, rows: BatchStaging[]): Promise<void> {
  for (let start = 0; start < rows.length; start += 500) {
    const payload = rows.slice(start, start + 500).map((row) => ({
      sheet: row.sheet,
      rowNo: row.rowNo,
      raw: row.cells.map((cell) => text(cell)),
      warehouseRaw: row.warehouseName,
      itemRaw: text(row.cells[1]),
      productionDateRaw: text(row.cells[2]),
      expiryRaw: text(row.cells[3]),
      originalRaw: text(row.cells[4]),
      currentRaw: text(row.cells[5]),
      palletsRaw: text(row.cells[6]),
      parsed: row.row,
      status: row.status,
      rejectReason: row.reason ?? null,
    }))
    await query(
      `INSERT INTO stg_batch (run_id, sheet, row_no, raw, warehouse_raw, item_raw, production_date_raw, expiry_raw, original_raw, current_raw, pallets_raw, parsed, status, reject_reason)
       SELECT $1::uuid, x->>'sheet', (x->>'rowNo')::int, x->'raw', x->>'warehouseRaw', x->>'itemRaw', x->>'productionDateRaw', x->>'expiryRaw', x->>'originalRaw', x->>'currentRaw', x->>'palletsRaw', x->'parsed', x->>'status', x->>'rejectReason'
       FROM jsonb_array_elements($2::jsonb) AS x`,
      [runId, JSON.stringify(payload)],
    )
  }
}

async function insertStagingMovements(runId: string, rows: MovementStaging[]): Promise<void> {
  for (let start = 0; start < rows.length; start += 500) {
    const payload = rows.slice(start, start + 500).map((row) => ({
      sheet: row.sheet,
      rowNo: row.rowNo,
      raw: row.cells.map((cell) => text(cell)),
      typeRaw: text(row.cells[4]),
      warehouseRaw: text(row.cells[5]),
      itemRaw: text(row.cells[6]),
      productionDateRaw: text(row.cells[7]),
      qtyRaw: text(row.cells[8]),
      permitNoRaw: text(row.cells[2]),
      permitPassRaw: text(row.cells[1]),
      destinationRaw: text(row.cells[9]),
      receiverRaw: text(row.cells[10]),
      storekeeperRaw: text(row.cells[11]),
      notesRaw: text(row.cells[12]),
      parsed: row.row,
      status: row.status,
      rejectReason: row.reason ?? null,
    }))
    await query(
      `INSERT INTO stg_movement (run_id, sheet, row_no, raw, type_raw, warehouse_raw, item_raw, production_date_raw, qty_raw, permit_no_raw, permit_pass_raw, destination_raw, receiver_raw, storekeeper_raw, notes_raw, parsed, status, reject_reason)
       SELECT $1::uuid, x->>'sheet', (x->>'rowNo')::numeric(14,3), x->'raw', x->>'typeRaw', x->>'warehouseRaw', x->>'itemRaw', x->>'productionDateRaw', x->>'qtyRaw', x->>'permitNoRaw', x->>'permitPassRaw', x->>'destinationRaw', x->>'receiverRaw', x->>'storekeeperRaw', x->>'notesRaw', x->'parsed', x->>'status', x->>'rejectReason'
       FROM jsonb_array_elements($2::jsonb) AS x`,
      [runId, JSON.stringify(payload)],
    )
  }
}

async function insertIssues(runId: string, issues: IssueReport[]): Promise<void> {
  const rows: Record<string, unknown>[] = []
  for (const issue of issues) {
    if (issue.examples.length === 0) {
      rows.push({ sheet: '', rowNo: null, severity: issue.severity, code: issue.code, message: `${issue.message} (${issue.count})`, detail: null })
      continue
    }
    for (const example of issue.examples) {
      rows.push({
        sheet: example.sheet,
        rowNo: example.rowNo === 0 ? null : example.rowNo,
        severity: issue.severity,
        code: issue.code,
        message: `${issue.message} (${issue.count} rows, example: ${example.detail})`,
        detail: example,
      })
    }
  }
  if (rows.length === 0) return
  await query(
    `INSERT INTO stg_issue (run_id, sheet, row_no, severity, code, message, detail)
     SELECT $1::uuid, x->>'sheet', (x->>'rowNo')::int, x->>'severity', x->>'code', x->>'message', x->'detail'
     FROM jsonb_array_elements($2::jsonb) AS x`,
    [runId, JSON.stringify(rows)],
  )
}

// ---------------------------------------------------------------------------
// Commit
// ---------------------------------------------------------------------------

export type CommitInput = {
  token: string
  actor: ImportActor
  /** Workbook storekeeper name → user id. Check R7 is only satisfied when every
   *  name the workbook uses is mapped. */
  storekeeperMap: Record<string, string>
  /** Import the valid rows even though some rows were rejected. */
  allowPartial: boolean
}

export type CommitResult = {
  runId: string
  imported: number
  rejected: number
  reconciliation: ReconcileResult
}

/** Finds or creates the items the workbook names, and their shelf-life version. */
async function ensureItems(
  items: CleanItem[],
  movements: CleanMovement[],
  batches: CleanBatch[],
  actor: ImportActor,
  runId: string,
): Promise<Map<string, { id: string; months: number }>> {
  const result = new Map<string, { id: string; months: number }>()

  // The first production date an item appears with: the shelf-life version is
  // effective from then, so a batch is always judged by the rule that was in
  // force when it was made (plan section 5.10).
  const firstProduction = new Map<string, string>()
  for (const row of [...batches, ...movements]) {
    const current = firstProduction.get(row.itemName)
    if (current === undefined || row.productionDate < current) firstProduction.set(row.itemName, row.productionDate)
  }

  for (const [index, item] of items.entries()) {
    const existing = await queryOne<{ id: string }>(
      `SELECT id FROM items WHERE regexp_replace(name_ar, '\\s+', ' ', 'g') = $1 LIMIT 1`,
      [item.name],
    )
    if (existing != null) {
      result.set(item.name, { id: existing.id, months: item.months })
      continue
    }

    // categories.name_ar has no unique constraint (migration 020), so a select
    // then insert is the only safe shape here; ON CONFLICT has nothing to match.
    const categoryName = item.category === '' ? 'غير مصنف' : item.category
    const category =
      (await queryOne<{ id: string }>(`SELECT id FROM categories WHERE name_ar = $1 LIMIT 1`, [categoryName])) ??
      (await queryOne<{ id: string }>(`INSERT INTO categories (name_ar) VALUES ($1) RETURNING id`, [categoryName]))
    if (category == null) throw errors.dbUnavailable()

    // The workbook has no item codes, so one is generated and can be renamed.
    let code = `EX-${String(index + 1).padStart(3, '0')}`
    let suffix = 1
    // queryOne returns undefined when nothing matches, so compare loosely: a
    // strict !== null test here loops forever.
    while ((await queryOne<{ id: string }>('SELECT id FROM items WHERE code = $1', [code])) != null) {
      code = `EX-${String(index + 1).padStart(3, '0')}-${suffix}`
      suffix += 1
    }

    const created = await queryOne<{ id: string }>(
      `INSERT INTO items (code, name_ar, category_id, unit, import_run_id) VALUES ($1, $2, $3, 'carton', $4) RETURNING id`,
      [code, item.name, category.id, runId],
    )
    if (created == null) throw errors.dbUnavailable()

    await query(
      `INSERT INTO item_shelf_life (item_id, months, effective_from, reason, created_by)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (item_id, effective_from) DO NOTHING`,
      [created.id, item.months, firstProduction.get(item.name) ?? todayInCairo(), 'استيراد من ملف Excel', actor.userId],
    )
    result.set(item.name, { id: created.id, months: item.months })
  }

  return result
}

/** One chamber, one transaction: a failure in chamber 7 leaves chambers 1–6 imported. */
/**
 * The balance of every batch in a chamber, from the ledger.
 *
 * The rule is that a balance IS the sum of its movements, whatever the sign: the
 * owner's decision is that stock may go negative and the app shows it, so a
 * balance is never floored at zero. GREATEST(SUM(...), 0) used to be here, and it
 * did the one thing this ledger must not do: a batch whose history came to -4
 * read as 0, and the shortage the owner wanted to see was hidden by the number
 * that was supposed to show it.
 *
 * A batch with no movements at all still gets a row (the LEFT JOIN): the row is
 * the batch's place in the ledger, and without it a zero-crate batch reads as a
 * missing batch the next time somebody dispatches from it.
 */
export async function recomputeChamberBalances(tx: Tx, warehouseId: string): Promise<void> {
  await tx.query(
    `INSERT INTO batch_balances (batch_id, qty_on_hand)
     SELECT b.id, COALESCE(SUM(m.qty_delta), 0)::numeric(14,3)
       FROM batches b
       LEFT JOIN movements m ON m.batch_id = b.id
      WHERE b.warehouse_id = $1
      GROUP BY b.id
     ON CONFLICT (batch_id) DO UPDATE SET qty_on_hand = EXCLUDED.qty_on_hand, row_version = batch_balances.row_version + 1, updated_at = now()`,
    [warehouseId],
  )
}

async function importChamber(
  tx: Tx,
  args: {
    warehouseId: string
    openingDate: string | null
    batches: CleanBatch[]
    movements: CleanMovement[]
    itemIds: Map<string, { id: string; months: number }>
    storekeeperMap: Record<string, string>
    actor: ImportActor
    /** The run that is creating these rows, so an undo can find them again. */
    runId: string
  },
): Promise<number> {
  // ---- permits: one row per number, shared by every movement that quotes it.
  const permitIds = new Map<string, string>()
  for (const movement of args.movements) {
    if (movement.permitNo === null) continue
    const year = Number(movement.movementDate.slice(0, 4))
    const key = `${year}|${movement.permitNo}`
    if (permitIds.has(key)) continue
    const permit = await tx.query<{ id: string }>(
      `INSERT INTO permits (warehouse_id, permit_year, permit_no, import_run_id)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (permit_year, permit_no) DO UPDATE SET permit_no = EXCLUDED.permit_no
       RETURNING id`,
      [args.warehouseId, year, movement.permitNo, args.runId],
    )
    permitIds.set(key, permit.rows[0]!.id)
  }

  // ---- destinations: created when the workbook names one the system does not have.
  const destinationIds = new Map<string, string>()
  for (const movement of args.movements) {
    if (movement.destinationName === null) continue
    if (destinationIds.has(movement.destinationName)) continue
    const existing = await tx.query<{ id: string }>(`SELECT id FROM destinations WHERE name_ar = $1 LIMIT 1`, [
      movement.destinationName,
    ])
    const id =
      existing.rows[0]?.id ??
      (
        await tx.query<{ id: string }>(`INSERT INTO destinations (name_ar) VALUES ($1) RETURNING id`, [
          movement.destinationName,
        ])
      ).rows[0]!.id
    destinationIds.set(movement.destinationName, id)
  }

  // ---- batches: the chamber sheet creates them, the movement log finds or creates them.
  const batchIds = new Map<string, string>()
  const ensureBatch = async (itemName: string, productionDate: string, pallets: number | null): Promise<string> => {
    const key = `${itemName}|${productionDate}`
    const known = batchIds.get(key)
    if (known !== undefined) return known

    const item = args.itemIds.get(itemName)
    if (item === undefined) throw errors.conflict('IMPORT_ITEM_MISSING', `Item ${itemName} was not created`)
    const expiryDate = addMonths(productionDate, item.months)

    const existing = await tx.query<{ id: string }>(
      `SELECT id FROM batches WHERE warehouse_id = $1 AND item_id = $2 AND production_date = $3::date`,
      [args.warehouseId, item.id, productionDate],
    )
    const id =
      existing.rows[0]?.id ??
      (
        await tx.query<{ id: string }>(
          `INSERT INTO batches (warehouse_id, item_id, production_date, expiry_date, shelf_life_months_at_creation, created_by, pallets, import_run_id)
           VALUES ($1, $2, $3::date, $4::date, $5, $6, $7, $8)
           RETURNING id`,
          [args.warehouseId, item.id, productionDate, expiryDate, item.months, args.actor.userId, pallets, args.runId],
        )
      ).rows[0]!.id
    batchIds.set(key, id)
    return id
  }

  let imported = 0

  /*
   * Every movement written from now on carries a number, opening balances
   * included: the manual opening balance issues one, so an imported one must
   * too. One document per import, the same way the run permit below works,
   * because the sheets are one operation and the series should not be spent on
   * them. It is `opening`, not `import`, so the register still says what it is.
   */
  const importDate = todayInCairo()
  const importYear = Number(importDate.slice(0, 4))
  const openingPermitId = args.batches.some((batch) => batch.originalCartons !== 0)
    ? await permitsRepo.insertIssued(tx, {
        permitYear: importYear,
        permitNo: await permitsRepo.nextPermitNumber(tx, importYear),
        permitDate: importDate,
        direction: 'inflow',
        origin: 'opening',
        storekeeperUserId: args.actor.userId,
        notes: 'رصيد افتتاحي — استيراد ملف',
        warehouseId: args.warehouseId,
      })
    : null

  // ---- the opening inventory, as movements, so the ledger explains the balance.
  for (const batch of args.batches) {
    const batchId = await ensureBatch(batch.itemName, batch.productionDate, batch.pallets)
    // A batch that opens at zero still exists; it just has no opening movement.
    if (batch.originalCartons === 0) continue
    const movementDate = args.openingDate ?? batch.productionDate
    const inserted = await tx.query(
      `INSERT INTO movements (batch_id, type, qty, qty_delta, movement_date, permit_id, storekeeper_user_id, reason, source, excel_row_ref, import_run_id)
       VALUES ($1, 'inflow', $2, $2, $3::date, $4, $5, $6, 'excel_import', $7, $8)
       ON CONFLICT (excel_row_ref) WHERE source = 'excel_import' DO NOTHING
       RETURNING id`,
      [batchId, batch.originalCartons, movementDate, openingPermitId, args.actor.userId, 'رصيد افتتاحي — جرد Excel', `${batch.sheet}!${batch.rowNo}`, args.runId],
    )
    imported += inserted.rowCount ?? 0
  }

  /*
   * Every movement carries a permit (owner, 2026-12-19). A workbook row that
   * names no number gets the run's own document, one per import rather than one
   * per row: the rows are one operation, and the series should not be spent on
   * them.
   */
  const runPermitId = args.movements.some((movement) => movement.permitNo === null)
    ? await permitsRepo.insertIssued(tx, {
        permitYear: importYear,
        permitNo: await permitsRepo.nextPermitNumber(tx, importYear),
        permitDate: importDate,
        direction: 'inflow',
        origin: 'import',
        storekeeperUserId: args.actor.userId,
        notes: 'استيراد ملف',
        warehouseId: args.warehouseId,
      })
    : null

  // ---- the movement log itself.
  for (const movement of args.movements) {
    const batchId = await ensureBatch(movement.itemName, movement.productionDate, null)
    const permitId =
      movement.permitNo === null
        ? runPermitId
        : permitIds.get(`${Number(movement.movementDate.slice(0, 4))}|${movement.permitNo}`) ?? null
    const destinationId = movement.destinationName === null ? null : destinationIds.get(movement.destinationName) ?? null
    const storekeeperId = movement.storekeeperName === null ? args.actor.userId : args.storekeeperMap[movement.storekeeperName] ?? null

    const inserted = await tx.query(
      `INSERT INTO movements (batch_id, type, qty, qty_delta, movement_date, permit_id, destination_id,
                              receiver_name, storekeeper_user_id, reason, approved_by, permit_ref_kind, source, excel_row_ref, recorded_at_device, import_run_id)
       VALUES ($1, $2::movement_type, $3, $4, $5::date, $6, $7, $8, $9, $10, $13, $14, 'excel_import', $11, $5::date + time '06:00', $12)
       ON CONFLICT (excel_row_ref) WHERE source = 'excel_import' DO NOTHING
       RETURNING id`,
      [
        batchId,
        movement.type,
        movement.qty,
        movement.qtyDelta,
        movement.movementDate,
        permitId,
        destinationId,
        movement.receiverName,
        storekeeperId,
        // An adjustment needs a reason and an approver (CHECK in migration 040).
        // The workbook row's own note is the reason; the admin running the import
        // is the approver, because he is the one accepting the row.
        movement.type === 'adjustment' ? movement.notes ?? 'تسويه من ملف Excel' : movement.notes,
        `${movement.sheet}!${movement.rowNo}`,
        args.runId,
        movement.type === 'adjustment' ? args.actor.userId : null,
        movement.permitRefKind,
      ],
    )
    imported += inserted.rowCount ?? 0
  }

  // ---- balances: the ledger is the truth, so the balance is exactly its sum.
  await recomputeChamberBalances(tx, args.warehouseId)

  return imported
}

/**
 * Commits a previewed run: one transaction per chamber, then the reconciliation.
 *
 * A chamber that fails rolls back on its own; the chambers before it stay
 * imported, and because every row carries excel_row_ref, re-running the commit
 * finishes the job instead of duplicating what already landed.
 */
export async function commit(input: CommitInput): Promise<CommitResult> {
  const run = await queryOne<{ id: string; status: string; expires_at: Date; summary: ImportSummary }>(
    `SELECT id, status, expires_at, summary FROM import_runs WHERE token = $1`,
    [input.token],
  )
  if (run == null) throw errors.notFound('import preview')
  if (run.status !== 'preview') {
    throw errors.conflict('IMPORT_ALREADY_COMMITTED', 'This preview has already been committed', { runId: run.id })
  }
  if (new Date(run.expires_at).getTime() < Date.now()) {
    throw errors.conflict('IMPORT_TOKEN_EXPIRED', 'This preview has expired; upload the workbook again')
  }

  const summary = run.summary
  const movements = (
    await query<{ parsed: CleanMovement }>(`SELECT parsed FROM stg_movement WHERE run_id = $1 AND status = 'valid' ORDER BY sheet, row_no`, [run.id])
  ).map((row) => row.parsed)
  const batches = (
    await query<{ parsed: CleanBatch }>(`SELECT parsed FROM stg_batch WHERE run_id = $1 AND status = 'valid' ORDER BY sheet, row_no`, [run.id])
  ).map((row) => row.parsed)
  const items = (
    await query<{ parsed: CleanItem }>(`SELECT parsed FROM stg_item WHERE run_id = $1 AND status = 'valid' ORDER BY row_no`, [run.id])
  ).map((row) => row.parsed)

  if (!input.allowPartial && summary.counts.rejectedMovements + summary.counts.rejectedBatches > 0) {
    throw errors.conflict('IMPORT_ROWS_REJECTED', 'The preview has rejected rows; fix them or commit with allowPartial', {
      rejectedMovements: summary.counts.rejectedMovements,
      rejectedBatches: summary.counts.rejectedBatches,
    })
  }

  const names = new Set(movements.flatMap((movement) => (movement.storekeeperName === null ? [] : [movement.storekeeperName])))

  // A user whose full name is the name in the workbook IS that storekeeper, so the
  // link is made here without asking: the admin only has to map the names that
  // have no user yet. The explicit map from the screen wins when both exist.
  const storekeeperMap: Record<string, string> = { ...input.storekeeperMap }
  const usersByName = await query<{ id: string; full_name: string }>(
    'SELECT id, full_name FROM users WHERE is_active = true',
  )
  const byFullName = new Map(usersByName.map((row) => [text(row.full_name), row.id]))
  for (const name of names) {
    if (storekeeperMap[name] !== undefined) continue
    const id = byFullName.get(text(name))
    if (id !== undefined) storekeeperMap[name] = id
  }

  const unmapped = [...names].filter((name) => storekeeperMap[name] === undefined)
  if (unmapped.length > 0) {
    throw errors.conflict('STOREKEEPER_UNMAPPED', 'Every storekeeper name in the workbook must be mapped to a user', {
      names: unmapped,
    })
  }
  const mappedIds = [...new Set(Object.values(storekeeperMap))]
  if (mappedIds.length > 0) {
    const found = await query<{ id: string }>('SELECT id FROM users WHERE id = ANY($1::uuid[])', [mappedIds])
    if (found.length !== mappedIds.length) {
      throw errors.validationFailed([{ path: 'storekeeperMap', message: 'one of the mapped user ids does not exist' }])
    }
  }

  const itemIds = await ensureItems(items, movements, batches, input.actor, run.id)

  const warehouses = await loadWarehouses()
  const openingDates = new Map<string, string | null>()
  for (const sheet of summary.sheets) {
    if (sheet.kind === 'chamber') openingDates.set(sheet.name, null)
  }

  const byChamber = new Map<string, { batches: CleanBatch[]; movements: CleanMovement[] }>()
  for (const batch of batches) {
    const group = byChamber.get(batch.warehouseName) ?? { batches: [], movements: [] }
    group.batches.push(batch)
    byChamber.set(batch.warehouseName, group)
  }
  for (const movement of movements) {
    const group = byChamber.get(movement.warehouseName) ?? { batches: [], movements: [] }
    group.movements.push(movement)
    byChamber.set(movement.warehouseName, group)
  }

  // One transaction for the whole run. A failure anywhere (a check that cannot
  // tie, a constraint, a dropped connection) leaves the database exactly as it was
  // instead of a half-written import that looks like data.
  const { imported, reconciliation } = await withTransaction(async (tx) => {
    let count = 0
    for (const [chamberName, group] of byChamber) {
      const warehouse = warehouses.get(text(chamberName))
      if (warehouse === undefined) throw errors.conflict('IMPORT_CHAMBER_UNKNOWN', `Chamber ${chamberName} is not in the register`)

      count += await importChamber(tx, {
        runId: run.id,
        warehouseId: warehouse.id,
        openingDate: openingDates.get(chamberName) ?? null,
        batches: group.batches,
        movements: group.movements,
        itemIds,
        storekeeperMap,
        actor: input.actor,
      })
    }

    await recordNegativeBatches(tx, run.id, batches)
    // The transaction's rows, not the pool's: the checks must see what this run is
    // about to write.
    const txRows = (async (sql: string, params?: unknown[]) => (await tx.query(sql, params)).rows) as typeof query
    const checks = await reconcileRun(run.id, summary, txRows)
    await tx.query(
      `UPDATE import_runs SET status = 'committed', committed_at = now(), reconciliation = $2::jsonb WHERE id = $1`,
      [run.id, JSON.stringify(checks)],
    )
    return { imported: count, reconciliation: checks }
  })

  await withTransaction(async (tx) =>
    appendAudit(tx, {
      actorUserId: input.actor.userId,
      roleAtTime: input.actor.role,
      action: 'import.committed',
      entity: 'import_run',
      entityId: run.id,
      after: {
        file: summary.file,
        imported,
        rejectedMovements: summary.counts.rejectedMovements,
        reconciliationFailed: reconciliation.failed,
      },
      requestId: input.actor.requestId,
      deviceId: input.actor.deviceId,
    }),
  )

  return { runId: run.id, imported, rejected: summary.counts.rejectedMovements, reconciliation }
}

/** Every batch whose ledger sum is negative, with the sheet's figure, left pending. */
async function recordNegativeBatches(tx: Tx, runId: string, batches: CleanBatch[]): Promise<void> {
  const sheetCurrent = new Map<string, number>()
  for (const batch of batches) {
    sheetCurrent.set(`${batch.warehouseName}|${batch.itemName}|${batch.productionDate}`, batch.currentCartons)
  }

  const negative = (await tx.query<{ batch_id: string; chamber: string; item: string; production_date: string; ledger: string }>(
    `SELECT b.id AS batch_id, w.name_ar AS chamber, i.name_ar AS item, b.production_date::text AS production_date,
            SUM(m.qty_delta)::text AS ledger
       FROM movements m
       JOIN batches b ON b.id = m.batch_id
       JOIN warehouses w ON w.id = b.warehouse_id
       JOIN items i ON i.id = b.item_id
      WHERE m.source = 'excel_import' AND m.import_run_id = $1
      GROUP BY b.id, w.name_ar, i.name_ar, b.production_date
     HAVING SUM(m.qty_delta) < 0`,
    [runId],
  )).rows

  for (const row of negative) {
    const key = `${row.chamber}|${row.item}|${row.production_date}`
    await tx.query(
      `INSERT INTO batch_resolutions (run_id, batch_id, excel_qty, ledger_qty, resolution)
       VALUES ($1, $2, $3, $4, 'pending')
       ON CONFLICT (run_id, batch_id) DO NOTHING`,
      [runId, row.batch_id, sheetCurrent.get(key) ?? 0, Number(row.ledger)],
    )
  }
}

// ---------------------------------------------------------------------------
// Reading a run back
// ---------------------------------------------------------------------------

export type RunRow = {
  id: string
  status: string
  fileName: string
  fileSha256: string
  byteSize: number
  createdAt: Date
  committedAt: Date | null
  summary: ImportSummary
  reconciliation: ReconcileResult | null
}

/**
 * One page of the import runs, newest first.
 *
 * The list used to answer a bare array capped at 20 with no cursor, so the
 * twenty-first run was simply not on the screen and there was no way to reach
 * it. It now pages by number and says how many runs there are.
 */
export async function listRuns(input: { limit: number; page: number }): Promise<{
  data: Array<Omit<RunRow, 'summary' | 'reconciliation'>>
  page: { page: number; limit: number; total: number; hasMore: boolean }
}> {
  const offset = (input.page - 1) * input.limit

  const rows = await query<Omit<RunRow, 'summary' | 'reconciliation'>>(
    `SELECT id, status, file_name AS "fileName", file_sha256 AS "fileSha256", byte_size AS "byteSize",
            created_at AS "createdAt", committed_at AS "committedAt"
       FROM import_runs
      ORDER BY created_at DESC, id DESC
      LIMIT $1 OFFSET $2`,
    [input.limit, offset],
  )

  const counted = await query<{ total: number }>('SELECT count(*)::int AS total FROM import_runs')
  const total = counted[0]?.total ?? 0

  return {
    data: rows,
    page: { page: input.page, limit: input.limit, total, hasMore: offset + rows.length < total },
  }
}

export async function getRun(id: string): Promise<RunRow & { rejected: unknown[]; issues: unknown[] }> {
  const run = await queryOne<RunRow>(
    `SELECT id, status, file_name AS "fileName", file_sha256 AS "fileSha256", byte_size AS "byteSize",
            created_at AS "createdAt", committed_at AS "committedAt", summary, reconciliation
       FROM import_runs WHERE id = $1`,
    [id],
  )
  if (run == null) throw errors.notFound('import run')

  const rejectedRaw = await query<{ kind: string; sheet: string; rowNo: number; reason: string | null; raw: unknown }>(
    `SELECT 'movement' AS kind, sheet, row_no AS "rowNo", reject_reason AS reason, raw FROM stg_movement WHERE run_id = $1 AND status = 'rejected'
     UNION ALL
     SELECT 'batch' AS kind, sheet, row_no AS "rowNo", reject_reason AS reason, raw FROM stg_batch WHERE run_id = $1 AND status = 'rejected'
     UNION ALL
     SELECT 'item' AS kind, sheet, row_no AS "rowNo", reject_reason AS reason, raw FROM stg_item WHERE run_id = $1 AND status = 'rejected'
     ORDER BY sheet, "rowNo"`,
    [id],
  )
  const issues = await query(
    `SELECT sheet, row_no AS "rowNo", severity, code, message FROM stg_issue WHERE run_id = $1 ORDER BY id`,
    [id],
  )
  // Each refusal also travels in Arabic: an Arabic screen shows that one, so a
  // rejected row is never explained in English in the middle of an Arabic list.
  const rejected = rejectedRaw.map((row) => ({
    ...row,
    reasonAr: row.reason === null ? null : reasonArFromText(row.reason),
  }))
  return { ...run, rejected, issues }
}

/** The negative batches of a run, with the sheet figure and what was decided. */
export async function negativeBatches(runId: string) {
  return query(
    `SELECT br.batch_id AS "batchId", w.name_ar AS chamber, i.name_ar AS item, b.production_date::text AS "productionDate",
            br.excel_qty::float8 AS "excelQty", br.ledger_qty::float8 AS "ledgerQty",
            br.counted_qty AS "countedQty", br.resolution, br.reason, br.movement_id AS "movementId",
            br.decided_at AS "decidedAt"
       FROM batch_resolutions br
       JOIN batches b ON b.id = br.batch_id
       JOIN warehouses w ON w.id = b.warehouse_id
       JOIN items i ON i.id = b.item_id
      WHERE br.run_id = $1
      ORDER BY w.name_ar, i.name_ar, b.production_date`,
    [runId],
  )
}
