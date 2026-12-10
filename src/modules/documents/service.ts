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
 *  2. The same document prints the same bytes twice. Chromium writes the wall
 *     clock and a random document id into every PDF, so those two fields are
 *     rewritten to fixed values before the bytes are hashed and stored. Without
 *     that step "generate it again" would produce a different file every time.
 *  3. Every page carries the company it belongs to (settings, typed once) and the
 *     code that proves the sheet, so a printed page can be checked from a phone.
 */
import { createHash } from 'node:crypto'
import { query } from '../../db/pool.js'
import { renderPdf } from '../../lib/permit-pdf.js'
import { loadThresholds } from '../../lib/expiry.js'
import { printContext } from '../../lib/paper-context.js'
import type { PrintLanguage } from '../../lib/print-words.js'
import { errors } from '../../lib/errors.js'
import { reconciliation } from '../reports/service.js'
import {
  renderDailyReport,
  renderDispatchNote,
  renderExpiryReport,
  renderInboundNote,
  renderStockReport,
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

function bandFor(days: number, thresholds: { red: number; orange: number; yellow: number }): string {
  if (days <= thresholds.red) return 'red'
  if (days <= thresholds.orange) return 'orange'
  if (days <= thresholds.yellow) return 'yellow'
  return 'green'
}

export async function dailyReport(
  date: string,
  actorUserId: string,
  options: PrintOptions = {},
): Promise<GeneratedDocument> {
  const sheet = await reconciliation(date)

  const chambers = await query<{ code: string }>(`SELECT code FROM warehouses ORDER BY code`)
  const batchChamber = await query<{ batchId: string; code: string }>(
    `SELECT b.id AS "batchId", w.code FROM batches b JOIN warehouses w ON w.id = b.warehouse_id`,
  )
  const chamberOf = new Map(batchChamber.map((row) => [row.batchId, row.code]))

  const lines = new Map<string, DailyReportData['rows'][number]>()
  for (const chamber of chambers) {
    lines.set(chamber.code, {
      chamber: chamber.code,
      opening: 0,
      inflow: 0,
      outflow: 0,
      adjustmentIn: 0,
      adjustmentOut: 0,
      reversal: 0,
      closing: 0,
    })
  }
  for (const row of sheet.rows) {
    const code = chamberOf.get(row.batchId)
    const line = code === undefined ? undefined : lines.get(code)
    if (line === undefined) continue
    line.opening += row.opening
    line.inflow += row.inflow
    line.outflow += row.outflow
    line.adjustmentIn += row.adjustmentIn
    line.adjustmentOut += row.adjustmentOut
    line.reversal += row.reversal
    line.closing += row.closing
  }

  const pending = await query<{ count: number; oldestHours: number }>(
    `SELECT count(*)::int AS count,
            coalesce(round(max(extract(epoch FROM (now() - received_at)) / 3600))::int, 0) AS "oldestHours"
       FROM dispatch_submissions WHERE status = 'pending'`,
  )

  const expired = await query<{ cartons: number }>(
    `SELECT coalesce(sum(bb.qty_on_hand), 0)::numeric(14,3) AS cartons
       FROM batch_balances bb JOIN batches b ON b.id = bb.batch_id
      WHERE b.expiry_date < $1::date AND bb.qty_on_hand > 0`,
    [date],
  )

  const data: DailyReportData = {
    date,
    generatedAt: printedAt(date),
    rows: [...lines.values()].filter(
      (line) => line.opening !== 0 || line.inflow !== 0 || line.outflow !== 0 || line.closing !== 0,
    ),
    totals: sheet.totals,
    pendingApprovals: pending[0]?.count ?? 0,
    oldestPendingHours: pending[0]?.oldestHours ?? 0,
    expiredCartons: expired[0]?.cartons ?? 0,
  }

  const context = await printContext('daily', date, options)
  return generate(
    'daily',
    renderDailyReport(data, TEMPLATE_VERSIONS.daily, context),
    { date, lang: options.lang ?? 'ar' },
    actorUserId,
  )
}

export async function stockReport(
  asOf: string,
  actorUserId: string,
  scopeWarehouseIds?: string[],
  options: PrintOptions = {},
): Promise<GeneratedDocument> {
  const thresholds = await loadThresholds()
  const rows = await query<{ chamber: string; item: string; days: number; cartons: number; batches: number }>(
    `SELECT w.code AS chamber, i.code AS item,
            min(b.expiry_date - $1::date)::int AS days,
            sum(bb.qty_on_hand)::numeric(14,3) AS cartons,
            count(*)::int AS batches
       FROM batch_balances bb
       JOIN batches b ON b.id = bb.batch_id
       JOIN warehouses w ON w.id = b.warehouse_id
       JOIN items i ON i.id = b.item_id
      WHERE bb.qty_on_hand > 0${scopeWarehouseIds === undefined ? '' : ' AND b.warehouse_id = ANY($2::uuid[])'}
      GROUP BY w.code, i.code
      ORDER BY w.code, i.code`,
    scopeWarehouseIds === undefined ? [asOf] : [asOf, scopeWarehouseIds],
  )

  const data: StockReportData = {
    asOf,
    generatedAt: printedAt(asOf),
    rows: rows.map((row) => ({
      chamber: row.chamber,
      item: row.item,
      band: bandFor(row.days, thresholds),
      cartons: row.cartons,
      batches: row.batches,
    })),
  }

  const context = await printContext('stock', asOf, options)
  return generate(
    'stock',
    renderStockReport(data, TEMPLATE_VERSIONS.stock, context),
    { asOf, lang: options.lang ?? 'ar' },
    actorUserId,
  )
}

export async function expiryReport(
  asOf: string,
  actorUserId: string,
  scopeWarehouseIds?: string[],
  options: PrintOptions = {},
): Promise<GeneratedDocument> {
  const thresholds = await loadThresholds()
  const rows = await query<{
    chamber: string
    item: string
    productionDate: string
    expiryDate: string
    days: number
    qty: number
  }>(
    `SELECT w.code AS chamber, i.code AS item,
            b.production_date::text AS "productionDate",
            b.expiry_date::text AS "expiryDate",
            (b.expiry_date - $1::date)::int AS days,
            bb.qty_on_hand AS qty
       FROM batch_balances bb
       JOIN batches b ON b.id = bb.batch_id
       JOIN warehouses w ON w.id = b.warehouse_id
       JOIN items i ON i.id = b.item_id
      WHERE bb.qty_on_hand > 0${scopeWarehouseIds === undefined ? '' : ' AND b.warehouse_id = ANY($2::uuid[])'}
      ORDER BY b.expiry_date, w.code, i.code`,
    scopeWarehouseIds === undefined ? [asOf] : [asOf, scopeWarehouseIds],
  )

  const data: ExpiryReportData = {
    asOf,
    generatedAt: printedAt(asOf),
    rows: rows.map((row) => ({
      chamber: row.chamber,
      item: row.item,
      productionDate: row.productionDate,
      expiryDate: row.expiryDate,
      daysRemaining: row.days,
      band: bandFor(row.days, thresholds),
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
