/**
 * The HTML behind each printed document (plan section 4.11).
 *
 * Chromium prints these, so the rules that matter are the print rules: one font
 * that travels inside the page (lib/paper.ts carries Cairo as a data URI, so a
 * warehouse with no internet prints what the desk shows), `dir` and `lang` on the
 * document, a table header that repeats instead of orphaning, no row cut across a
 * page, and a footer band that numbers the pages. The dates are printed as
 * DD-MM-YYYY by hand, exactly like the phone, because a date left to the bidi
 * algorithm reads differently depending on what surrounds it.
 *
 * Every word on the page comes from strings.ts, and every piece of furniture
 * (the band, the strip, the table, the footer, the code) from lib/paper.ts: a
 * template here is only the fields its document carries.
 */
import { escapeHtml, formatDate, isolate, ltr, paperDocument, type PaperContext } from '../../lib/paper.js'
import { documentStrings } from './strings.js'

export { escapeHtml, formatDate, ltr }
export type { PaperContext }

/** A figure in a numeric cell: isolated, so it prints left to right. */
function num(value: string | number): string {
  return `<td class="num" dir="ltr">${escapeHtml(value)}</td>`
}

export type DailyReportData = {
  date: string
  generatedAt: string
  rows: {
    chamber: string
    opening: number
    inflow: number
    outflow: number
    adjustmentIn: number
    adjustmentOut: number
    reversal: number
    closing: number
  }[]
  totals: {
    opening: number
    inflow: number
    outflow: number
    adjustmentIn: number
    adjustmentOut: number
    reversal: number
    closing: number
  }
  pendingApprovals: number
  oldestPendingHours: number
  expiredCartons: number
}

/** The owner's one page (plan table 92): the day's movements and the backlog. */
export function renderDailyReport(
  data: DailyReportData,
  templateVersion: string,
  context: PaperContext = {},
): string {
  const S = documentStrings(context.lang)
  const body = `
  <table class="cards">
    <tr>
      <td><span class="label">${escapeHtml(S.daily.pending)}</span><span class="value">${escapeHtml(data.pendingApprovals)}</span></td>
      <td><span class="label">${escapeHtml(S.daily.oldest)}</span><span class="value">${escapeHtml(data.oldestPendingHours)}</span></td>
      <td><span class="label">${escapeHtml(S.daily.expired)}</span><span class="value">${escapeHtml(data.expiredCartons)}</span></td>
    </tr>
  </table>
  <table class="grid">
    <thead>
      <tr>
        <th style="width: 17%">${escapeHtml(S.common.chamber)}</th>
        <th>${escapeHtml(S.daily.opening)}</th>
        <th>${escapeHtml(S.daily.inflow)}</th>
        <th>${escapeHtml(S.daily.outflow)}</th>
        <th>${escapeHtml(S.daily.adjustmentIn)}</th>
        <th>${escapeHtml(S.daily.adjustmentOut)}</th>
        <th>${escapeHtml(S.daily.reversal)}</th>
        <th>${escapeHtml(S.daily.closing)}</th>
      </tr>
    </thead>
    <tbody>
      ${data.rows
        .map(
          (row) => `<tr>
        <td>${escapeHtml(row.chamber)}</td>
        ${num(row.opening)}
        ${num(row.inflow)}
        ${num(row.outflow)}
        ${num(row.adjustmentIn)}
        ${num(row.adjustmentOut)}
        ${num(row.reversal)}
        ${num(row.closing)}
      </tr>`,
        )
        .join('')}
    </tbody>
    <tfoot>
      <tr>
        <td>${escapeHtml(S.common.total)}</td>
        ${num(data.totals.opening)}
        ${num(data.totals.inflow)}
        ${num(data.totals.outflow)}
        ${num(data.totals.adjustmentIn)}
        ${num(data.totals.adjustmentOut)}
        ${num(data.totals.reversal)}
        ${num(data.totals.closing)}
      </tr>
    </tfoot>
  </table>
  <table class="sign"><tr><td>${escapeHtml(S.daily.signature)}</td></tr></table>`

  return paperDocument({
    title: S.daily.title,
    subtitle: S.daily.subtitle,
    footerNote: `${S.daily.title} — ${isolate(formatDate(data.date))}`,
    facts: [{ label: S.common.date, value: ltr(formatDate(data.date)) }],
    body,
    templateVersion,
    generatedAt: data.generatedAt,
    ...context,
  })
}

export type StockReportData = {
  asOf: string
  generatedAt: string
  rows: { chamber: string; item: string; band: string; cartons: number; batches: number }[]
}

