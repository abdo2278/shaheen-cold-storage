/**
 * Report exports: the numbers the reports screen shows, in a workbook the owner
 * can keep, mail or add to his own sheets.
 *
 * Nothing here is a second definition of a report. Every sheet is built from the
 * function in `reports/service.ts` that the screen already reads, with the same
 * chamber scope passed in, so an export can never disagree with the page it came
 * from and a storekeeper's workbook holds only his chambers.
 *
 * The rules every sheet keeps:
 *  - The sheet reads right to left, and the top of it carries what the printed
 *    page carries: the report's name, the period it covers and the company, then
 *    the Arabic headings in the owner's words (عنبر, صنف, كرتونة). The heading row
 *    is frozen, so scrolling a long ledger keeps the columns named.
 *  - A quantity is a real number, never text: he sums these columns. The format
 *    trims trailing zeros (2888.8, not 2888.800) and never rounds a carton.
 *  - A date is a date, not a string that looks like one: it sorts and filters in
 *    Excel, which is the first thing he does with a column of dates.
 *  - Every column is as wide as its widest cell, so nothing opens as ####.
 *  - What a row means is in its columns. No cell carries a colour.
 */
import ExcelJS from 'exceljs'
import { companyName, loadCompany } from '../../lib/company.js'
import { bandFor, daysUntil, loadThresholds } from '../../lib/expiry.js'
import * as movementRepo from '../movements/repository.js'
import * as reports from '../reports/service.js'

export type Sheet = { filename: string; buffer: Buffer }

/** Arabic headings, in the owner's vocabulary. */
const HEAD = {
  movements: {
    sheet: 'تقرير الحركة',
    group: 'المجموعة',
    inflow: 'وارد',
    returned: 'مرتجع',
    outflow: 'صادر',
    adjustmentIn: 'تسوية زيادة',
    adjustmentOut: 'تسوية نقص',
    reversal: 'عكس',
    net: 'الصافي',
    type: {
      inflow: 'وارد',
      outflow: 'صادر',
      return: 'مرتجع',
      adjustment: 'تسوية',
      reversal: 'عكس',
    },
    totals: 'الإجمالي',
  },
  daily: {
    sheet: 'التوزيع اليومي',
    date: 'التاريخ',
    item: 'الصنف',
    code: 'الكود',
    production: 'تاريخ الإنتاج',
    inflow: 'وارد',
    outflow: 'صادر',
    returned: 'مرتجع',
    total: 'إجمالي الكراتين',
  },
  stock: {
    sheet: 'المخزون',
    chamber: 'العنبر',
    item: 'الصنف',
    code: 'الكود',
    production: 'تاريخ الإنتاج',
    expiry: 'تاريخ الانتهاء',
    cartons: 'الكراتين',
    state: 'الحالة',
  },
  expiry: {
    sheet: 'الصلاحية',
    chamber: 'العنبر',
    item: 'الصنف',
    code: 'الكود',
    production: 'تاريخ الإنتاج',
    expiry: 'تاريخ الانتهاء',
    days: 'الأيام المتبقية',
    cartons: 'الكراتين',
    state: 'الحالة',
  },
  ledger: {
    sheet: 'سجل الحركة',
    date: 'التاريخ',
    type: 'نوع الحركة',
    chamber: 'العنبر',
    item: 'الصنف',
    code: 'الكود',
    production: 'تاريخ الإنتاج',
    expiry: 'تاريخ الانتهاء',
    cartons: 'الكراتين',
    permit: 'رقم الإذن',
    destination: 'الجهة',
    receiver: 'المستلم',
    reason: 'الملاحظة',
    count: 'حركة',
    all: 'كل الحركات المسجلة',
  },
  management: {
    sheet: 'التقرير الإداري اليومي',
    chamber: 'العنبر',
    opening: 'الرصيد الافتتاحي',
    inflow: 'وارد',
    returned: 'مرتجع',
    outflow: 'صادر',
    adjustmentIn: 'تسوية وارد',
    adjustmentOut: 'تسوية صادر',
    reversal: 'عكس',
    closing: 'الرصيد الختامي',
    pending: 'طلبات في انتظار الموافقة',
    oldest: 'أقدمها (ساعة)',
  },
  frame: {
    copy: 'نسخة من سجل النظام',
    from: 'من',
    to: 'إلى',
    asOf: 'كما في',
  },
  keeper: {
    sheet: 'تقرير أمين المخزن',
    from: 'من',
    to: 'إلى',
    submissions: 'الطلبات',
    approvals: 'الموافقات',
    rejections: 'المرفوضات',
    adjustments: 'التسويات',
  },
} as const

