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
import { printWords } from '../../lib/print-words.js'
import {
  DASH,
  dateOrDash,
  factsTable,
  renderA4Page,
  section,
  type Fact,
} from '../../lib/print-layout.js'
import { statusLabel } from '../../lib/permit-words.js'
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
    returned: number
    outflow: number
    adjustmentIn: number
    adjustmentOut: number
    reversal: number
    closing: number
  }[]
  totals: {
    opening: number
    inflow: number
    returned: number
    outflow: number
    adjustmentIn: number
    adjustmentOut: number
    reversal: number
    closing: number
  }
  pendingApprovals: number
  oldestPendingHours: number
}

/**
 * The owner's one page (plan table 92): the day's movements and the backlog.
 *
 * It wears the same A4 frame as the permit (lib/print-layout.ts): the company
 * and its mark in the header, the code that proves the sheet, the day the report
 * covers stated in the header box, the table under a section bar, and the print
 * time and page number in the footer. The date is the day reported on, never the
 * day it was printed: the two are different facts and a report reprinted a week
 * later must still say which day it is about.
 *
 * The three figures the old sheet put in a strip above the table were not all
 * the same kind of fact. The two approval figures belong to the day's work and
 * stay, as facts beside the date. The expired cartons belong to the expiry
 * report and are not a movement figure, so they are not printed here.
 *
 * مرتجع is a column of its own between وارد and صادر. The page is added up by
 * whoever holds it, and a day with a return on it used to print a closing figure
 * its own columns could not reach.
 */
export function renderDailyReport(
  data: DailyReportData,
  templateVersion: string,
  context: PaperContext = {},
): string {
  const S = documentStrings(context.lang)
  const L = printWords(context.lang).layout
  const C = printWords(context.lang).common
  const money = (value: number) => ltr(String(value))

  const table = `<table class="lines">
    <colgroup>
      <col style="width:11%" /><col style="width:15%" /><col style="width:10%" /><col style="width:9%" />
      <col style="width:9%" /><col style="width:11%" /><col style="width:11%" /><col style="width:9%" />
      <col style="width:15%" />
    </colgroup>
    <thead>
      <tr>
        <th>${escapeHtml(S.common.chamber)}</th>
        <th>${escapeHtml(S.daily.opening)}</th>
        <th>${escapeHtml(S.daily.inflow)}</th>
        <th>${escapeHtml(S.daily.returned)}</th>
        <th>${escapeHtml(S.daily.outflow)}</th>
        <th>${escapeHtml(S.daily.adjustmentIn)}</th>
        <th>${escapeHtml(S.daily.adjustmentOut)}</th>
        <th>${escapeHtml(S.daily.reversal)}</th>
        <th>${escapeHtml(S.daily.closing)}</th>
      </tr>
    </thead>
    <tbody>
      ${
        data.rows.length === 0
          ? `<tr class="empty"><td colspan="9">${escapeHtml(L.emptyDay)}</td></tr>`
          : data.rows
              .map(
                (entry) =>
                  `<tr><td class="c">${escapeHtml(entry.chamber)}</td>${[
                    entry.opening,
                    entry.inflow,
                    entry.returned,
                    entry.outflow,
                    entry.adjustmentIn,
                    entry.adjustmentOut,
                    entry.reversal,
                    entry.closing,
                  ]
                    .map((value) => `<td class="num">${money(value)}</td>`)
                    .join('')}</tr>`,
              )
              .join('')
      }
      <tr class="total">
        <td class="c">${escapeHtml(C.total)}</td>
        ${[
          data.totals.opening,
          data.totals.inflow,
          data.totals.returned,
          data.totals.outflow,
          data.totals.adjustmentIn,
          data.totals.adjustmentOut,
          data.totals.reversal,
          data.totals.closing,
        ]
          .map((value) => `<td class="num">${money(value)}</td>`)
          .join('')}
      </tr>
    </tbody>
  </table>`

  const facts: Fact[] = [
    { label: S.daily.pending, html: escapeHtml(String(data.pendingApprovals)) },
    { label: S.daily.oldest, html: escapeHtml(String(data.oldestPendingHours)) },
  ]

  return renderA4Page({
    docTitle: `${S.daily.title} ${formatDate(data.date)}`,
    heading: S.daily.title,
    subheading: S.daily.subtitle,
    refLabel: C.date,
    refValue: formatDate(data.date),
    body: section(L.reportSection, factsTable(facts)) + section(L.dailySection, table),
    notes: null,
    signatures: [{ role: S.daily.signature }],
    footer: { label: L.templateVersion, value: templateVersion },
    // A report runs to as many pages as the day needs, so its head repeats.
    longSheet: true,
    ...context,
  })
}

