/**
 * The printed documents (plan section 4.11 and Phase 5): the daily management
 * report, the stock report, the expiry report, the delivery note and the goods
 * received note.
 *
 * Three properties matter here and all three are tested:
 *
 *  1. Arabic prints correctly, because the page is rendered by Chromium with an
 *     Arabic font on the machine, not drawn by a PDF library. English prints the
 *     same page with the direction turned, for an inspector or a client.
 *  2. The same document prints the same bytes twice, as far as the engine allows.
 *     Chromium writes the wall clock and a random document id into every PDF, so
 *     those two fields are rewritten to fixed values before the bytes are hashed
 *     and stored. Measured on 2026-12-15, that is not quite the whole story: the
 *     same page rendered twice came back one byte apart inside a compressed content
 *     stream about one run in ten, on the ledger and on the storekeeper sheet. The
 *     document is the same; the engine's bytes are not always. So the hash stored
 *     with a print proves what that print held, not that two prints are the same
 *     file.
 *  3. Every page carries the company it belongs to (settings, typed once) and the
 *     code that proves the sheet, so a printed page can be checked from a phone.
 */
import { createHash } from 'node:crypto'
import { query } from '../../db/pool.js'
import { renderPdf } from '../../lib/permit-pdf.js'
import { bandFor, daysUntil, loadThresholds } from '../../lib/expiry.js'
import { printContext } from '../../lib/paper-context.js'
import type { PrintLanguage } from '../../lib/print-words.js'
import { errors } from '../../lib/errors.js'
import * as reports from '../reports/service.js'
import * as counts from '../counts/service.js'
import * as movements from '../movements/service.js'
import * as bulk from '../submissions/bulk.js'
import type { AuthContext } from '../../types/fastify.js'
import { todayInCairo } from '../../lib/dates.js'
import { printWords } from '../../lib/print-words.js'
import { loadCompany } from '../../lib/company.js'
import {
  renderCountSheet,
  renderLedgerReport,
  renderMovementsReport,
  renderAging,
  renderReconciliation,
  renderSlowStockReport,
  renderStockSummary,
  renderStorekeeperReport,
  renderDailyReport,
  renderDispatchNote,
  renderExpiryReport,
  renderInboundNote,
  renderStockReport,
  type CountSheetData,
  type LedgerReportData,
  type MovementsReportData,
  type AgingData,
  type ReconciliationData,
  type SlowStockReportData,
  type StockSummaryData,
  type StorekeeperReportData,
  type DailyReportData,
  type DispatchNoteData,
  type ExpiryReportData,
  type InboundNoteData,
  type PaperContext,
  type StockReportData,
} from './templates.js'
import { TEMPLATE_VERSIONS, type DocumentKind } from './strings.js'

/** The fixed stamp written into every generated PDF, so two runs agree. */
const FIXED_PDF_DATE = 'D:20260101000000Z'

/**
 * Chromium's two non-deterministic fields: the creation/modification stamps and
 * the document id array. Both are plain text in the file, so they can be
 * replaced without touching the page content.
 */
export function normalisePdf(pdf: Buffer, seed: string): Buffer {
  const text = pdf.toString('latin1')
  const id = createHash('sha256').update(seed).digest('hex').toUpperCase().slice(0, 32)
  const replaced = text
    .replace(/\/CreationDate\s*\((?:[^()\\]|\\.)*\)/g, `/CreationDate (${FIXED_PDF_DATE})`)
    .replace(/\/ModDate\s*\((?:[^()\\]|\\.)*\)/g, `/ModDate (${FIXED_PDF_DATE})`)
    .replace(/\/ID\s*\[\s*<[0-9A-Fa-f]+>\s*<[0-9A-Fa-f]+>\s*\]/g, `/ID [<${id}> <${id}>]`)
  return Buffer.from(replaced, 'latin1')
}

export type GeneratedDocument = {
  kind: DocumentKind
  templateVersion: string
  sha256: string
  byteSize: number
  pdf: Buffer
}

/**
 * What the caller can say about a print beyond the document's own fields: the
 * language it is wanted in, and the address a phone should reach the check page
 * at. Both are optional so a test can print a page with no server around it.
 */