/** A band is a word on the sheet, never a colour. */
const STATE_LABEL: Record<string, string> = {
  expired: 'منتهي',
  red: 'قريب الانتهاء',
  orange: 'قريب الانتهاء',
  yellow: 'قريب الانتهاء',
  green: 'طازج',
  ok: 'طازج',
}

/** Cartons: a number with at most three decimals and no padding zeros. */
const QTY = '#,##0.###'

/** A date cell sorts and filters as a date in Excel, and reads the way the paper does. */
const DATE = 'yyyy-mm-dd'

/** The frame above the headings: name, period, company. The heading row follows. */
const FRAME_ROWS = 3

/** A movement, named the way the ledger names it. */
const MOVEMENT_LABEL: Record<string, string> = {
  inflow: 'وارد',
  outflow: 'صادر',
  return: 'مرتجع',
  adjustment: 'تسوية',
  reversal: 'عكس',
}

function movementLabel(row: { type: string; qtyDelta: number; source: string }): string {
  if (row.source === 'excel_import' && row.type === 'inflow') return 'رصيد افتتاحي'
  if (row.type === 'adjustment') return row.qtyDelta < 0 ? 'تسوية نقص' : 'تسوية زيادة'
  return MOVEMENT_LABEL[row.type] ?? row.type
}

/** 2026-12-09 is what the database gives; 09-12-2026 is what the paper says. */
function paperDate(iso: string): string {
  return `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`
}

/** A stored date as a date Excel understands, at midnight UTC. */
function dateCell(iso: string | null | undefined): Date | null {
  if (iso === null || iso === undefined || iso === '') return null
  const value = new Date(`${iso.slice(0, 10)}T00:00:00.000Z`)
  return Number.isNaN(value.getTime()) ? null : value
}

/** A range as the printed panels say it. */
function rangePeriod(from: string, to: string): string {
  return `${HEAD.frame.from} ${paperDate(from)} ${HEAD.frame.to} ${paperDate(to)}`
}

/**
 * A workbook with its first sheet, signed with the company the owner set, framed
 * the way the printed page is framed.
 *
 * The name is read from settings on every export rather than kept in a constant:
 * the workbook's creator is the same name the paper carries, and the owner
 * changes it in one place.
 */
async function book(
  sheetName: string,
  period: string,
): Promise<{ wb: ExcelJS.Workbook; ws: ExcelJS.Worksheet; company: string }> {
  const wb = new ExcelJS.Workbook()
  const company = companyName(await loadCompany(), 'ar')
  wb.creator = company
  const ws = wb.addWorksheet(sheetName, {
    views: [{ rightToLeft: true, state: 'frozen', xSplit: 0, ySplit: FRAME_ROWS + 1 }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  })
  const title = ws.addRow([sheetName])
  const dates = ws.addRow([period])
  const subtitle = ws.addRow([`${company} — ${HEAD.frame.copy}`])
  for (const [row, font, size] of [
    [title, { bold: true }, 14],
    [dates, { bold: true }, 11],
    [subtitle, { italic: true }, 9],
  ] as const) {
    row.font = { ...font, size }
    row.alignment = { horizontal: 'center', vertical: 'middle' }
  }
  title.height = 24
  return { wb, ws, company }
}

/** The heading row, in his words, with the columns named once. */
function head(ws: ExcelJS.Worksheet, labels: readonly string[]): void {
  const row = ws.addRow([...labels])
  row.font = { bold: true }
  row.height = 20
  row.eachCell((cell) => {
    cell.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true }
    cell.border = { bottom: { style: 'thin' } }
  })
  // The frame rows are one merged cell each: they are written across the table.
  for (let index = 1; index <= FRAME_ROWS; index += 1) {
    if (labels.length > 1) ws.mergeCells(index, 1, index, labels.length)
  }
}