/** An item as the paper names it: its name, and its code under it. */
function itemCell(name: string, code: string): string {
  return `<td class="item"><span class="item-name">${escapeHtml(name)}</span><span class="item-code">${escapeHtml(code)}</span></td>`
}

export type StockReportData = {
  asOf: string
  generatedAt: string
  rows: {
    chamber: string
    /** The item's code, which is what the system is keyed on. */
    item: string
    /** Its Arabic name, which is what the floor knows it by. Both are printed. */
    itemName: string
    band: string
    cartons: number
    batches: number
  }[]
}

/**
 * What is in the building, item by item (plan table 92).
 *
 * The same A4 frame as the daily report and the permits (lib/print-layout.ts):
 * the owner's mark and company in the header, the code that proves the sheet, the
 * day the figures were read in the header box, the table under a section bar, the
 * signature at the foot and the print time under it. `asOf` is the end of the day
 * the figures describe, which is not the day the sheet was printed.
 *
 * The band is kept as a column rather than a colour: a band the printer cannot
 * see is a band nobody can read off the paper.
 */
export function renderStockReport(
  data: StockReportData,
  templateVersion: string,
  context: PaperContext = {},
): string {
  const S = documentStrings(context.lang)
  const L = printWords(context.lang).layout
  const C = printWords(context.lang).common
  const bandLabel = (band: string) => (S.bands as Record<string, string>)[band] ?? band
  const cartons = data.rows.reduce((sum, row) => sum + row.cartons, 0)
  const batches = data.rows.reduce((sum, row) => sum + row.batches, 0)

  const table = `<table class="lines">
    <colgroup>
      <col style="width:14%" /><col style="width:32%" /><col style="width:17%" />
      <col style="width:19%" /><col style="width:18%" />
    </colgroup>
    <thead>
      <tr>
        <th>${escapeHtml(S.common.chamber)}</th>
        <th>${escapeHtml(S.common.item)}</th>
        <th>${escapeHtml(S.common.band)}</th>
        <th>${escapeHtml(S.common.cartons)}</th>
        <th>${escapeHtml(S.common.batches)}</th>
      </tr>
    </thead>
    <tbody>
      ${
        data.rows.length === 0
          ? `<tr class="empty"><td colspan="5">${escapeHtml(L.emptyStock)}</td></tr>`
          : data.rows
              .map(
                (row) =>
                  `<tr><td class="c">${escapeHtml(row.chamber)}</td>${itemCell(row.itemName, row.item)}<td class="c">${escapeHtml(bandLabel(row.band))}</td>${num(row.cartons)}${num(row.batches)}</tr>`,
              )
              .join('')
      }
      <tr class="total">
        <td class="c" colspan="3">${escapeHtml(C.total)}</td>
        ${num(cartons)}
        ${num(batches)}
      </tr>
    </tbody>
  </table>`

  const facts: Fact[] = [
    { label: S.stock.asOf, html: ltr(formatDate(data.asOf)) },
    { label: L.lineCount, html: escapeHtml(String(data.rows.length)) },
  ]

  return renderA4Page({
    docTitle: `${S.stock.title} ${formatDate(data.asOf)}`,
    heading: S.stock.title,
    subheading: S.stock.subtitle,
    refLabel: C.date,
    refValue: formatDate(data.asOf),
    body: section(L.reportSection, factsTable(facts)) + section(L.stockSection, table),
    notes: null,
    signatures: [{ role: S.stock.signature }],
    footer: { label: L.templateVersion, value: templateVersion },
    // A report runs to as many pages as the day needs, so its head repeats.
    longSheet: true,
    ...context,
  })
}

/**
 * The sheet the counter carries into the chamber.
 *
 * Blind on purpose: no book balance is in this data at all, so it cannot be
 * printed or read off the paper (the assistant's call, accepted by the owner on
 * 9 December). The columns are the ones the count screen shows, in the same
 * order, so a number written here lands on the line the counter wrote.
 */
export type CountSheetData = {
  date: string
  generatedAt: string
  chamberNameAr: string
  chamberCode: string
  countLabel: string
  rows: { itemCode: string; itemName: string; productionDate: string; expiryDate: string }[]
}