export type PrintOptions = {
  lang?: PrintLanguage
  /** The site's own origin, e.g. `https://shaheen.example`; empty means no code. */
  baseUrl?: string
}

async function generate(
  kind: DocumentKind,
  html: string,
  params: unknown,
  actorUserId: string,
): Promise<GeneratedDocument> {
  const templateVersion = TEMPLATE_VERSIONS[kind]
  const rendered = await renderPdf(html)
  const pdf = normalisePdf(rendered, `${kind}|${templateVersion}|${JSON.stringify(params)}`)
  const sha256 = createHash('sha256').update(pdf).digest('hex')
  await query(
    `INSERT INTO documents (kind, template_version, params, sha256, byte_size, generated_by)
     VALUES ($1, $2, $3::jsonb, decode($4, 'hex'), $5, $6)`,
    [kind, templateVersion, JSON.stringify(params), sha256, pdf.byteLength, actorUserId],
  )
  return { kind, templateVersion, sha256, byteSize: pdf.byteLength, pdf }
}

/** The stamp printed on the page: the report's own date, never the wall clock. */
function printedAt(date: string): string {
  return `${date.slice(8, 10)}-${date.slice(5, 7)}-${date.slice(0, 4)} 00:00`
}

export async function dailyReport(
  date: string,
  actorUserId: string,
  options: PrintOptions = {},
  scopeWarehouseIds?: string[],
): Promise<GeneratedDocument> {
  // A storekeeper prints the same page for his own chambers. The daily page was
  // the one report that ignored the chamber scope: his copy carried every
  // chamber's opening and closing figures.
  const daily = await reports.dailyManagement(date, scopeWarehouseIds)

  const data: DailyReportData = {
    date,
    generatedAt: printedAt(date),
    rows: daily.rows,
    totals: daily.totals,
    pendingApprovals: daily.pendingApprovals,
    oldestPendingHours: daily.oldestPendingHours,
  }

  const context = await printContext('daily', date, options)
  return generate(
    'daily',
    renderDailyReport(data, TEMPLATE_VERSIONS.daily, context),
    { date, lang: options.lang ?? 'ar' },
    actorUserId,
  )
}

/**
 * The stock page's lines, from the batches the ledger holds at that date.
 *
 * One line per chamber and item: the cartons of every batch of that item in that
 * chamber added together, the batches counted, and the band taken from the
 * soonest expiry among them. A batch below zero is a real line and a real
 * negative figure: the page totals what the ledger holds, shortages included.
 */
export function stockReportLines(
  batches: { chamberCode: string; itemCode: string; itemNameAr: string; expiryDate: string; qty: number }[],
  asOf: string,
  thresholds: ReturnType<typeof loadThresholds> extends Promise<infer T> ? T : never,
): { chamber: string; item: string; itemName: string; band: string; cartons: number; batches: number }[] {
  const lines = new Map<
    string,
    { chamber: string; item: string; itemName: string; days: number; cartons: number; batches: number }
  >()
  for (const row of batches) {
    const days = daysUntil(row.expiryDate, asOf)
    const key = `${row.chamberCode}\u0000${row.itemCode}`
    const line = lines.get(key) ?? {
      chamber: row.chamberCode,
      item: row.itemCode,
      itemName: row.itemNameAr,
      days,
      cartons: 0,
      batches: 0,
    }
    line.days = Math.min(line.days, days)
    line.cartons += row.qty
    line.batches += 1
    lines.set(key, line)
  }
  return [...lines.values()]
    .sort((a, b) => a.chamber.localeCompare(b.chamber) || a.item.localeCompare(b.item))
    .map((line) => ({
      chamber: line.chamber,
      item: line.item,
      itemName: line.itemName,
      band: bandFor(line.days, thresholds),
      cartons: line.cartons,
      batches: line.batches,
    }))
}