/** Marks a row as the totals line, and sets the quantity format on given columns. */
function totals(ws: ExcelJS.Worksheet, values: unknown[], qtyColumns: number[]): void {
  const row = ws.addRow(values)
  row.font = { bold: true }
  row.eachCell((cell) => {
    cell.border = { top: { style: 'thin' } }
  })
  for (const column of qtyColumns) row.getCell(column).numFmt = QTY
}

function formatQuantities(ws: ExcelJS.Worksheet, columns: number[]): void {
  ws.eachRow((row, index) => {
    if (index <= FRAME_ROWS + 1) return
    for (const column of columns) {
      const cell = row.getCell(column)
      if (typeof cell.value === 'number') cell.numFmt = QTY
    }
  })
}

/**
 * Every column as wide as the widest thing in it, so a code, an Arabic item name
 * and a date all fit without opening the file to a row of ####.
 *
 * The heading is measured too: a narrow column with a long heading is a heading
 * the reader has to guess at.
 */
function fit(ws: ExcelJS.Worksheet, columns: number): void {
  for (let index = 1; index <= columns; index += 1) {
    // Ten, not nine: nine is Excel's own default width, and ExcelJS drops a
    // column that is set to it, so the column would open at the wrong width.
    let widest = 10
    ws.eachRow((row, rowNumber) => {
      // The frame above the headings is one merged cell per row: measuring it
      // would give every column the width of the report's own title.
      if (rowNumber <= FRAME_ROWS) return
      const cell = row.getCell(index)
      const value = cell.value
      if (value === null || value === undefined) return
      const text =
        value instanceof Date
          ? '0000-00-00'
          : typeof value === 'number'
            ? value.toFixed(3).replace(/\.?0+$/, '')
            : typeof value === 'object' && 'text' in value
              ? String((value as { text: unknown }).text)
              : String(value)
      // An Arabic letter is wider than a Latin one on screen: counting it as
      // more than one character is what stops a name from being cut off.
      const units = [...text].reduce((sum, character) => sum + (character.charCodeAt(0) > 0x7f ? 1.7 : 1), 0)
      widest = Math.max(widest, Math.min(46, Math.round(units) + 3))
    })
    ws.getColumn(index).width = widest
  }
}

async function bytes(wb: ExcelJS.Workbook): Promise<Buffer> {
  return Buffer.from(await wb.xlsx.writeBuffer())
}