export function renderCountSheet(
  data: CountSheetData,
  templateVersion: string,
  context: PaperContext = {},
): string {
  const S = documentStrings(context.lang)
  const L = printWords(context.lang).layout
  const C = printWords(context.lang).common
  const W = S.countSheet

  const table = `<table class="lines">
    <colgroup>
      <col style="width:7%" /><col style="width:15%" /><col style="width:27%" />
      <col style="width:15%" /><col style="width:15%" /><col style="width:21%" />
    </colgroup>
    <thead>
      <tr>
        <th>${escapeHtml(W.lineNo)}</th>
        <th>${escapeHtml(C.itemCode)}</th>
        <th>${escapeHtml(C.item)}</th>
        <th>${escapeHtml(W.production)}</th>
        <th>${escapeHtml(W.expiry)}</th>
        <th>${escapeHtml(W.qty)}</th>
      </tr>
    </thead>
    <tbody>
      ${
        data.rows.length === 0
          ? `<tr class="empty"><td colspan="6">${escapeHtml(L.emptyStock)}</td></tr>`
          : data.rows
              .map(
                (row, index) =>
                  `<tr><td class="c">${index + 1}</td><td class="num">${escapeHtml(row.itemCode)}</td>${itemCell(row.itemName, '')}<td class="num">${dateOrDash(row.productionDate)}</td><td class="num">${dateOrDash(row.expiryDate)}</td><td class="blank"></td></tr>`,
              )
              .join('')
      }
    </tbody>
  </table>`

  const facts: Fact[] = [
    { label: C.chamber, html: `${escapeHtml(data.chamberNameAr)} <span class="ltr">${escapeHtml(data.chamberCode)}</span>` },
    { label: W.count, html: ltr(data.countLabel) },
    { label: C.date, html: ltr(formatDate(data.date)) },
    { label: W.lines, html: escapeHtml(String(data.rows.length)) },
  ]

  return renderA4Page({
    docTitle: `${W.title} ${formatDate(data.date)}`,
    heading: W.title,
    subheading: W.subtitle,
    // The chamber rides in the head, not only in the facts box: the head repeats
    // on every page, so a sheet that has lost its first page still says which
    // chamber it belongs to and two chambers' sheets cannot be shuffled together
    // (owner, 2026-12-15).
    badge: `${data.chamberNameAr} · ${data.chamberCode}`,
    refLabel: C.date,
    refValue: formatDate(data.date),
    body: section(L.reportSection, factsTable(facts)) + section(W.title, table),
    notes: W.foot,
    signatures: [{ role: `${W.countedBy} / ${W.signature}` }],
    footer: { label: L.templateVersion, value: templateVersion },
    longSheet: true,
    ...context,
  })
}

export type MovementsReportData = {
  from: string
  to: string
  generatedAt: string
  groupBy: 'day' | 'item' | 'warehouse' | 'type' | 'destination'
  rows: {
    label: string
    inflow: number
    returned: number
    outflow: number
    adjustmentIn: number
    adjustmentOut: number
    reversal: number
    net: number
  }[]
  totals: {
    inflow: number
    returned: number
    outflow: number
    adjustmentIn: number
    adjustmentOut: number
    reversal: number
    net: number
  }
}

/**
 * تقرير الحركات: the movement the screen groups by day, item, chamber, type or
 * destination, on paper.
 *
 * The columns are the screen's columns and the workbook's: وارد, مرتجع, صادر, the
 * two تسوية figures kept apart rather than netted, the signed عكس, and the net.
 * A تسوية of +5 and one of -3 are two corrections, not a net 2, which is why they
 * never collapse into one column here.
 */