export async function stockReport(
  asOf: string,
  actorUserId: string,
  scopeWarehouseIds?: string[],
  options: PrintOptions = {},
): Promise<GeneratedDocument> {
  const thresholds = await loadThresholds()
  // The page is the stock report the screen and the workbook already show, read
  // at the day printed in its own header. It used to read today's balances from
  // batch_balances and print the requested date over them, so a sheet kept as the
  // record of a past day showed the stock of the day it was printed, and a batch
  // that had gone below zero was missing from both.
  const batches = await reports.stockAsOf({ asOf, scopeWarehouseIds })
  const rows = stockReportLines(batches, asOf, thresholds)

  const data: StockReportData = {
    asOf,
    generatedAt: printedAt(asOf),
    rows,
  }

  const context = await printContext('stock', asOf, options)
  return generate(
    'stock',
    renderStockReport(data, TEMPLATE_VERSIONS.stock, context),
    { asOf, lang: options.lang ?? 'ar' },
    actorUserId,
  )
}

/**
 * The blind count sheet: the paper the counter carries into a chamber.
 *
 * Blind by the owner's decision (Dec 9): no book balance is printed, only the
 * lines the count will hold and an empty column for the number written by hand.
 * The rows come from the same function the count screen reads, so the numbers
 * typed back land on the line the counter wrote. It prints before a count is
 * open, so it is asked for by chamber; when a draft is already open the sheet
 * names it.
 */
export async function countSheet(
  actor: AuthContext,
  warehouseId: string,
  options: PrintOptions = {},
): Promise<GeneratedDocument> {
  const sheet = await counts.sheetFor(actor, warehouseId)
  const date = todayInCairo()
  const open = await query<{ id: string }>(
    `SELECT id FROM stock_counts WHERE warehouse_id = $1 AND status = 'draft' LIMIT 1`,
    [warehouseId],
  )
  const words = printWords(options.lang).countSheet
  const data: CountSheetData = {
    date,
    generatedAt: printedAt(date),
    chamberNameAr: sheet.warehouse.nameAr,
    chamberCode: sheet.warehouse.code,
    countLabel: open.length > 0 ? `#${open[0]!.id.slice(0, 8)}` : words.noCount,
    rows: sheet.lines.map((line) => ({
      itemCode: line.itemCode,
      itemName: line.itemNameAr,
      productionDate: line.productionDate,
      expiryDate: line.expiryDate,
    })),
  }
  // No code in the corner of this one: the sheet leaves blank, and there is no
  // figure on it a phone could check against a stored record.
  const context: PaperContext = { lang: options.lang, company: await loadCompany() }
  return generate(
    'countSheet',
    renderCountSheet(data, TEMPLATE_VERSIONS.countSheet, context),
    { warehouseId, date, lang: options.lang ?? 'ar' },
    actor.userId,
  )
}

/**
 * تقرير الحركات: the movement over a period, grouped the way the screen groups it.
 *
 * The figures come from reports.movements, the function the screen and the Excel
 * export already read, so the paper, the screen and the export cannot disagree
 * about a period. The chamber scope is the caller's, so a storekeeper prints his
 * own chambers' movement and no one else's.
 */
export async function movementsReport(
  params: {
    from: string
    to: string
    groupBy: 'day' | 'item' | 'warehouse' | 'type' | 'destination'
    warehouseId?: string
    itemId?: string
    storekeeperId?: string
    destinationId?: string
  },
  actorUserId: string,
  scopeWarehouseIds?: string[],
  options: PrintOptions = {},
): Promise<GeneratedDocument> {
  const report = await reports.movements({ ...params, scopeWarehouseIds })
  const data: MovementsReportData = {
    from: report.from,
    to: report.to,
    generatedAt: printedAt(report.to),
    groupBy: report.groupBy,
    rows: report.rows.map((row) => ({
      label: row.keyLabel,
      inflow: row.inflow,
      returned: row.returned,
      outflow: row.outflow,
      adjustmentIn: row.adjustmentIn,
      adjustmentOut: row.adjustmentOut,
      reversal: row.reversal,
      net: row.net,
    })),
    totals: {
      inflow: report.totals.inflow,
      returned: report.totals.returned,
      outflow: report.totals.outflow,
      adjustmentIn: report.totals.adjustmentIn,
      adjustmentOut: report.totals.adjustmentOut,
      reversal: report.totals.reversal,
      net: report.totals.net,
    },
  }
  const context = await printContext('movements', report.to, options)
  return generate(
    'movements',
    renderMovementsReport(data, TEMPLATE_VERSIONS.movements, context),
    { from: report.from, to: report.to, groupBy: report.groupBy, lang: options.lang ?? 'ar' },
    actorUserId,
  )
}