export function renderStockReport(
  data: StockReportData,
  templateVersion: string,
  context: PaperContext = {},
): string {
  const S = documentStrings(context.lang)
  const bandLabel = (band: string) => (S.bands as Record<string, string>)[band] ?? band
  const body = `
  <table class="grid">
    <thead>
      <tr>
        <th style="width: 15%">${escapeHtml(S.common.chamber)}</th>
        <th>${escapeHtml(S.common.item)}</th>
        <th style="width: 12%">${escapeHtml(S.common.band)}</th>
        <th style="width: 13%">${escapeHtml(S.common.cartons)}</th>
        <th style="width: 12%">${escapeHtml(S.common.batches)}</th>
      </tr>
    </thead>
    <tbody>
      ${data.rows
        .map(
          (row) => `<tr>
        <td>${escapeHtml(row.chamber)}</td>
        <td>${escapeHtml(row.item)}</td>
        <td>${escapeHtml(bandLabel(row.band))}</td>
        ${num(row.cartons)}
        ${num(row.batches)}
      </tr>`,
        )
        .join('')}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="3" class="total-label">${escapeHtml(S.common.total)}</td>
        ${num(data.rows.reduce((sum, row) => sum + row.cartons, 0))}
        ${num(data.rows.reduce((sum, row) => sum + row.batches, 0))}
      </tr>
    </tfoot>
  </table>`

  return paperDocument({
    title: S.stock.title,
    subtitle: S.stock.subtitle,
    footerNote: `${S.stock.title} — ${isolate(formatDate(data.asOf))}`,
    facts: [{ label: S.stock.asOf, value: ltr(formatDate(data.asOf)) }],
    body,
    templateVersion,
    generatedAt: data.generatedAt,
    ...context,
  })
}

export type ExpiryReportData = {
  asOf: string
  generatedAt: string
  rows: { chamber: string; item: string; productionDate: string; expiryDate: string; daysRemaining: number; band: string; qty: number }[]
}

export function renderExpiryReport(
  data: ExpiryReportData,
  templateVersion: string,
  context: PaperContext = {},
): string {
  const S = documentStrings(context.lang)
  const bandLabel = (band: string) => (S.bands as Record<string, string>)[band] ?? band
  const body = `
  <table class="grid">
    <thead>
      <tr>
        <th style="width: 12%">${escapeHtml(S.common.chamber)}</th>
        <th>${escapeHtml(S.common.item)}</th>
        <th style="width: 12%">${escapeHtml(S.expiry.produced)}</th>
        <th style="width: 12%">${escapeHtml(S.expiry.expires)}</th>
        <th style="width: 12%">${escapeHtml(S.expiry.daysLeft)}</th>
        <th style="width: 11%">${escapeHtml(S.common.band)}</th>
        <th style="width: 11%">${escapeHtml(S.expiry.qty)}</th>
      </tr>
    </thead>
    <tbody>
      ${data.rows
        .map(
          (row) => `<tr>
        <td>${escapeHtml(row.chamber)}</td>
        <td>${escapeHtml(row.item)}</td>
        <td class="num" dir="ltr">${ltr(formatDate(row.productionDate))}</td>
        <td class="num" dir="ltr">${ltr(formatDate(row.expiryDate))}</td>
        ${num(row.daysRemaining)}
        <td>${escapeHtml(bandLabel(row.band))}</td>
        ${num(row.qty)}
      </tr>`,
        )
        .join('')}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="6" class="total-label">${escapeHtml(S.common.total)}</td>
        ${num(data.rows.reduce((sum, row) => sum + row.qty, 0))}
      </tr>
    </tfoot>
  </table>`

  return paperDocument({
    title: S.expiry.title,
    subtitle: S.expiry.subtitle,
    footerNote: `${S.expiry.title} — ${isolate(formatDate(data.asOf))}`,
    facts: [{ label: S.stock.asOf, value: ltr(formatDate(data.asOf)) }],
    body,
    templateVersion,
    generatedAt: data.generatedAt,
    ...context,
  })
}

export type DispatchNoteData = {
  generatedAt: string
  /**
   * The number printed on the paper (M-2026-000417), never the row's uuid: the
   * note is handed to a receiver and can be shown to an inspector, so the
   * number has to be one a person can read out loud and write down. The uuid
   * stays the internal key.
   */
  movementNo: string
  permitNo: string | null
  movementDate: string
  itemName: string
  productionDate: string | null
  expiryDate: string | null
  qty: number
  chamber: string
  destinationName: string | null
  receiverName: string | null
  storekeeperName: string
  /** Null when the phone never stamped the moment (an approved submission has
   * the server's time instead), which prints as a dash rather than a blank. */
  recordedAt: string | null
}