export function renderMovementsReport(
  data: MovementsReportData,
  templateVersion: string,
  context: PaperContext = {},
): string {
  const S = documentStrings(context.lang)
  const L = printWords(context.lang).layout
  const C = printWords(context.lang).common
  const D = printWords(context.lang).daily
  const W = S.movements
  const groupHeading = {
    day: W.byDay,
    item: W.byItem,
    warehouse: W.byWarehouse,
    type: W.byType,
    destination: W.byDestination,
  }[data.groupBy]

  const table = `<table class="lines">
    <colgroup>
      <col style="width:22%" /><col style="width:11%" /><col style="width:11%" /><col style="width:11%" />
      <col style="width:11%" /><col style="width:11%" /><col style="width:11%" /><col style="width:12%" />
    </colgroup>
    <thead>
      <tr>
        <th>${escapeHtml(groupHeading)}</th>
        <th>${escapeHtml(D.inflow)}</th>
        <th>${escapeHtml(D.returned)}</th>
        <th>${escapeHtml(D.outflow)}</th>
        <th>${escapeHtml(D.adjustmentIn)}</th>
        <th>${escapeHtml(D.adjustmentOut)}</th>
        <th>${escapeHtml(D.reversal)}</th>
        <th>${escapeHtml(W.net)}</th>
      </tr>
    </thead>
    <tbody>
      ${
        data.rows.length === 0
          ? `<tr class="empty"><td colspan="8">${escapeHtml(L.emptyStock)}</td></tr>`
          : data.rows
              .map(
                (row) =>
                  `<tr><td class="c">${escapeHtml(row.label)}</td>${num(row.inflow)}${num(row.returned)}${num(row.outflow)}${num(row.adjustmentIn)}${num(row.adjustmentOut)}${num(row.reversal)}${num(row.net)}</tr>`,
              )
              .join('')
      }
      <tr class="total">
        <td class="c">${escapeHtml(C.total)}</td>
        ${num(data.totals.inflow)}
        ${num(data.totals.returned)}
        ${num(data.totals.outflow)}
        ${num(data.totals.adjustmentIn)}
        ${num(data.totals.adjustmentOut)}
        ${num(data.totals.reversal)}
        ${num(data.totals.net)}
      </tr>
    </tbody>
  </table>`

  const facts: Fact[] = [
    // One left-to-right run, so the period reads from its first day to its last
    // whatever the page direction is.
    { label: W.period, html: ltr(`${formatDate(data.from)} → ${formatDate(data.to)}`) },
    { label: W.rows, html: escapeHtml(String(data.rows.length)) },
  ]

  return renderA4Page({
    docTitle: `${W.title} ${formatDate(data.from)} — ${formatDate(data.to)}`,
    heading: W.title,
    subheading: W.subtitle,
    // The grouping rides in the head so a page of a report grouped by صنف cannot
    // be read as one grouped by العنبر (owner, 2026-12-15).
    badge: groupHeading,
    refLabel: C.date,
    refValue: formatDate(data.to),
    body: section(L.reportSection, factsTable(facts)) + section(W.title, table),
    notes: null,
    signatures: [{ role: W.signature }],
    footer: { label: L.templateVersion, value: templateVersion },
    longSheet: true,
    ...context,
  })
}

export type StorekeeperReportData = {
  from: string
  to: string
  generatedAt: string
  keeperName: string
  counts: {
    submissions: number
    approvals: number
    rejections: number
    pending: number
    conflicted: number
    adjustments: number
  }
  permits: {
    permitNo: string
    permitDate: string
    status: string
    qty: string
    lines: number
    items: string
    chambers: string
  }[]
}

/**
 * تقرير أمين المخزن: one storekeeper's work over a period.
 *
 * The six figures are the screen's six cells, each with the date it counts named
 * beside it, and the permits behind the recorded figure are listed under them so
 * the number can be checked against its own rows.
 */
export function renderStorekeeperReport(
  data: StorekeeperReportData,
  templateVersion: string,
  context: PaperContext = {},
): string {
  const S = documentStrings(context.lang)
  const L = printWords(context.lang).layout
  const C = printWords(context.lang).common
  const W = S.storekeeper

  const facts: Fact[] = [
    { label: W.keeper, html: escapeHtml(data.keeperName) },
    { label: W.period, html: ltr(`${formatDate(data.from)} → ${formatDate(data.to)}`) },
    { label: W.submissions, html: escapeHtml(String(data.counts.submissions)) },
    { label: W.approvals, html: escapeHtml(String(data.counts.approvals)) },
    { label: W.rejections, html: escapeHtml(String(data.counts.rejections)) },
    { label: W.pending, html: escapeHtml(String(data.counts.pending)) },
    { label: W.conflicted, html: escapeHtml(String(data.counts.conflicted)) },
    { label: W.adjustments, html: escapeHtml(String(data.counts.adjustments)) },
  ]

  const table = `<table class="lines">
    <colgroup>
      <col style="width:13%" /><col style="width:15%" /><col style="width:12%" /><col style="width:10%" />
      <col style="width:8%" /><col style="width:24%" /><col style="width:18%" />
    </colgroup>
    <thead>
      <tr>
        <th>${escapeHtml(W.permitNo)}</th>
        <th>${escapeHtml(W.permitDate)}</th>
        <th>${escapeHtml(W.status)}</th>
        <th>${escapeHtml(W.qty)}</th>
        <th>${escapeHtml(W.lines)}</th>
        <th>${escapeHtml(W.items)}</th>
        <th>${escapeHtml(W.chambers)}</th>
      </tr>
    </thead>
    <tbody>
      ${
        data.permits.length === 0
          ? `<tr class="empty"><td colspan="7">${escapeHtml(W.emptyPermits)}</td></tr>`
          : data.permits
              .map(
                (row) =>
                  `<tr><td class="num">${escapeHtml(row.permitNo)}</td><td class="num nowrap">${row.permitDate === '' ? DASH : ltr(formatDate(row.permitDate))}</td><td class="c">${escapeHtml(statusLabel(row.status, context.lang))}</td>${num(row.qty)}${num(row.lines)}<td>${escapeHtml(row.items)}</td><td class="c">${escapeHtml(row.chambers)}</td></tr>`,
              )
              .join('')
      }
    </tbody>
  </table>`

  return renderA4Page({
    docTitle: `${W.title} ${formatDate(data.from)} — ${formatDate(data.to)}`,
    heading: W.title,
    subheading: W.subtitle,
    badge: data.keeperName,
    refLabel: C.date,
    refValue: formatDate(data.to),
    body: section(L.reportSection, factsTable(facts)) + section(W.permits, table),
    notes: null,
    signatures: [{ role: W.signature }],
    footer: { label: L.templateVersion, value: templateVersion },
    longSheet: true,
    ...context,
  })
}