/**
 * تقرير أمين المخزن: one storekeeper's work over a period.
 *
 * The figures come from reports.storekeeperReport, the function the screen reads,
 * and the permits behind the recorded figure are listed under it. The keeper's
 * name is read from the users table so the paper names him even if the account
 * has since been deactivated, which is the same reason the report counts by id.
 */
export async function storekeeperReport(
  userId: string,
  from: string,
  to: string,
  actorUserId: string,
  options: PrintOptions = {},
): Promise<GeneratedDocument> {
  const report = await reports.storekeeperReport(userId, from, to)
  const keeper = await query<{ username: string; fullName: string }>(
    `SELECT username, full_name AS "fullName" FROM users WHERE id = $1`,
    [userId],
  )
  const data: StorekeeperReportData = {
    from: report.from,
    to: report.to,
    generatedAt: printedAt(report.to),
    // The paper names the man, not his login: a sheet signed by "keeper" tells
    // nobody which keeper.
    keeperName: keeper[0]?.fullName ?? keeper[0]?.username ?? userId,
    counts: {
      submissions: report.submissions,
      approvals: report.approvals,
      rejections: report.rejections,
      pending: report.pending,
      conflicted: report.conflicted,
      adjustments: report.adjustments,
    },
    permits: report.permits.map((permit) => ({
      permitNo: permit.permitNo,
      permitDate: permit.permitDate ?? '',
      status: permit.status,
      qty: permit.qty,
      lines: permit.lines,
      items: permit.items,
      chambers: permit.chambers,
    })),
  }
  const context = await printContext('storekeeper', report.to, options)
  return generate(
    'storekeeper',
    renderStorekeeperReport(data, TEMPLATE_VERSIONS.storekeeper, context),
    { userId, from: report.from, to: report.to, lang: options.lang ?? 'ar' },
    actorUserId,
  )
}

/**
 * الأصناف الراكدة: the batches nothing has left for the configured number of days.
 *
 * The rows come from reports.slowMovingReport, the function the screen reads, so
 * the paper and the screen cannot disagree about which batch is slow.
 */
export async function slowStockReport(
  asOf: string,
  actorUserId: string,
  scopeWarehouseIds?: string[],
  options: PrintOptions = {},
): Promise<GeneratedDocument> {
  const report = await reports.slowMovingReport({ asOf, scopeWarehouseIds })
  const data: SlowStockReportData = {
    asOf,
    generatedAt: printedAt(asOf),
    days: report.days,
    rows: report.rows.map((row) => ({
      chamber: row.chamberCode,
      item: row.itemCode,
      itemName: row.itemNameAr,
      productionDate: row.productionDate,
      expiryDate: row.expiryDate,
      qty: row.qty,
      lastOutflowDate: row.lastOutflowDate,
      daysWithoutOutflow: row.daysWithoutOutflow,
      daysToExpiry: row.daysToExpiry,
    })),
  }
  const context = await printContext('slow', asOf, options)
  return generate(
    'slow',
    renderSlowStockReport(data, TEMPLATE_VERSIONS.slow, context),
    { asOf, lang: options.lang ?? 'ar' },
    actorUserId,
  )
}

/**
 * الحركات اليدوية: one page of the ledger, with the filters that produced it.
 *
 * The rows come from the same movements.list the screen reads, with the same
 * filters and the same paging, so the paper holds exactly what the screen holds.
 * The sheet names its filters in the facts box, because a filtered print that does
 * not say what it filtered reads as the whole ledger (owner, 2026-12-12).
 */
