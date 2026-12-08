/**
 * The cleaning rules (plan section 11.2), as pure functions.
 *
 * Nothing here touches the database, the clock or a random number: a row plus the
 * context it is checked against gives the same answer every time, which is what
 * makes the rules testable and the preview repeatable.
 *
 * Every rule that rejects a row says why in words the owner can act on, because
 * the rejected list is the thing he fixes in Excel and uploads again.
 */
import type { CleanBatch, CleanItem, CleanMovement, CleanedRow, IssueCode } from './types.js'

/** The master data a workbook row is checked against. */
export type CleanContext = {
  /** Item names from the items sheet, normalised (trimmed, spaces collapsed). */
  itemNames: Set<string>
  /** Chamber names known to the system, normalised: 'عنبر 3'. */
  warehouseNames: Set<string>
  /** Item name → shelf life in months, from the items sheet. */
  shelfLifeMonths: Map<string, number>
}

/**
 * A cell as text: trimmed, internal whitespace collapsed, Arabic-Indic digits
 * turned into Western ones.
 *
 * The workbook has trailing spaces in item names ('سمانه الطيب ') and permit
 * numbers typed in Arabic-Indic digits. Without this the same item looks like two
 * items and the same permit looks like two permits.
 */
export function text(value: unknown): string {
  if (value === null || value === undefined) return ''
  let out: string
  if (typeof value === 'string') out = value
  else if (typeof value === 'number') out = String(value)
  else if (value instanceof Date) out = value.toISOString()
  else if (typeof value === 'object' && 'richText' in (value as Record<string, unknown>)) {
    const parts = (value as { richText: { text: string }[] }).richText
    out = parts.map((p) => p.text).join('')
  } else if (typeof value === 'object' && 'result' in (value as Record<string, unknown>)) {
    // A formula cell: use what the formula produced, not the formula text.
    return text((value as { result: unknown }).result)
  } else if (typeof value === 'object' && 'text' in (value as Record<string, unknown>)) {
    out = String((value as { text: unknown }).text)
  } else if (typeof value === 'object' && 'error' in (value as Record<string, unknown>)) {
    // An error cell (#DIV/0!, #VALUE!). It is reported as text so the row says
    // what Excel said instead of "[object Object]".
    out = String((value as { error: unknown }).error)
  } else if (typeof value === 'object') {
    // A formula with no cached result (the real workbook's current-cartons
    // column is one). There is nothing to read, so the cell reads as empty and
    // the value is computed from the movement log instead.
    out = ''
  } else out = String(value)

  return out
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)) // ٠-٩
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0)) // ۰-۹
    .replace(/[\u200b-\u200f\u202a-\u202e]/g, '') // zero-width and bidi marks
    .replace(/\s+/g, ' ')
    .trim()
}

/** Numbers, and the three things a quantity can be wrong about. */
export type ParsedNumber =
  | { kind: 'int'; value: number }
  | { kind: 'fraction'; value: number }
  | { kind: 'negative'; value: number }
  | { kind: 'zero' }
  | { kind: 'missing' }
  | { kind: 'text'; raw: string }

export function parseNumber(value: unknown): ParsedNumber {
  if (value === null || value === undefined || value === '') return { kind: 'missing' }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { kind: 'text', raw: String(value) }
    if (value < 0) return { kind: 'negative', value }
    if (value === 0) return { kind: 'zero' }
    return Number.isInteger(value) ? { kind: 'int', value } : { kind: 'fraction', value }
  }
  const raw = text(value)
  if (raw === '') return { kind: 'missing' }
  // '1,644' and '1 644' are both numbers a person typed.
  const cleaned = raw.replace(/[,\s]/g, '')
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return { kind: 'text', raw }
  const n = Number(cleaned)
  if (n < 0) return { kind: 'negative', value: n }
  if (n === 0) return { kind: 'zero' }
  return Number.isInteger(n) ? { kind: 'int', value: n } : { kind: 'fraction', value: n }
}

/** A date, parsed explicitly, with the ambiguous case named rather than guessed. */
export type ParsedDate = { iso: string | null; ambiguous: boolean; raw: string }

const EXCEL_EPOCH_UTC = Date.UTC(1899, 11, 30)

function isoFromParts(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const d = new Date(Date.UTC(year, month - 1, day))
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null
  return d.toISOString().slice(0, 10)
}