export type SlowStockReportData = {
  asOf: string
  generatedAt: string
  days: number
  rows: {
    chamber: string
    item: string
    itemName: string
    productionDate: string
    expiryDate: string
    qty: number
    lastOutflowDate: string | null
    daysWithoutOutflow: number
    daysToExpiry: number
  }[]
}

/**
 * الأصناف الراكدة: the batches nothing has left for the chosen number of days.
 *
 * Read as of a day, so every figure on the sheet is that day's: the cartons, the
 * last day stock left, the days since. A batch that has never been issued says so
 * in words rather than printing a dash the reader has to interpret.
 */
export function renderSlowStockReport(
  data: SlowStockReportData,
  templateVersion: string,
  context: PaperContext = {},
): string {
  const S = documentStrings(context.lang)
  const L = printWords(context.lang).layout
  const C = printWords(context.lang).common
  const W = S.slow

  const table = `<table class="lines">
    <colgroup>
      <col style="width:11%" /><col style="width:23%" /><col style="width:12%" /><col style="width:12%" />
      <col style="width:10%" /><col style="width:12%" /><col style="width:10%" /><col style="width:10%" />
    </colgroup>
    <thead>
      <tr>
        <th>${escapeHtml(W.chamber)}</th>
        <th>${escapeHtml(W.item)}</th>
        <th>${escapeHtml(W.production)}</th>
        <th>${escapeHtml(W.expiry)}</th>
        <th>${escapeHtml(W.qty)}</th>
        <th>${escapeHtml(W.lastOutflow)}</th>
        <th>${escapeHtml(W.daysWithout)}</th>
        <th>${escapeHtml(W.daysToExpiry)}</th>
      </tr>
    </thead>
    <tbody>
      ${
        data.rows.length === 0
          ? `<tr class="empty"><td colspan="8">${escapeHtml(W.empty)}</td></tr>`
          : data.rows
              .map(
                (row) =>
                  `<tr><td class="c">${escapeHtml(row.chamber)}</td>${itemCell(row.itemName, row.item)}<td class="num">${dateOrDash(row.productionDate)}</td><td class="num">${dateOrDash(row.expiryDate)}</td>${num(row.qty)}<td class="num">${row.lastOutflowDate === null ? escapeHtml(W.never) : ltr(formatDate(row.lastOutflowDate))}</td>${num(row.daysWithoutOutflow)}${num(row.daysToExpiry)}</tr>`,
              )
              .join('')
      }
    </tbody>
  </table>`

  const facts: Fact[] = [
    { label: C.date, html: ltr(formatDate(data.asOf)) },
    { label: W.days, html: escapeHtml(String(data.days)) },
    { label: W.rows, html: escapeHtml(String(data.rows.length)) },
  ]

  return renderA4Page({
    docTitle: `${W.title} ${formatDate(data.asOf)}`,
    heading: W.title,
    subheading: W.subtitle,
    badge: `${W.days}: ${data.days}`,
    refLabel: C.date,
    refValue: formatDate(data.asOf),
    body: section(L.reportSection, factsTable(facts)) + section(W.title, table),
    notes: null,
    signatures: [{ role: W.signature }],
    footer: { label: L.templateVersion, value: templateVersion },
    longSheet: true,
    ...context,
  })
}