/** The note that goes with the cartons, on A5 so it fits a pocket. */
export function renderDispatchNote(
  data: DispatchNoteData,
  templateVersion: string,
  context: PaperContext = {},
): string {
  const S = documentStrings(context.lang)
  const row = (label: string, value: string) =>
    `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`
  /** A row whose value is a date, a time or a number, printed left to right. */
  const rowLtr = (label: string, value: string) =>
    `<tr><th>${escapeHtml(label)}</th><td>${ltr(value)}</td></tr>`

  const body = `
  <table class="facts">
    ${rowLtr(S.dispatchNote.movementNo, data.movementNo)}
    ${rowLtr(S.dispatchNote.permitNo, data.permitNo ?? '-')}
    ${rowLtr(S.common.date, formatDate(data.movementDate))}
    ${row(S.common.item, data.itemName)}
    ${rowLtr(S.dispatchNote.productionDate, formatDate(data.productionDate))}
    ${rowLtr(S.dispatchNote.expiryDate, formatDate(data.expiryDate))}
    ${rowLtr(S.dispatchNote.qty, String(data.qty))}
    ${row(S.common.chamber, data.chamber)}
    ${row(S.dispatchNote.destination, data.destinationName ?? '-')}
    ${row(S.dispatchNote.receiver, data.receiverName ?? '-')}
    ${row(S.dispatchNote.storekeeper, data.storekeeperName)}
    ${rowLtr(S.dispatchNote.recordedAt, data.recordedAt ?? '-')}
  </table>
  <table class="sign">
    <tr>
      <td>${escapeHtml(S.dispatchNote.storekeeperSign)}</td>
      <td>${escapeHtml(S.dispatchNote.receiverSign)}</td>
    </tr>
  </table>`

  return paperDocument({
    size: 'A5',
    title: S.dispatchNote.title,
    subtitle: S.dispatchNote.subtitle,
    footerNote: `${S.dispatchNote.title} — ${isolate(data.movementNo)}`,
    body,
    templateVersion,
    generatedAt: data.generatedAt,
    ...context,
  })
}

export type InboundNoteData = {
  generatedAt: string
  /** The number a person reads out loud (M-2026-000417), never the uuid. */
  movementNo: string
  /** An inflow carries no permit, so the row prints a dash; a return may. */
  permitNo: string | null
  movementDate: string
  itemName: string
  productionDate: string | null
  expiryDate: string | null
  qty: number
  chamber: string
  storekeeperName: string
  recordedAt: string | null
  /** The movement's own note, when the storekeeper wrote one. */
  note: string | null
}

/**
 * The paper for goods coming in.
 *
 * The delivery note covers stock leaving the warehouse; nothing was signed when
 * stock arrived, which left the chamber's increase resting on the app alone. This
 * is the other half: the same sheet, the same A5 pocket size, with the two
 * signatures that make an arrival a fact two people agree on. Who delivered is
 * not in the record for an inflow (the movement has no supplier), so the sheet
 * carries a line to write that name on rather than a field the system pretends
 * to know.
 */
export function renderInboundNote(
  data: InboundNoteData,
  templateVersion: string,
  context: PaperContext = {},
): string {
  const S = documentStrings(context.lang)
  const row = (label: string, value: string) =>
    `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`
  const rowLtr = (label: string, value: string) =>
    `<tr><th>${escapeHtml(label)}</th><td>${ltr(value)}</td></tr>`

  const body = `
  <table class="facts">
    ${rowLtr(S.receiptNote.movementNo, data.movementNo)}
    ${rowLtr(S.receiptNote.permitNo, data.permitNo ?? '-')}
    ${rowLtr(S.common.date, formatDate(data.movementDate))}
    ${row(S.common.item, data.itemName)}
    ${rowLtr(S.receiptNote.productionDate, formatDate(data.productionDate))}
    ${rowLtr(S.receiptNote.expiryDate, formatDate(data.expiryDate))}
    ${rowLtr(S.receiptNote.qty, String(data.qty))}
    ${row(S.common.chamber, data.chamber)}
    ${row(S.receiptNote.storekeeper, data.storekeeperName)}
    ${rowLtr(S.receiptNote.recordedAt, data.recordedAt ?? '-')}
    ${row(S.receiptNote.deliveredBy, '')}
  </table>
  ${
    data.note === null || data.note === ''
      ? ''
      : `<div class="note">${escapeHtml(S.receiptNote.note)}: ${escapeHtml(data.note)}</div>`
  }
  <table class="sign">
    <tr>
      <td>${escapeHtml(S.receiptNote.deliveredBySign)}</td>
      <td>${escapeHtml(S.receiptNote.storekeeperSign)}</td>
    </tr>
  </table>`

  return paperDocument({
    size: 'A5',
    title: S.receiptNote.title,
    subtitle: S.receiptNote.subtitle,
    footerNote: `${S.receiptNote.title} — ${isolate(data.movementNo)}`,
    body,
    templateVersion,
    generatedAt: data.generatedAt,
    ...context,
  })
}