/** تقرير الحركة: the movement report, one row per group, with its totals line. */
export async function movementsXlsx(params: {
  from: string
  to: string
  groupBy: 'day' | 'item' | 'warehouse' | 'type' | 'destination'
  warehouseId?: string
  itemId?: string
  storekeeperId?: string
  destinationId?: string
  scopeWarehouseIds?: string[]
}): Promise<Sheet> {
  const report = await reports.movements(params)
  const { wb, ws } = await book(HEAD.movements.sheet, rangePeriod(params.from, params.to))
  head(ws, [
    HEAD.movements.group,
    HEAD.movements.inflow,
    HEAD.movements.returned,
    HEAD.movements.outflow,
    HEAD.movements.adjustmentIn,
    HEAD.movements.adjustmentOut,
    HEAD.movements.reversal,
    HEAD.movements.net,
  ])
  // A group of type `outflow` is a word a person reads, not the enum member the
  // ledger stores: the sheet used to print the English token in an Arabic column.
  const groupLabel = (row: { key: string; keyLabel: string }): string | Date | null => {
    if (params.groupBy === 'day') return dateCell(row.keyLabel)
    if (params.groupBy === 'type') {
      return (HEAD.movements.type as Record<string, string>)[row.key] ?? row.keyLabel
    }
    return row.keyLabel
  }
  for (const row of report.rows) {
    ws.addRow([
      groupLabel(row),
      row.inflow,
      row.returned,
      row.outflow,
      row.adjustmentIn,
      row.adjustmentOut,
      row.reversal,
      row.net,
    ])
  }
  const total = report.totals
  totals(
    ws,
    [
      HEAD.movements.totals,
      total.inflow,
      total.returned,
      total.outflow,
      total.adjustmentIn,
      total.adjustmentOut,
      total.reversal,
      total.net,
    ],
    [2, 3, 4, 5, 6, 7, 8],
  )
  if (params.groupBy === 'day') ws.getColumn(1).numFmt = DATE
  formatQuantities(ws, [2, 3, 4, 5, 6, 7, 8])
  fit(ws, 8)
  return { filename: `movements-${params.from}-${params.to}.xlsx`, buffer: await bytes(wb) }
}

/**
 * التوزيع اليومي: the owner's daily sheet for a range. One sheet, one block per
 * day that had movements, each with its own date line and totals, because that
 * is how he reads it on paper.
 */
export async function dispatchDailyXlsx(params: {
  from: string
  to: string
  scopeWarehouseIds?: string[]
}): Promise<Sheet> {
  const range = await reports.dispatchDailyRange(params.from, params.to, params.scopeWarehouseIds)
  const { wb, ws } = await book(HEAD.daily.sheet, rangePeriod(params.from, params.to))
  head(ws, [
    HEAD.daily.date,
    HEAD.daily.item,
    HEAD.daily.code,
    HEAD.daily.production,
    HEAD.daily.inflow,
    HEAD.daily.outflow,
    HEAD.daily.returned,
    HEAD.daily.total,
  ])
  for (const day of range.days) {
    for (const row of day.rows) {
      ws.addRow([
        dateCell(day.date),
        row.itemNameAr,
        row.itemCode,
        dateCell(row.productionDate),
        Number(row.inflow),
        Number(row.outflow),
        Number(row.returned),
        Number(row.total),
      ])
    }
    totals(
      ws,
      [
        dateCell(day.date),
        HEAD.movements.totals,
        '',
        '',
        Number(day.totals.inflow),
        Number(day.totals.outflow),
        Number(day.totals.returned),
        Number(day.totals.total),
      ],
      [5, 6, 7, 8],
    )
  }
  ws.getColumn(1).numFmt = DATE
  ws.getColumn(4).numFmt = DATE
  formatQuantities(ws, [5, 6, 7, 8])
  fit(ws, 8)
  return { filename: `daily-${params.from}-${params.to}.xlsx`, buffer: await bytes(wb) }
}

/** المخزون: stock as of a date, rebuilt from the ledger like the screen does. */
export async function stockXlsx(params: {
  asOf: string
  warehouseId?: string
  itemId?: string
  scopeWarehouseIds?: string[]
}): Promise<Sheet> {
  const rows = await reports.stockAsOf(params)
  const thresholds = await loadThresholds()
  const { wb, ws } = await book(HEAD.stock.sheet, `${HEAD.frame.asOf} ${paperDate(params.asOf)}`)
  head(ws, [
    HEAD.stock.chamber,
    HEAD.stock.item,
    HEAD.stock.code,
    HEAD.stock.production,
    HEAD.stock.expiry,
    HEAD.stock.cartons,
    HEAD.stock.state,
  ])
  for (const row of rows) {
    ws.addRow([
      row.chamberCode,
      row.itemNameAr,
      row.itemCode,
      dateCell(row.productionDate),
      dateCell(row.expiryDate),
      row.qty,
      STATE_LABEL[bandFor(daysUntil(row.expiryDate, params.asOf), thresholds)] ?? '',
    ])
  }
  ws.getColumn(4).numFmt = DATE
  ws.getColumn(5).numFmt = DATE
  formatQuantities(ws, [6])
  fit(ws, 7)
  return { filename: `stock-${params.asOf}.xlsx`, buffer: await bytes(wb) }
}