export type ReconciliationData = {
  date: string
  generatedAt: string
  totals: {
    opening: number
    inflow: number
    returned: number
    outflow: number
    adjustmentIn: number
    adjustmentOut: number
    reversal: number
    closing: number
  }
}

/**
 * المطابقة: the day's figures line by line, as the screen's reconciliation block
 * shows them. One column of lines, one of cartons, and the closing underneath them
 * the way the screen puts it in the table's foot.
 */
export function renderReconciliation(
  data: ReconciliationData,
  templateVersion: string,
  context: PaperContext = {},
): string {
  const S = documentStrings(context.lang)
  const L = printWords(context.lang).layout
  const C = printWords(context.lang).common
  const W = S.reconciliation
  const lines: Array<[string, number]> = [
    [W.opening, data.totals.opening],
    [W.inflow, data.totals.inflow],
    [W.returned, data.totals.returned],
    [W.outflow, data.totals.outflow],
    [W.adjustmentIn, data.totals.adjustmentIn],
    [W.adjustmentOut, data.totals.adjustmentOut],
    [W.reversal, data.totals.reversal],
  ]

  const table = `<table class="lines">
    <colgroup><col style="width:70%" /><col style="width:30%" /></colgroup>
    <thead>
      <tr><th>${escapeHtml(W.line)}</th><th>${escapeHtml(W.cartons)}</th></tr>
    </thead>
    <tbody>
      ${lines.map(([label, value]) => `<tr><td>${escapeHtml(label)}</td>${num(value)}</tr>`).join('')}
      <tr class="total"><td>${escapeHtml(W.closing)}</td>${num(data.totals.closing)}</tr>
    </tbody>
  </table>`

  const facts: Fact[] = [{ label: C.date, html: ltr(formatDate(data.date)) }]

  return renderA4Page({
    docTitle: `${W.title} ${formatDate(data.date)}`,
    heading: W.title,
    subheading: W.subtitle,
    refLabel: C.date,
    refValue: formatDate(data.date),
    body: section(L.reportSection, factsTable(facts)) + section(W.title, table),
    notes: null,
    signatures: [],
    footer: { label: L.templateVersion, value: templateVersion },
    longSheet: true,
    ...context,
  })
}

export type AgingData = {
  asOf: string
  generatedAt: string
  olderThanHours: number
  buckets: { chamber: string; code: string; count: number; oldestHours: number }[]
}

/**
 * الأعمار: the permits still waiting, by chamber, with the age of the oldest.
 *
 * The screen's ageing block, with the same three columns: the chamber, how many
 * permits are waiting in it, and how many hours the oldest has waited.
 */
export function renderAging(data: AgingData, templateVersion: string, context: PaperContext = {}): string {
  const S = documentStrings(context.lang)
  const L = printWords(context.lang).layout
  const C = printWords(context.lang).common
  const W = S.aging
  const total = data.buckets.reduce((sum, bucket) => sum + bucket.count, 0)

  const table = `<table class="lines">
    <colgroup><col style="width:56%" /><col style="width:22%" /><col style="width:22%" /></colgroup>
    <thead>
      <tr>
        <th>${escapeHtml(W.chamber)}</th>
        <th>${escapeHtml(W.count)}</th>
        <th>${escapeHtml(W.oldest)}</th>
      </tr>
    </thead>
    <tbody>
      ${
        data.buckets.length === 0
          ? `<tr class="empty"><td colspan="3">${escapeHtml(W.empty)}</td></tr>`
          : data.buckets
              .map(
                (bucket) =>
                  `<tr>${itemCell(bucket.chamber, bucket.code)}${num(bucket.count)}${num(bucket.oldestHours)}</tr>`,
              )
              .join('')
      }
      <tr class="total"><td>${escapeHtml(W.total)}</td>${num(total)}<td></td></tr>
    </tbody>
  </table>`

  const facts: Fact[] = [
    { label: C.date, html: ltr(formatDate(data.asOf)) },
    { label: W.olderThan, html: escapeHtml(String(data.olderThanHours)) },
  ]

  return renderA4Page({
    docTitle: `${W.title} ${formatDate(data.asOf)}`,
    heading: W.title,
    subheading: W.subtitle,
    badge: `${W.olderThan}: ${data.olderThanHours}`,
    refLabel: C.date,
    refValue: formatDate(data.asOf),
    body: section(L.reportSection, factsTable(facts)) + section(W.title, table),
    notes: null,
    signatures: [],
    footer: { label: L.templateVersion, value: templateVersion },
    longSheet: true,
    ...context,
  })
}