export function parseDate(value: unknown): ParsedDate {
  const raw = value instanceof Date ? value.toISOString() : text(value)
  if (value instanceof Date) {
    // exceljs hands back a Date at UTC midnight for a date cell.
    return { iso: value.toISOString().slice(0, 10), ambiguous: false, raw }
  }
  if (typeof value === 'number' && value > 20000 && value < 60000) {
    // An Excel serial number: days since 1899-12-30.
    const ms = EXCEL_EPOCH_UTC + Math.round(value) * 86_400_000
    return { iso: new Date(ms).toISOString().slice(0, 10), ambiguous: false, raw }
  }
  if (raw === '') return { iso: null, ambiguous: false, raw }

  // yyyy-mm-dd (and yyyy/mm/dd), the unambiguous form.
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(raw)
  if (isoMatch) {
    return { iso: isoFromParts(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3])), ambiguous: false, raw }
  }

  // dd-mm-yyyy or mm-dd-yyyy: the workbook uses day first, and a date where both
  // numbers are ≤ 12 cannot be told apart by looking at it, so it is flagged.
  const twoPart = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(raw)
  if (twoPart) {
    const a = Number(twoPart[1])
    const b = Number(twoPart[2])
    const year = Number(twoPart[3])
    const dayFirst = isoFromParts(year, b, a)
    const ambiguous = a <= 12 && b <= 12 && a !== b
    return { iso: dayFirst, ambiguous, raw }
  }

  return { iso: null, ambiguous: false, raw }
}

/** The workbook's type words, mapped to the ledger's types. */
export function mapType(raw: string): CleanMovement['type'] | null {
  const value = text(raw)
  if (value === '') return null
  if (/^(صادر|خروج|صرف)/.test(value)) return 'outflow'
  if (/^(وارد|توريد|ادخال|إدخال)/.test(value)) return 'inflow'
  if (/^مرتجع/.test(value)) return 'return'
  if (/^(تسويه|تسوية|تعديل)/.test(value)) return 'adjustment'
  return null
}

/** A permit number is a number a person wrote: digits, sometimes with a dash. */
export function looksLikePermitNo(raw: string): boolean {
  const value = text(raw)
  return /^\d{1,10}$/.test(value) || /^\d{1,6}-\d{1,6}$/.test(value)
}

/** The value Excel last calculated for a formula cell, or null when it has none. */
function cachedResult(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (value !== null && typeof value === 'object' && 'result' in (value as object)) {
    const result = (value as { result?: unknown }).result
    if (typeof result === 'number' && Number.isFinite(result)) return result
  }
  return null
}

const SKIP_ITEM_NAMES = new Set(['المجموع', 'الاجمالي', 'الإجمالي', 'اجمالي', 'إجمالي'])

/**
 * An item row from the items sheet.
 *
 * The items sheet is master data, so a row that cannot be read is a blocking
 * issue: every chamber row is matched against it.
 */
export function cleanItemRow(raw: { sheet: string; rowNo: number; cells: unknown[] }): CleanedRow<CleanItem> {
  const name = text(raw.cells[1])
  if (name === '') {
    return { status: 'skipped', code: 'BLANK_ROW', reason: 'row has no item name' }
  }
  const months = parseNumber(raw.cells[3])
  if (months.kind !== 'int' || months.value <= 0 || months.value > 120) {
    return { status: 'rejected', code: 'SHELF_LIFE_MISSING', reason: `shelf life "${text(raw.cells[3])}" is not a number of months` }
  }
  return {
    status: 'valid',
    value: {
      sheet: raw.sheet,
      rowNo: raw.rowNo,
      name,
      category: text(raw.cells[2]),
      months: months.value,
      unit: text(raw.cells[4]) || 'كرتون',
    },
  }
}

/**
 * A batch row from a chamber sheet: the opening inventory.
 *
 * Rows that are not batches are skipped rather than rejected: the sheets carry a
 * total row ('المجموع'), numbered but empty rows, and instruction notes under the
 * table. Reporting those as errors would bury the real errors.
 */