export async function ledgerReport(
  actor: AuthContext,
  filters: { itemId?: string; expiryDate?: string; types?: string[]; page: number; limit: number },
  options: PrintOptions = {},
): Promise<GeneratedDocument> {
  const limit = Math.min(Math.max(filters.limit, 1), 200)
  const page = Math.max(filters.page, 1)
  const listed = await movements.list(
    {
      ...(filters.itemId === undefined ? {} : { itemId: filters.itemId }),
      ...(filters.expiryDate === undefined ? {} : { expiryDate: filters.expiryDate }),
      ...(filters.types === undefined || filters.types.length === 0 ? {} : { types: filters.types }),
      limit,
      offset: (page - 1) * limit,
    },
    actor,
  )
  const W = printWords(options.lang).ledger
  const typeLabel = (row: (typeof listed.rows)[number]): string =>
    row.type === 'adjustment'
      ? row.qtyDelta < 0
        ? W.types.adjustmentOut
        : W.types.adjustmentIn
      : ((W.types as Record<string, string>)[row.type] ?? row.type)
  const itemName = listed.rows.length === 0 ? '' : listed.rows[0]!.itemNameAr
  const data: LedgerReportData = {
    // The sheet is dated the day it prints, not the day of its first row: the rows
    // carry their own dates, and a header that changes with the page's contents
    // would date the same ledger differently on every page (owner, 2026-12-15).
    asOf: todayInCairo(),
    generatedAt: printedAt(todayInCairo()),
    filters: {
      item: filters.itemId === undefined ? W.allItems : itemName,
      expiry: filters.expiryDate ?? '',
      types:
        filters.types === undefined || filters.types.length === 0
          ? W.allTypes
          : filters.types.map((token) => (W.types as Record<string, string>)[token] ?? token).join(' · '),
    },
    page,
    pages: Math.max(1, Math.ceil(listed.total / limit)),
    total: listed.total,
    rows: listed.rows.map((row) => ({
      date: row.movementDate,
      type: typeLabel(row),
      item: row.itemNameAr,
      chamber: row.warehouseCode,
      qty: String(row.type === 'adjustment' ? row.qtyDelta : row.qty),
      permit: row.permitNo === null ? (row.source === 'app' ? W.types.app : '—') : `#${row.permitNo}`,
      reason: row.reason ?? '—',
    })),
  }
  const context = await printContext('ledger', data.asOf, options)
  return generate(
    'ledger',
    renderLedgerReport(data, TEMPLATE_VERSIONS.ledger, context),
    { page, limit, itemId: filters.itemId ?? null, expiryDate: filters.expiryDate ?? null, types: filters.types ?? [], lang: options.lang ?? 'ar' },
    actor.userId,
  )
}

/**
 * الملخص: the stock report's summary section as its own sheet.
 *
 * The figures come from reports.kpis, the function the screen reads, so the sheet
 * and the block on the screen cannot disagree. No code in the corner: the block is
 * four numbers about a period, and there is no record behind it a phone could check.
 */
export async function stockSummary(
  from: string,
  to: string,
  actorUserId: string,
  scopeWarehouseIds?: string[],
  options: PrintOptions = {},
): Promise<GeneratedDocument> {
  const figures = await reports.kpis(from, to, scopeWarehouseIds)
  const data: StockSummaryData = {
    from: figures.from,
    to: figures.to,
    generatedAt: printedAt(figures.to),
    turnover: figures.turnover,
    avgAgeDays: figures.avgAgeDays,
    expiredValueCartons: figures.expiredValueCartons,
    dispatchPerDay: figures.dispatchPerDay,
  }
  const context: PaperContext = { lang: options.lang, company: await loadCompany() }
  return generate(
    'stockSummary',
    renderStockSummary(data, TEMPLATE_VERSIONS.stockSummary, context),
    { from, to, lang: options.lang ?? 'ar' },
    actorUserId,
  )
}

/**
 * المطابقة: the day's figures line by line, as the screen's block shows them.
 *
 * The figures are reports.reconciliation's own totals, so the sheet and the block
 * cannot disagree; the per-batch rows behind them stay on the screen, where they
 * can be scrolled, exactly as the block does today.
 */