export type StockSummaryData = {
  from: string
  to: string
  generatedAt: string
  turnover: number | null
  avgAgeDays: number | null
  expiredValueCartons: number
  dispatchPerDay: number
}

/**
 * الملخص: the stock report's summary section, on its own sheet.
 *
 * The four figures are the screen's four, with the same names and the same
 * definitions behind them (reports.kpis): a turnover ratio in cartons, the age of
 * the stock on hand in days, the cartons already past their date, and the outbound
 * movements per day over the period. Nothing here is a substitute for the stock
 * table; it is the block the screen shows under الملخص.
 */
export function renderStockSummary(
  data: StockSummaryData,
  templateVersion: string,
  context: PaperContext = {},
): string {
  const S = documentStrings(context.lang)
  const L = printWords(context.lang).layout
  const C = printWords(context.lang).common
  const W = S.stockSummary
  const shown = (value: number | null): string => (value === null ? '—' : String(value))

  const facts: Fact[] = [
    { label: W.period, html: ltr(`${formatDate(data.from)} → ${formatDate(data.to)}`) },
    { label: W.turnover, html: ltr(shown(data.turnover)) },
    { label: W.age, html: ltr(shown(data.avgAgeDays)) },
    { label: W.expired, html: ltr(shown(data.expiredValueCartons)) },
    { label: W.perDay, html: ltr(shown(data.dispatchPerDay)) },
  ]

  return renderA4Page({
    docTitle: `${W.title} ${formatDate(data.to)}`,
    heading: W.title,
    subheading: W.subtitle,
    refLabel: C.date,
    refValue: formatDate(data.to),
    body: section(L.reportSection, factsTable(facts)),
    notes: null,
    signatures: [],
    footer: { label: L.templateVersion, value: templateVersion },
    ...context,
  })
}

export type LedgerReportData = {
  asOf: string
  generatedAt: string
  filters: { item: string; expiry: string; types: string }
  page: number
  pages: number
  total: number
  rows: {
    date: string
    type: string
    item: string
    chamber: string
    qty: string
    permit: string
    reason: string
  }[]
}

/**
 * الحركات اليدوية: the ledger as the screen holds it, on paper.
 *
 * The sheet prints the same page of the same filtered list the screen shows, and
 * says so in its facts box: a filtered print that does not name its filters reads
 * as the whole ledger (owner, 2026-12-12). The columns are the screen's columns.
 */
export function renderLedgerReport(
  data: LedgerReportData,
  templateVersion: string,
  context: PaperContext = {},
): string {
  const S = documentStrings(context.lang)
  const L = printWords(context.lang).layout
  const C = printWords(context.lang).common
  const W = S.ledger

  const table = `<table class="lines">
    <colgroup>
      <col style="width:14%" /><col style="width:12%" /><col style="width:25%" />
      <col style="width:9%" /><col style="width:14%" /><col style="width:26%" />
    </colgroup>
    <thead>
      <tr>
        <th>${escapeHtml(W.date)}</th>
        <th>${escapeHtml(W.type)}</th>
        <th>${escapeHtml(W.item)}</th>
        <th>${escapeHtml(W.cartons)}</th>
        <th>${escapeHtml(W.permit)}</th>
        <th>${escapeHtml(W.reason)}</th>
      </tr>
    </thead>
    <tbody>
      ${
        data.rows.length === 0
          ? `<tr class="empty"><td colspan="6">${escapeHtml(W.empty)}</td></tr>`
          : data.rows
              .map(
                (row) =>
                  `<tr><td class="num nowrap">${ltr(formatDate(row.date))}</td><td class="c">${escapeHtml(row.type)}</td>${itemCell(row.item, row.chamber)}${num(row.qty)}<td class="num nowrap">${escapeHtml(row.permit)}</td><td>${escapeHtml(row.reason)}</td></tr>`,
              )
              .join('')
      }
    </tbody>
  </table>`

  const facts: Fact[] = [
    { label: W.filters, html: escapeHtml(data.filters.item) },
    { label: W.expiry, html: data.filters.expiry === '' ? DASH : ltr(formatDate(data.filters.expiry)) },
    { label: W.type, html: escapeHtml(data.filters.types) },
    { label: W.page, html: ltr(`${data.page} / ${data.pages}`) },
    { label: W.totalFiltered, html: escapeHtml(String(data.total)) },
  ]

  return renderA4Page({
    docTitle: `${W.title} ${formatDate(data.asOf)}`,
    heading: W.title,
    subheading: W.subtitle,
    // The badge names the ledger page it holds, in words: a bare "1 / 3" beside the
    // sheet's own "صفحة 1 من 3" reads as the same number twice for two different
    // things (owner, 2026-12-15). The two figures sit inside left-to-right isolates
    // so they keep their order on an Arabic page.
    badge: `${W.page}: \u2066${data.page} / ${data.pages}\u2069`,
    refLabel: C.date,
    refValue: formatDate(data.asOf),
    body: section(L.reportSection, factsTable(facts)) + section(W.title, table),
    notes: null,
    signatures: [],
    footer: { label: L.templateVersion, value: templateVersion },
    longSheet: true,
    ...context,
  })
}