export function cleanBatchRow(
  raw: { sheet: string; rowNo: number; warehouseName: string; cells: unknown[]; movementEffect: number },
  ctx: CleanContext,
): CleanedRow<CleanBatch> {
  const itemName = text(raw.cells[1])
  if (itemName === '') return { status: 'skipped', code: 'BLANK_ROW', reason: 'row has no item' }
  if (SKIP_ITEM_NAMES.has(itemName)) return { status: 'skipped', code: 'TOTAL_ROW', reason: 'total row' }

  // The instruction notes under the table are one sentence in a cell merged across
  // the whole row, so the same text lands in the item column and in the cartons
  // column. A note is recognised by that repeat, or by a sentence where a name
  // should be. Checked before the item master, because a sentence is not an item
  // and reporting it as an unknown item buries the real unknowns.
  const noteLike =
    itemName.length > 60 ||
    itemName === text(raw.cells[4]) ||
    (parseDate(raw.cells[2]).iso === null && parseNumber(raw.cells[4]).kind === 'missing')
  if (noteLike) {
    return { status: 'skipped', code: 'NOTE_ROW', reason: 'note under the table' }
  }

  if (!ctx.itemNames.has(itemName)) {
    return { status: 'rejected', code: 'ITEM_UNKNOWN', reason: `item "${itemName}" is not in the items sheet` }
  }
  if (!ctx.warehouseNames.has(raw.warehouseName)) {
    return {
      status: 'rejected',
      code: 'CHAMBER_NOT_IN_REGISTER',
      reason: `chamber "${raw.warehouseName}" is not in the register`,
    }
  }

  const production = parseDate(raw.cells[2])
  if (production.iso === null) {
    return { status: 'rejected', code: 'PRODUCTION_DATE_MISSING', reason: `production date "${production.raw}" cannot be read` }
  }
  const expiry = parseDate(raw.cells[3])

  const original = parseNumber(raw.cells[4])
  // A zero here is allowed and meaningful: the batch exists with nothing left in
  // it. It produces no opening movement, because a movement of zero is not a
  // movement (the same rule the opening count uses).
  // A zero here is allowed and meaningful: the batch exists with nothing left in
  // it. A fraction is data, not an error: the owner corrected the plan on
  // 2026-12-08 and a carton is not always whole. Nothing is rounded.
  if (original.kind !== 'int' && original.kind !== 'fraction' && original.kind !== 'zero') {
    return {
      status: 'rejected',
      code: 'QTY_MISSING',
      reason: `original cartons "${text(raw.cells[4])}" is not a number`,
    }
  }

  const pallets = parseNumber(raw.cells[6])
  const originalCartons = original.kind === 'zero' ? 0 : original.value
  return {
    status: 'valid',
    value: {
      sheet: raw.sheet,
      rowNo: raw.rowNo,
      warehouseName: raw.warehouseName,
      itemName,
      productionDate: production.iso,
      expiryDate: expiry.iso ?? '',
      originalCartons,
      sheetCurrentCartons: cachedResult(raw.cells[5]),
      // The sheet's current-cartons cell is a formula, and the file only carries a
      // result for the rows Excel recalculated last. The figure used here is the
      // original cartons plus what the workbook's own movement rows do to them.
      currentCartons: originalCartons + raw.movementEffect,
      pallets: pallets.kind === 'int' ? pallets.value : null,
    },
  }
}

/**
 * A movement row from the movement log.
 *
 * The order of the checks matters for the message the owner reads: a row that has
 * no chamber is reported as a chamber problem even if it also has no date,
 * because that is the first thing he has to look at.
 */
