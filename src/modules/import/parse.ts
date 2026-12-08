/**
 * Reading the workbook into rows (plan section 11.3, step 1).
 *
 * This file decides nothing about the data. It finds the sheets, finds the header
 * row in each one (the real workbook puts it on row 2 or row 4 depending on the
 * sheet), and hands back rows with their sheet name and row number so every later
 * message can say "سجل الحركات, row 2,933".
 *
 * The sheets are recognised by their header cells rather than by their position,
 * because the workbook has nineteen of them and the order is the owner's to
 * change. A sheet that looks like nothing is listed as ignored with its name, so
 * a new sheet in next month's workbook shows up in the report instead of
 * disappearing.
 */
import ExcelJS from 'exceljs'
import { text } from './clean.js'

export type RawRow = { sheet: string; rowNo: number; cells: unknown[]; headerRepeated?: boolean }

export type RawSheet = {
  name: string
  kind: 'items' | 'chamber' | 'movements' | 'ignored'
  note?: string
}

export type RawChamber = {
  sheet: string
  warehouseName: string
  openingDate: string | null
  supervisor: string | null
  rows: RawRow[]
}

export type RawWorkbook = {
  sheets: RawSheet[]
  items: RawRow[]
  chambers: RawChamber[]
  movements: RawRow[]
  /** The workbook's own summary figures, used as the other side of the
   *  reconciliation checks. The owner's workbook already computes these; reading
   *  them is how the import is compared with what he sees, not with itself. */
  checks: WorkbookChecks
}

export type WorkbookChecks = {
  /** ملخص الحركات: operations and cartons per movement type, and the total row. */
  pivotByType: { label: string; operations: number | null; cartons: number | null }[]
  pivotTotal: { operations: number | null; cartons: number | null } | null
  /** متابعة الصلاحيات: the current cartons per chamber, as the workbook has them. */
  chamberStock: { chamber: string; currentCartons: number | null }[]
  chamberStockTotal: number | null
}

/** A number the workbook stores as a formula result. Excel keeps the last
 *  calculated value next to the formula; where it does not, there is nothing to
 *  compare with and null is the honest answer. */
export function cachedNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (value !== null && typeof value === 'object' && 'result' in (value as object)) {
    const result = (value as { result?: unknown }).result
    if (typeof result === 'number' && Number.isFinite(result)) return result
  }
  return null
}

function readChecks(workbook: ExcelJS.Workbook): WorkbookChecks {
  const checks: WorkbookChecks = { pivotByType: [], pivotTotal: null, chamberStock: [], chamberStockTotal: null }

  // ملخص الحركات: a small pivot of the movement log.
  const summary = workbook.worksheets.find((sheet) => findHeaderRow(sheet, ['نوع الحركة', 'عدد العمليات']) !== null)
  if (summary) {
    const header = findHeaderRow(summary, ['نوع الحركة', 'عدد العمليات'])!
    for (let r = header + 1; r <= summary.rowCount; r += 1) {
      const label = text(summary.getRow(r).getCell(1).value)
      if (label === '') break
      const operations = cachedNumber(summary.getRow(r).getCell(2).value)
      const cartons = cachedNumber(summary.getRow(r).getCell(3).value)
      if (label === 'الإجمالي') {
        checks.pivotTotal = { operations, cartons }
        continue
      }
      checks.pivotByType.push({ label, operations, cartons })
    }
  }

  // متابعة الصلاحيات: current stock per chamber, the same figure the chamber
  // sheets total, kept in a second place by the workbook itself.
  const follow = workbook.worksheets.find((sheet) => {
    const limit = Math.min(sheet.rowCount, 40)
    for (let r = 1; r <= limit; r += 1) {
      const values = rowCells(sheet.getRow(r), Math.min(sheet.columnCount, MAX_COLUMNS)).map((v) => text(v))
      if (values[0] === 'العنبر' && values[1] === 'إجمالي الدفعات') return true
    }
    return false
  })
  if (follow) {
    let header = 0
    for (let r = 1; r <= Math.min(follow.rowCount, 40); r += 1) {
      const values = rowCells(follow.getRow(r), Math.min(follow.columnCount, MAX_COLUMNS)).map((v) => text(v))
      if (values[0] === 'العنبر' && values[1] === 'إجمالي الدفعات') { header = r; break }
    }
    for (let r = header + 1; r <= follow.rowCount; r += 1) {
      const chamber = text(follow.getRow(r).getCell(1).value)
      if (chamber === '') break
      checks.chamberStock.push({ chamber, currentCartons: cachedNumber(follow.getRow(r).getCell(7).value) })
    }
    // The status block above the chamber table carries the grand total.
    for (let r = 1; r <= header; r += 1) {
      if (text(follow.getRow(r).getCell(1).value) === 'الإجمالي الكلي') {
        checks.chamberStockTotal = cachedNumber(follow.getRow(r).getCell(3).value)
      }
    }
  }

  return checks
}