export async function reconciliationSheet(
  date: string,
  actorUserId: string,
  scopeWarehouseIds?: string[],
  options: PrintOptions = {},
): Promise<GeneratedDocument> {
  const sheet = await reports.reconciliation(date, undefined, scopeWarehouseIds)
  const data: ReconciliationData = { date: sheet.date, generatedAt: printedAt(sheet.date), totals: sheet.totals }
  const context: PaperContext = { lang: options.lang, company: await loadCompany() }
  return generate(
    'reconciliation',
    renderReconciliation(data, TEMPLATE_VERSIONS.reconciliation, context),
    { date, lang: options.lang ?? 'ar' },
    actorUserId,
  )
}

/**
 * الأعمار: the permits still waiting, by chamber, with the age of the oldest.
 *
 * The buckets come from the same bulk.aging the screen's ageing block reads, at the
 * same 24 hours the screen asks for by default, so the paper and the screen agree.
 */
export async function agingSheet(
  olderThanHours: number,
  actorUserId: string,
  options: PrintOptions = {},
): Promise<GeneratedDocument> {
  const asOf = todayInCairo()
  const buckets = await bulk.aging(olderThanHours, 'warehouse')
  const data: AgingData = {
    asOf,
    generatedAt: printedAt(asOf),
    olderThanHours,
    buckets: buckets.map((bucket) => ({
      chamber: bucket.warehouseNameAr ?? bucket.storekeeper ?? '—',
      code: bucket.warehouseCode ?? '',
      count: bucket.count,
      oldestHours: bucket.oldestHours,
    })),
  }
  const context: PaperContext = { lang: options.lang, company: await loadCompany() }
  return generate(
    'aging',
    renderAging(data, TEMPLATE_VERSIONS.aging, context),
    { olderThanHours, asOf, lang: options.lang ?? 'ar' },
    actorUserId,
  )
}

export async function expiryReport(
  asOf: string,
  actorUserId: string,
  scopeWarehouseIds?: string[],
  options: PrintOptions = {},
): Promise<GeneratedDocument> {
  // Same rule as the stock page: the batches and the cartons are the ledger at
  // the day in the header, from the same function the expiry screen reads, so
  // the paper and the screen cannot disagree about a batch.
  const reported = await reports.expiryReport({ asOf, scopeWarehouseIds })
  const rows = [...reported].sort(
    (a, b) =>
      a.expiryDate.localeCompare(b.expiryDate) ||
      a.chamberCode.localeCompare(b.chamberCode) ||
      a.itemCode.localeCompare(b.itemCode),
  )

  const data: ExpiryReportData = {
    asOf,
    generatedAt: printedAt(asOf),
    // The cartons already past their date, over the same rows and the same
    // scope as the page: a report that says 42 beside rows totalling 42 can be
    // checked by the man holding it.
    expiredCartons: rows.filter((row) => row.daysRemaining < 0).reduce((sum, row) => sum + Number(row.qty), 0),
    rows: rows.map((row) => ({
      chamber: row.chamberCode,
      item: row.itemCode,
      itemName: row.itemNameAr,
      productionDate: row.productionDate,
      expiryDate: row.expiryDate,
      daysRemaining: row.daysRemaining,
      // The shared band names the fresh state `ok`; the printed sheet's own
      // dictionary spells it that way, so the report's `green` is translated
      // back before the page looks the word up.
      band: row.band === 'green' ? 'ok' : row.band,
      qty: row.qty,
    })),
  }

  const context = await printContext('expiry', asOf, options)
  return generate(
    'expiry',
    renderExpiryReport(data, TEMPLATE_VERSIONS.expiry, context),
    { asOf, lang: options.lang ?? 'ar' },
    actorUserId,
  )
}

/** The facts a movement note prints, whichever way the stock is going. */
type MovementNoteRow = {
  id: string
  movementNo: string
  type: string
  permitNo: string | null
  movementDate: string
  itemName: string
  productionDate: string
  expiryDate: string
  qty: number
  chamber: string
  destinationName: string | null
  receiverName: string | null
  storekeeperName: string
  recordedAt: string | null
  reason: string | null
}