export function cleanMovementRow(
  raw: {
    sheet: string
    rowNo: number
    cells: unknown[]
    headerRepeated?: boolean
  },
  ctx: CleanContext,
): CleanedRow<CleanMovement> {
  const cells = raw.cells
  if (raw.headerRepeated) return { status: 'skipped', code: 'REPEATED_HEADER', reason: 'header row repeated inside the table' }
  if (cells.every((c) => text(c) === '')) return { status: 'skipped', code: 'BLANK_ROW', reason: 'empty row' }

  const typeRaw = text(cells[4])
  const warehouseName = text(cells[5])
  const itemName = text(cells[6])

  // Adjustment rows are marked 'تسويه' in the destination, receiver, storekeeper
  // and notes columns; sometimes the type column still says صادر. The marker wins,
  // which is what the plan's cleaning table asks for.
  const tail = [cells[9], cells[10], cells[11], cells[12]].map((cell) => text(cell))
  const adjustmentMarker = tail.some((value) => /^تسويه|^تسوية/.test(value))
  const type = adjustmentMarker ? 'adjustment' : mapType(typeRaw)
  if (type === null) {
    return { status: 'rejected', code: 'TYPE_UNKNOWN', reason: `movement type "${typeRaw}" is not one of صادر / وارد / مرتجع / تسويه` }
  }
  if (itemName === '0') {
    return { status: 'rejected', code: 'ITEM_ZERO', reason: 'item is literally "0": map the row to the real item in Excel first' }
  }
  if (itemName === '') {
    return { status: 'rejected', code: 'ITEM_UNKNOWN', reason: 'row has no item' }
  }
  if (!ctx.itemNames.has(itemName)) {
    return { status: 'rejected', code: 'ITEM_UNKNOWN', reason: `item "${itemName}" is not in the items sheet` }
  }
  if (!ctx.warehouseNames.has(warehouseName)) {
    return { status: 'rejected', code: 'WAREHOUSE_UNKNOWN', reason: `chamber "${warehouseName}" is not in the register` }
  }

  const movementDate = parseDate(cells[3])
  if (movementDate.iso === null) {
    return { status: 'rejected', code: 'DATE_MISSING', reason: `movement date "${movementDate.raw}" cannot be read` }
  }
  const production = parseDate(cells[7])
  if (production.iso === null) {
    return { status: 'rejected', code: 'PRODUCTION_DATE_MISSING', reason: `production date "${production.raw}" cannot be read` }
  }

  const qty = parseNumber(cells[8])
  if (qty.kind === 'missing' || qty.kind === 'text') {
    return { status: 'rejected', code: 'QTY_MISSING', reason: `quantity "${text(cells[8])}" is not a number` }
  }
  if (qty.kind === 'zero') {
    return { status: 'rejected', code: 'QTY_ZERO', reason: 'quantity is zero: a movement of zero is not a movement' }
  }
  // A fractional quantity is imported exactly as written. The owner corrected the
  // plan on 2026-12-08: fractions are normal in this business and have to exist.
  if (qty.kind === 'negative' && type !== 'adjustment') {
    return { status: 'rejected', code: 'QTY_NEGATIVE', reason: `quantity ${qty.value} is negative` }
  }

  const magnitude = qty.kind === 'negative' ? Math.abs(qty.value) : qty.value
  // The sign is what the balance moves by. An adjustment keeps the sign the
  // sheet gave it; everything else takes the sign of its type.
  const qtyDelta =
    type === 'outflow' ? -magnitude : type === 'adjustment' && qty.kind === 'negative' ? -magnitude : magnitude

  const permitNoRaw = text(cells[2])
  const permitPassRaw = text(cells[1])
  // A dispatch needs a permit reference, and the workbook has two columns that
  // can carry it: رقم الإذن, and اذن عبور (a crossing permit) which some rows use
  // instead. So a dispatch is identified by either one, and a row whose الجهة is
  // تسويه is an adjustment rather than a dispatch, so it needs neither.
  const passNumber = permitPassRaw.replace(/^إذن عبور\s*/, '').replace(/^اذن عبور\s*/, '').trim()
  const permitNo =
    permitNoRaw !== '' && permitNoRaw !== '0'
      ? permitNoRaw
      : passNumber !== '' && passNumber !== '0'
        ? passNumber
        : null
  // The owner's rule, in his words: a 0 in رقم الإذن means the movement is not in
  // the permits register, not that the movement is invalid. A dispatch may carry
  // رقم الإذن, or اذن عبور only, or neither. Which of the three it had is recorded
  // on the row and every dispatch with neither is flagged and listed, so the gap
  // stays visible instead of becoming a silent hole. The control here is a report,
  // not a refusal; only the genuinely unusable rows are still rejected.
  const permitRefKind: 'number' | 'pass' | 'none' =
    permitNoRaw !== '' && permitNoRaw !== '0' ? 'number' : permitNo !== null ? 'pass' : 'none'
  return {
    status: 'valid',
    value: {
      sheet: raw.sheet,
      rowNo: raw.rowNo,
      type,
      warehouseName,
      itemName,
      productionDate: production.iso,
      movementDate: movementDate.iso,
      qty: magnitude,
      qtyDelta,
      permitNo,
      permitRefKind,
      permitPassNo: permitPassRaw === '' || permitPassRaw === '0' ? null : permitPassRaw,
      destinationName: text(cells[9]) || null,
      receiverName: text(cells[10]) || null,
      // On an adjustment row the storekeeper column holds the word تسويه, not a
      // person: the row has no storekeeper of its own and the admin posts it.
      storekeeperName: adjustmentMarker ? null : text(cells[11]) || null,
      notes: text(cells[12]) || null,
    },
  }
}

/** Convenience: the issue code a rejected row carries, for counting. */
export function rejectCode<T>(row: CleanedRow<T>): IssueCode | null {
  return row.status === 'rejected' ? row.code : null
}
