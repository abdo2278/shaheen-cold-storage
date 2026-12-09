/**
 * The HTML behind each printed document (plan section 4.11).
 *
 * Chromium prints these, so the rules that matter are the print rules: a font
 * that exists on the machine and is embedded by the printer, `dir="rtl"` on the
 * document, `lang="ar"`, no flexbox across a page break, and tables that size
 * their columns rather than overflow. The dates are printed as DD-MM-YYYY by
 * hand, exactly like the phone, because a date left to the bidi algorithm reads
 * differently depending on what surrounds it.
 */
import { DOCUMENT_STRINGS as S } from './strings.js'

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '-'
  const [year, month, day] = String(iso).slice(0, 10).split('-')
  if (!year || !month || !day) return String(iso)
  return `${day}-${month}-${year}`
}

/**
 * A date, a time or a number printed inside Arabic text.
 *
 * Without this wrapper the bidi algorithm treats "08-12-2026" as one number run
 * in a right-to-left paragraph and prints it as "2026-12-08": the same characters
 * in the wrong order, which is exactly the failure that looks plausible on screen
 * and is wrong on paper. `<bdi dir="ltr">` isolates the run, so the characters
 * print in the order they were written.
 */
export function ltr(value: string): string {
  return `<bdi dir="ltr">${escapeHtml(value)}</bdi>`
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** The shared sheet: A4 portrait, Naskh Arabic, and the header every page has. */
function sheet(options: {
  title: string
  subtitle: string
  body: string
  templateVersion: string
  generatedAt: string
  size?: 'A4' | 'A5'
}): string {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(options.title)}</title>
<style>
  @page { size: ${options.size ?? 'A4'}; margin: 14mm 12mm; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: "Noto Sans Arabic", "Noto Naskh Arabic", "Segoe UI", Tahoma, sans-serif;
    color: #111; font-size: 12px; line-height: 1.55;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  h1 { font-size: 20px; margin: 0; text-align: center; }
  .sub { text-align: center; color: #444; font-size: 11px; margin: 2mm 0 6mm; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 5mm; }
  th, td { border: 1px solid #333; padding: 1.6mm 2.5mm; text-align: right; vertical-align: top; }
  thead th { background: #eee; font-weight: 700; }
  tfoot td { font-weight: 700; background: #f6f6f6; }
  .num { font-variant-numeric: tabular-nums; }
  /* The total's label sits beside its figure. In a right-to-left sheet the
     quantity column is the leftmost one, so the left edge of a spanned total
     cell is the edge next to the number. */
  .total-label { text-align: left; }
  .meta { display: block; color: #555; font-size: 10px; margin-top: 6mm; }
  .meta span { margin-inline-end: 6mm; }
  .cards { width: 100%; border-collapse: separate; border-spacing: 3mm 0; margin-bottom: 5mm; }
  .cards td { border: 1px solid #333; text-align: center; padding: 3mm; }
  .cards .label { display: block; color: #444; font-size: 11px; }
  .cards .value { display: block; font-size: 18px; font-weight: 700; }
  .sign { width: 100%; border-collapse: separate; border-spacing: 6mm 0; margin-top: 10mm; }
  .sign td { border: none; border-top: 1px solid #333; padding-top: 2mm; text-align: center; }
</style>
</head>
<body>
  <h1>${options.title}</h1>
  <div class="sub">${escapeHtml(S.common.systemName)} — ${escapeHtml(options.subtitle)}</div>
  ${options.body}
  <div class="meta">
    <span>${escapeHtml(S.common.generatedAt)}: ${ltr(options.generatedAt)}</span>
    <span>${escapeHtml(S.common.templateVersion)}: ${escapeHtml(options.templateVersion)}</span>
    <span>${escapeHtml(S.common.printedFrom)}</span>
  </div>
</body>
</html>`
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
export function renderDailyReport(data: DailyReportData, templateVersion: string): string {
  const body = `
  <table class="cards">
    <tr>
      <td><span class="label">${escapeHtml(S.daily.pending)}</span><span class="value">${data.pendingApprovals}</span></td>
      <td><span class="label">${escapeHtml(S.daily.oldest)}</span><span class="value">${data.oldestPendingHours}</span></td>
      <td><span class="label">${escapeHtml(S.daily.expired)}</span><span class="value">${data.expiredCartons}</span></td>
    </tr>
  </table>
  <table>
    <thead>
      <tr>
        <th>${escapeHtml(S.common.chamber)}</th>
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
        <td class="num" dir="ltr">${row.opening}</td>
        <td class="num" dir="ltr">${row.inflow}</td>
        <td class="num" dir="ltr">${row.outflow}</td>
        <td class="num" dir="ltr">${row.adjustmentIn}</td>
        <td class="num" dir="ltr">${row.adjustmentOut}</td>
        <td class="num" dir="ltr">${row.reversal}</td>
        <td class="num" dir="ltr">${row.closing}</td>
      </tr>`,
        )
        .join('')}
    </tbody>
    <tfoot>
      <tr>
        <td>${escapeHtml(S.common.total)}</td>
        <td class="num" dir="ltr">${data.totals.opening}</td>
        <td class="num" dir="ltr">${data.totals.inflow}</td>
        <td class="num" dir="ltr">${data.totals.outflow}</td>
        <td class="num" dir="ltr">${data.totals.adjustmentIn}</td>
        <td class="num" dir="ltr">${data.totals.adjustmentOut}</td>
        <td class="num" dir="ltr">${data.totals.reversal}</td>
        <td class="num" dir="ltr">${data.totals.closing}</td>
      </tr>
    </tfoot>
  </table>
  <table class="sign"><tr><td>${escapeHtml(S.daily.signature)}</td></tr></table>`

  return sheet({
    title: `${escapeHtml(S.daily.title)} — ${ltr(formatDate(data.date))}`,
    subtitle: S.daily.subtitle,
    body,
    templateVersion,
    generatedAt: data.generatedAt,
  })
}

export type StockReportData = {
  asOf: string
  generatedAt: string
  rows: { chamber: string; item: string; band: string; cartons: number; batches: number }[]
}

export function renderStockReport(data: StockReportData, templateVersion: string): string {
  const bandLabel = (band: string) => (S.bands as Record<string, string>)[band] ?? band
  const body = `
  <table>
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
      ${data.rows
        .map(
          (row) => `<tr>
        <td>${escapeHtml(row.chamber)}</td>
        <td>${escapeHtml(row.item)}</td>
        <td>${escapeHtml(bandLabel(row.band))}</td>
        <td class="num" dir="ltr">${row.cartons}</td>
        <td class="num" dir="ltr">${row.batches}</td>
      </tr>`,
        )
        .join('')}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="3" class="total-label">${escapeHtml(S.common.total)}</td>
        <td class="num" dir="ltr">${data.rows.reduce((sum, row) => sum + row.cartons, 0)}</td>
        <td class="num" dir="ltr">${data.rows.reduce((sum, row) => sum + row.batches, 0)}</td>
      </tr>
    </tfoot>
  </table>`

  return sheet({
    title: `${escapeHtml(S.stock.title)} — ${ltr(formatDate(data.asOf))}`,
    subtitle: S.stock.subtitle,
    body,
    templateVersion,
    generatedAt: data.generatedAt,
  })
}

export type ExpiryReportData = {
  asOf: string
  generatedAt: string
  rows: { chamber: string; item: string; productionDate: string; expiryDate: string; daysRemaining: number; band: string; qty: number }[]
}

export function renderExpiryReport(data: ExpiryReportData, templateVersion: string): string {
  const bandLabel = (band: string) => (S.bands as Record<string, string>)[band] ?? band
  const body = `
  <table>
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
      ${data.rows
        .map(
          (row) => `<tr>
        <td>${escapeHtml(row.chamber)}</td>
        <td>${escapeHtml(row.item)}</td>
        <td>${ltr(formatDate(row.productionDate))}</td>
        <td>${ltr(formatDate(row.expiryDate))}</td>
        <td class="num" dir="ltr">${row.daysRemaining}</td>
        <td>${escapeHtml(bandLabel(row.band))}</td>
        <td class="num" dir="ltr">${row.qty}</td>
      </tr>`,
        )
        .join('')}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="6" class="total-label">${escapeHtml(S.common.total)}</td>
        <td class="num" dir="ltr">${data.rows.reduce((sum, row) => sum + row.qty, 0)}</td>
      </tr>
    </tfoot>
  </table>`

  return sheet({
    title: `${escapeHtml(S.expiry.title)} — ${ltr(formatDate(data.asOf))}`,
    subtitle: S.expiry.subtitle,
    body,
    templateVersion,
    generatedAt: data.generatedAt,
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
  recordedAt: string
}

/** The note that goes with the cartons, on A5 so it fits a pocket. */
export function renderDispatchNote(data: DispatchNoteData, templateVersion: string): string {
  const row = (label: string, value: string) =>
    `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`
  /** A row whose value is a date or a time, printed left to right. */
  const rowLtr = (label: string, value: string) =>
    `<tr><th>${escapeHtml(label)}</th><td>${ltr(value)}</td></tr>`

  const body = `
  <table>
    ${rowLtr(S.dispatchNote.movementNo, data.movementNo)}
    ${row(S.dispatchNote.permitNo, data.permitNo ?? '-')}
    ${rowLtr(S.common.date, formatDate(data.movementDate))}
    ${row(S.common.item, data.itemName)}
    ${rowLtr(S.dispatchNote.productionDate, formatDate(data.productionDate))}
    ${rowLtr(S.dispatchNote.expiryDate, formatDate(data.expiryDate))}
    ${row(S.dispatchNote.qty, String(data.qty))}
    ${row(S.common.chamber, data.chamber)}
    ${row(S.dispatchNote.destination, data.destinationName ?? '-')}
    ${row(S.dispatchNote.receiver, data.receiverName ?? '-')}
    ${row(S.dispatchNote.storekeeper, data.storekeeperName)}
    ${rowLtr(S.dispatchNote.recordedAt, data.recordedAt)}
  </table>
  <table class="sign">
    <tr>
      <td>${escapeHtml(S.dispatchNote.storekeeperSign)}</td>
      <td>${escapeHtml(S.dispatchNote.receiverSign)}</td>
    </tr>
  </table>`

  return sheet({
    title: escapeHtml(S.dispatchNote.title),
    subtitle: S.dispatchNote.subtitle,
    body,
    templateVersion,
    generatedAt: data.generatedAt,
    size: 'A5',
  })
}