/** How far down to look for the header row. */
const HEADER_SEARCH_ROWS = 12
/** The chamber sheet in the real workbook reports 16,384 columns; only the first
 *  twenty can hold data, and reading the rest is slow and pointless. */
const MAX_COLUMNS = 20

function rowCells(row: ExcelJS.Row, columnCount: number): unknown[] {
  const cells: unknown[] = []
  for (let c = 1; c <= columnCount; c += 1) cells.push(row.getCell(c).value)
  return cells
}

function findHeaderRow(sheet: ExcelJS.Worksheet, required: string[]): number | null {
  const limit = Math.min(sheet.rowCount, HEADER_SEARCH_ROWS)
  for (let r = 1; r <= limit; r += 1) {
    const values = rowCells(sheet.getRow(r), Math.min(sheet.columnCount, MAX_COLUMNS)).map((v) => text(v))
    if (required.every((word) => values.some((v) => v === word))) return r
  }
  return null
}

/** The chamber sheets carry their opening date and supervisor above the table. */
function readChamberMeta(sheet: ExcelJS.Worksheet, headerRow: number): { openingDate: string | null; supervisor: string | null } {
  let openingDate: string | null = null
  let supervisor: string | null = null
  const limit = Math.min(headerRow, 6)
  for (let r = 1; r <= limit; r += 1) {
    const values = rowCells(sheet.getRow(r), Math.min(sheet.columnCount, MAX_COLUMNS))
    values.forEach((value, index) => {
      const label = text(value)
      if (label === 'تاريخ الجرد الأساسي') {
        const next = values[index + 1]
        if (next instanceof Date) openingDate = next.toISOString().slice(0, 10)
      }
      if (label.startsWith('تحت اشرف') || label.startsWith('تحت إشراف')) {
        const next = text(values[index + 1])
        if (next !== '') supervisor = next
      }
    })
  }
  return { openingDate, supervisor }
}

/** Sheet names that are chambers: 'عنبر 1' … 'عنبر 10'. The template sheet
 *  ('نموذج عنبر') has the same table but is not a chamber. */
const CHAMBER_NAME = /^عنبر\s*\d+$/

export async function readWorkbook(buffer: Buffer): Promise<RawWorkbook> {
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer)

  const sheets: RawSheet[] = []
  const items: RawRow[] = []
  const chambers: RawChamber[] = []
  const movements: RawRow[] = []

  workbook.worksheets.forEach((sheet) => {
    const name = text(sheet.name)
    const columnCount = Math.min(sheet.columnCount || 1, MAX_COLUMNS)

    if (CHAMBER_NAME.test(name)) {
      const headerRow = findHeaderRow(sheet, ['م', 'الصنف', 'تاريخ الانتاج'])
      if (headerRow === null) {
        sheets.push({ name, kind: 'ignored', note: 'chamber sheet without a recognisable table' })
        return
      }
      const rows: RawRow[] = []
      for (let r = headerRow + 1; r <= sheet.rowCount; r += 1) {
        rows.push({ sheet: name, rowNo: r, cells: rowCells(sheet.getRow(r), columnCount) })
      }
      chambers.push({ sheet: name, warehouseName: name, ...readChamberMeta(sheet, headerRow), rows })
      sheets.push({ name, kind: 'chamber' })
      return
    }

    if (findHeaderRow(sheet, ['تاريخ الحركة']) !== null) {
      const headerRow = findHeaderRow(sheet, ['تاريخ الحركة'])!
      const rows: RawRow[] = []
      for (let r = headerRow + 1; r <= sheet.rowCount; r += 1) {
        const cells = rowCells(sheet.getRow(r), columnCount)
        // A second header row inside the table happens when the owner copies
        // rows around; it is skipped and counted rather than rejected.
        const headerRepeated = text(cells[1]) === 'اذن عبور' || text(cells[2]) === 'رقم الإذن'
        rows.push({ sheet: name, rowNo: r, cells, headerRepeated })
      }
      movements.push(...rows)
      sheets.push({ name, kind: 'movements' })
      return
    }

    if (findHeaderRow(sheet, ['اسم الصنف', 'مدة الصلاحية (أشهر)']) !== null) {
      const headerRow = findHeaderRow(sheet, ['اسم الصنف', 'مدة الصلاحية (أشهر)'])!
      for (let r = headerRow + 1; r <= sheet.rowCount; r += 1) {
        items.push({ sheet: name, rowNo: r, cells: rowCells(sheet.getRow(r), columnCount) })
      }
      sheets.push({ name, kind: 'items' })
      return
    }

    sheets.push({ name, kind: 'ignored', note: 'no table this importer reads' })
  })

  return { sheets, items, chambers, movements, checks: readChecks(workbook) }
}