/** الصلاحية: the expiry report, with the band written as a word. */
export async function expiryXlsx(params: {
  asOf: string
  warehouseId?: string
  band?: 'expired' | 'red' | 'orange' | 'yellow' | 'green'
  scopeWarehouseIds?: string[]
}): Promise<Sheet> {
  const rows = await reports.expiryReport(params)
  const { wb, ws } = await book(HEAD.expiry.sheet, `${HEAD.frame.asOf} ${paperDate(params.asOf)}`)
  head(ws, [
    HEAD.expiry.chamber,
    HEAD.expiry.item,
    HEAD.expiry.code,
    HEAD.expiry.production,
    HEAD.expiry.expiry,
    HEAD.expiry.days,
    HEAD.expiry.cartons,
    HEAD.expiry.state,
  ])
  for (const row of rows) {
    ws.addRow([
      row.chamberCode,
      row.itemNameAr,
      row.itemCode,
      dateCell(row.productionDate),
      dateCell(row.expiryDate),
      row.daysRemaining,
      row.qty,
      STATE_LABEL[row.band] ?? row.band,
    ])
  }
  ws.getColumn(4).numFmt = DATE
  ws.getColumn(5).numFmt = DATE
  formatQuantities(ws, [7])
  fit(ws, 8)
  return { filename: `expiry-${params.asOf}.xlsx`, buffer: await bytes(wb) }
}

/** تقرير أمين المخزن: one keeper's counts for a period. */
export async function storekeeperXlsx(params: {
  userId: string
  from: string
  to: string
}): Promise<Sheet> {
  const report = await reports.storekeeperReport(params.userId, params.from, params.to)
  const { wb, ws } = await book(HEAD.keeper.sheet, rangePeriod(params.from, params.to))
  head(ws, [
    HEAD.keeper.from,
    HEAD.keeper.to,
    HEAD.keeper.submissions,
    HEAD.keeper.approvals,
    HEAD.keeper.rejections,
    HEAD.keeper.adjustments,
  ])
  ws.addRow([
    dateCell(report.from),
    dateCell(report.to),
    report.submissions,
    report.approvals,
    report.rejections,
    report.adjustments,
  ])
  ws.getColumn(1).numFmt = DATE
  ws.getColumn(2).numFmt = DATE
  fit(ws, 6)
  return {
    filename: `storekeeper-${params.from}-${params.to}.xlsx`,
    buffer: await bytes(wb),
  }
}

/**
 * سجل الحركة: the ledger itself, one row per movement, in the order the ledger
 * screen shows them.
 *
 * This is the sheet he sends the accountant, so it holds every row in the range
 * rather than the page the screen is showing: the export pages through the same
 * query the screen reads, with the same chamber scope, until the range is done.
 */