export type ExpiryReportData = {
  asOf: string
  generatedAt: string
  /**
   * Cartons already past their expiry on the day the report was read.
   *
   * It belongs here rather than on the daily report: the daily counts movement,
   * and a carton that expired is not a carton that moved. On this sheet it is one
   * fact beside the date, next to the rows it is the total of.
   */
  expiredCartons: number
  rows: {
    chamber: string
    item: string
    itemName: string
    productionDate: string
    expiryDate: string
    daysRemaining: number
    band: string
    qty: number
  }[]
}

/**
 * The batches, soonest to expire first, on the same frame as the stock report.
 *
 * Two dates a line, because a frozen batch is judged by both: the day it was
 * produced and the day it must go. The days left is the figure the storekeeper
 * acts on, and a negative one is a batch already past its date.
 */
export function renderExpiryReport(
  data: ExpiryReportData,
  templateVersion: string,
  context: PaperContext = {},
): string {
  const S = documentStrings(context.lang)
  const L = printWords(context.lang).layout
  const C = printWords(context.lang).common
  const bandLabel = (band: string) => (S.bands as Record<string, string>)[band] ?? band
  const qty = data.rows.reduce((sum, row) => sum + row.qty, 0)

  const table = `<table class="lines">
    <colgroup>
      <col style="width:10%" /><col style="width:22%" /><col style="width:14%" />
      <col style="width:14%" /><col style="width:9%" /><col style="width:17%" /><col style="width:14%" />
    </colgroup>
    <thead>
      <tr>
        <th>${escapeHtml(S.common.chamber)}</th>
        <th>${escapeHtml(S.common.item)}</th>
        <th>${escapeHtml(S.expiry.produced)}</th>
        <th>${escapeHtml(S.expiry.expires)}</th>
        <th>${escapeHtml(S.expiry.daysLeft)}</th>
        <th>${escapeHtml(S.common.band)}</th>
        <th>${escapeHtml(S.expiry.qty)}</th>
      </tr>
    </thead>
    <tbody>
      ${
        data.rows.length === 0
          ? `<tr class="empty"><td colspan="7">${escapeHtml(L.emptyExpiry)}</td></tr>`
          : data.rows
              .map(
                (row) =>
                  `<tr><td class="c">${escapeHtml(row.chamber)}</td>${itemCell(row.itemName, row.item)}<td class="num">${dateOrDash(row.productionDate)}</td><td class="num">${dateOrDash(row.expiryDate)}</td>${num(row.daysRemaining)}<td class="c">${escapeHtml(bandLabel(row.band))}</td>${num(row.qty)}</tr>`,
              )
              .join('')
      }
      <tr class="total">
        <td class="c" colspan="6">${escapeHtml(C.total)}</td>
        ${num(qty)}
      </tr>
    </tbody>
  </table>`

  const facts: Fact[] = [
    { label: S.stock.asOf, html: ltr(formatDate(data.asOf)) },
    { label: S.expiry.expired, html: escapeHtml(String(data.expiredCartons)) },
  ]

  return renderA4Page({
    docTitle: `${S.expiry.title} ${formatDate(data.asOf)}`,
    heading: S.expiry.title,
    subheading: S.expiry.subtitle,
    refLabel: C.date,
    refValue: formatDate(data.asOf),
    body: section(L.reportSection, factsTable(facts)) + section(L.expirySection, table),
    notes: null,
    signatures: [{ role: S.expiry.signature }],
    footer: { label: L.templateVersion, value: templateVersion },
    // A report runs to as many pages as the day needs, so its head repeats.
    longSheet: true,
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
