/**
 * Report exports: the numbers the reports screen shows, in a workbook the owner
 * can keep, mail or add to his own sheets.
 *
 * Nothing here is a second definition of a report. Every sheet is built from the
 * function in `reports/service.ts` that the screen already reads, with the same
 * chamber scope passed in, so an export can never disagree with the page it came
 * from and a storekeeper's workbook holds only his chambers.
 *
 * Three rules the sheets keep:
 *  - The header row is Arabic, in the owner's words (عنبر, صنف, كرتونة), and the
 *    sheet reads right to left, so a workbook opens the way the paper does.
 *  - A quantity is a real number, never text: he sums these columns. The format
 *    trims trailing zeros (2888.8, not 2888.800) and never rounds a carton.
 *  - What a row means is in its columns. No cell carries a colour.
 */
import ExcelJS from 'exceljs'
import { companyName, loadCompany } from '../../lib/company.js'
import { bandFor, daysUntil, loadThresholds } from '../../lib/expiry.js'
import * as reports from '../reports/service.js'

export type Sheet = { filename: string; buffer: Buffer }

/** Arabic headings, in the owner's vocabulary. */
const HEAD = {
  movements: {
    sheet: 'تقرير الحركة',
    group: 'المجموعة',
    inflow: 'وارد',
    outflow: 'صادر',
    adjustmentIn: 'تسوية زيادة',
    adjustmentOut: 'تسوية نقص',
    reversal: 'مرتجع',
    net: 'الصافي',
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

/**
 * A workbook with its first sheet, signed with the company the owner set.
 *
 * The name is read from settings on every export rather than kept in a constant:
 * the workbook's creator is the same name the paper carries, and the owner
 * changes it in one place.
 */
async function book(sheetName: string): Promise<{ wb: ExcelJS.Workbook; ws: ExcelJS.Worksheet }> {
  const wb = new ExcelJS.Workbook()
  wb.creator = companyName(await loadCompany(), 'ar')
  const ws = wb.addWorksheet(sheetName, {
    views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }],
  })
  return { wb, ws }
}

function head(ws: ExcelJS.Worksheet, labels: readonly string[]): void {
  ws.addRow([...labels])
  const row = ws.getRow(1)
  row.font = { bold: true }
  row.alignment = { horizontal: 'right', vertical: 'middle' }
  labels.forEach((label, index) => {
    ws.getColumn(index + 1).width = Math.max(12, Math.min(34, label.length + 8))
  })
}

/** Marks a row as the totals line, and sets the quantity format on given columns. */
function totals(ws: ExcelJS.Worksheet, values: unknown[], qtyColumns: number[]): void {
  const row = ws.addRow(values)
  row.font = { bold: true }
  for (const column of qtyColumns) row.getCell(column).numFmt = QTY
}

function formatQuantities(ws: ExcelJS.Worksheet, columns: number[]): void {
  ws.eachRow((row, index) => {
    if (index === 1) return
    for (const column of columns) row.getCell(column).numFmt = QTY
  })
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
  const { wb, ws } = await book(HEAD.movements.sheet)
  head(ws, [
    HEAD.movements.group,
    HEAD.movements.inflow,
    HEAD.movements.outflow,
    HEAD.movements.adjustmentIn,
    HEAD.movements.adjustmentOut,
    HEAD.movements.reversal,
    HEAD.movements.net,
  ])
  for (const row of report.rows) {
    ws.addRow([
      row.keyLabel,
      row.inflow,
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
      total.outflow,
      total.adjustmentIn,
      total.adjustmentOut,
      total.reversal,
      total.net,
    ],
    [2, 3, 4, 5, 6, 7],
  )
  formatQuantities(ws, [2, 3, 4, 5, 6, 7])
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
  const { wb, ws } = await book(HEAD.daily.sheet)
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
        day.date,
        row.itemNameAr,
        row.itemCode,
        row.productionDate,
        Number(row.inflow),
        Number(row.outflow),
        Number(row.returned),
        Number(row.total),
      ])
    }
    totals(
      ws,
      [
        day.date,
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
  formatQuantities(ws, [5, 6, 7, 8])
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
  const { wb, ws } = await book(HEAD.stock.sheet)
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
      row.productionDate,
      row.expiryDate,
      row.qty,
      STATE_LABEL[bandFor(daysUntil(row.expiryDate, params.asOf), thresholds)] ?? '',
    ])
  }
  formatQuantities(ws, [6])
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
  const { wb, ws } = await book(HEAD.expiry.sheet)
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
      row.productionDate,
      row.expiryDate,
      row.daysRemaining,
      row.qty,
      STATE_LABEL[row.band] ?? row.band,
    ])
  }
  formatQuantities(ws, [7])
  return { filename: `expiry-${params.asOf}.xlsx`, buffer: await bytes(wb) }
}

/** تقرير أمين المخزن: one keeper's counts for a period. */
export async function storekeeperXlsx(params: {
  userId: string
  from: string
  to: string
}): Promise<Sheet> {
  const report = await reports.storekeeperReport(params.userId, params.from, params.to)
  const { wb, ws } = await book(HEAD.keeper.sheet)
  head(ws, [
    HEAD.keeper.from,
    HEAD.keeper.to,
    HEAD.keeper.submissions,
    HEAD.keeper.approvals,
    HEAD.keeper.rejections,
    HEAD.keeper.adjustments,
  ])
  ws.addRow([
    report.from,
    report.to,
    report.submissions,
    report.approvals,
    report.rejections,
    report.adjustments,
  ])
  return {
    filename: `storekeeper-${params.from}-${params.to}.xlsx`,
    buffer: await bytes(wb),
  }
}