async function loadMovementNote(movementId: string): Promise<MovementNoteRow | undefined> {
  const rows = await query<MovementNoteRow>(
    `SELECT m.id, m.movement_no AS "movementNo", m.type::text AS "type",
            p.permit_no AS "permitNo", m.movement_date::text AS "movementDate",
            i.name_ar AS "itemName", b.production_date::text AS "productionDate",
            b.expiry_date::text AS "expiryDate", m.qty,
            w.code AS chamber, d.name_ar AS "destinationName",
            m.receiver_name AS "receiverName", u.username AS "storekeeperName",
            m.recorded_at_device::text AS "recordedAt", m.reason
       FROM movements m
       JOIN batches b ON b.id = m.batch_id
       JOIN warehouses w ON w.id = b.warehouse_id
       JOIN items i ON i.id = b.item_id
       JOIN users u ON u.id = m.storekeeper_user_id
       LEFT JOIN permits p ON p.id = m.permit_id
       LEFT JOIN destinations d ON d.id = m.destination_id
      WHERE m.id = $1`,
    [movementId],
  )
  return rows[0]
}

export async function dispatchNote(
  movementId: string,
  actorUserId: string,
  options: PrintOptions = {},
): Promise<GeneratedDocument> {
  const row = await loadMovementNote(movementId)
  if (row === undefined) throw new Error('movement not found')

  const data: DispatchNoteData = {
    generatedAt: printedAt(row.movementDate),
    movementNo: row.movementNo,
    permitNo: row.permitNo,
    movementDate: row.movementDate,
    itemName: row.itemName,
    productionDate: row.productionDate,
    expiryDate: row.expiryDate,
    qty: row.qty,
    chamber: row.chamber,
    destinationName: row.destinationName,
    receiverName: row.receiverName,
    storekeeperName: row.storekeeperName,
    recordedAt: row.recordedAt,
  }

  const context = await printContext('dispatchNote', movementId, options)
  return generate(
    'dispatchNote',
    renderDispatchNote(data, TEMPLATE_VERSIONS.dispatchNote, context),
    { movementId, lang: options.lang ?? 'ar' },
    actorUserId,
  )
}

/**
 * The paper for goods coming in.
 *
 * Only a movement that adds stock has a receipt to sign: an inflow, or a return
 * coming back from a destination. Asking for the note on an outflow is a mistake
 * in the caller, and it says so instead of printing a sheet with the wrong
 * meaning on it.
 */
export async function inboundNote(
  movementId: string,
  actorUserId: string,
  options: PrintOptions = {},
): Promise<GeneratedDocument> {
  const row = await loadMovementNote(movementId)
  if (row === undefined) throw errors.notFound('movement')
  if (row.type !== 'inflow' && row.type !== 'return') {
    throw errors.validationFailed([
      { path: 'movementId', message: 'a goods received note is printed for stock coming in, not going out' },
    ])
  }

  const data: InboundNoteData = {
    generatedAt: printedAt(row.movementDate),
    movementNo: row.movementNo,
    permitNo: row.permitNo,
    movementDate: row.movementDate,
    itemName: row.itemName,
    productionDate: row.productionDate,
    expiryDate: row.expiryDate,
    qty: row.qty,
    chamber: row.chamber,
    storekeeperName: row.storekeeperName,
    recordedAt: row.recordedAt,
    note: row.reason,
  }

  const context = await printContext('inboundNote', movementId, options)
  return generate(
    'inboundNote',
    renderInboundNote(data, TEMPLATE_VERSIONS.inboundNote, context),
    { movementId, lang: options.lang ?? 'ar' },
    actorUserId,
  )
}

/** What has been printed, newest first, so the record is browsable. */
export async function list(limit: number): Promise<
  { id: string; kind: string; templateVersion: string; sha256: string; byteSize: number; generatedAt: Date }[]
> {
  return query(
    `SELECT id, kind, template_version AS "templateVersion", encode(sha256, 'hex') AS sha256,
            byte_size AS "byteSize", generated_at AS "generatedAt"
       FROM documents ORDER BY generated_at DESC LIMIT $1`,
    [limit],
  )
}