export async function ledgerXlsx(params: {
  from?: string
  to?: string
  warehouseId?: string
  itemId?: string
  expiryDate?: string
  types?: string[]
  storekeeperId?: string
  destinationId?: string
  scopeWarehouseIds?: string[]
}): Promise<Sheet> {
  const pageSize = 500
  const rows: movementRepo.MovementRow[] = []
  for (let offset = 0; ; offset += pageSize) {
    const page = await movementRepo.list({
      from: params.from,
      to: params.to,
      warehouseId: params.warehouseId,
      itemId: params.itemId,
      expiryDate: params.expiryDate,
      types: params.types,
      storekeeperId: params.storekeeperId,
      destinationId: params.destinationId,
      scopeWarehouseIds: params.scopeWarehouseIds,
      limit: pageSize,
      offset,
    })
    rows.push(...page.rows)
    if (page.rows.length < pageSize) break
  }

  const period =
    params.from === undefined || params.to === undefined
      ? HEAD.ledger.all
      : rangePeriod(params.from, params.to)
  const { wb, ws } = await book(HEAD.ledger.sheet, period)
  head(ws, [
    HEAD.ledger.date,
    HEAD.ledger.type,
    HEAD.ledger.chamber,
    HEAD.ledger.item,
    HEAD.ledger.code,
    HEAD.ledger.production,
    HEAD.ledger.expiry,
    HEAD.ledger.cartons,
    HEAD.ledger.permit,
    HEAD.ledger.destination,
    HEAD.ledger.receiver,
    HEAD.ledger.reason,
  ])
  for (const row of rows) {
    ws.addRow([
      dateCell(row.movementDate),
      movementLabel(row),
      row.warehouseCode,
      row.itemNameAr,
      row.itemCode,
      dateCell(row.productionDate),
      dateCell(row.expiryDate),
      Number(row.qty),
      row.permitNo ?? '',
      row.destinationNameAr ?? '',
      row.receiverName ?? '',
      row.reason ?? '',
    ])
  }
  const cartons = rows.reduce((sum, row) => sum + Number(row.qty), 0)
  totals(
    ws,
    [HEAD.movements.totals, `${rows.length} ${HEAD.ledger.count}`, '', '', '', '', '', cartons, '', '', '', ''],
    [8],
  )
  ws.getColumn(1).numFmt = DATE
  ws.getColumn(6).numFmt = DATE
  ws.getColumn(7).numFmt = DATE
  formatQuantities(ws, [8])
  fit(ws, 12)
  const stamp =
    params.from === undefined || params.to === undefined ? 'all' : `${params.from}-${params.to}`
  return { filename: `ledger-${stamp}.xlsx`, buffer: await bytes(wb) }
}

/**
 * التقرير الإداري اليومي: one line per chamber for one day, opening to closing,
 * with the three figures the printed page carries beside the table.
 */
export async function dailyManagementXlsx(params: {
  date: string
  scopeWarehouseIds?: string[]
}): Promise<Sheet> {
  const daily = await reports.dailyManagement(params.date, params.scopeWarehouseIds)
  const { wb, ws } = await book(HEAD.management.sheet, `${HEAD.frame.asOf} ${paperDate(params.date)}`)
  head(ws, [
    HEAD.management.chamber,
    HEAD.management.opening,
    HEAD.management.inflow,
    HEAD.management.returned,
    HEAD.management.outflow,
    HEAD.management.adjustmentIn,
    HEAD.management.adjustmentOut,
    HEAD.management.reversal,
    HEAD.management.closing,
  ])
  for (const row of daily.rows) {
    ws.addRow([
      row.chamber,
      Number(row.opening),
      Number(row.inflow),
      Number(row.returned),
      Number(row.outflow),
      Number(row.adjustmentIn),
      Number(row.adjustmentOut),
      Number(row.reversal),
      Number(row.closing),
    ])
  }
  totals(
    ws,
    [
      HEAD.movements.totals,
      Number(daily.totals.opening),
      Number(daily.totals.inflow),
      Number(daily.totals.returned),
      Number(daily.totals.outflow),
      Number(daily.totals.adjustmentIn),
      Number(daily.totals.adjustmentOut),
      Number(daily.totals.reversal),
      Number(daily.totals.closing),
    ],
    [2, 3, 4, 5, 6, 7, 8, 9],
  )
  // The three figures the printed page prints beside the table, named on the sheet.
  ws.addRow([])
  const pending = ws.addRow([HEAD.management.pending, daily.pendingApprovals])
  const oldest = ws.addRow([HEAD.management.oldest, daily.oldestPendingHours])
  for (const row of [pending, oldest]) row.getCell(1).font = { bold: true }
  formatQuantities(ws, [2, 3, 4, 5, 6, 7, 8, 9])
  fit(ws, 9)
  return { filename: `daily-management-${params.date}.xlsx`, buffer: await bytes(wb) }
}
