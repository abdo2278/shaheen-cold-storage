/**
 * The permit as a document: the whole إذن, every line on it, the way the paper
 * that leaves the counter looks.
 *
 * The movement permit in permit-pdf.ts prints one movement. This one prints the
 * permit itself, which is what the storekeeper hands over: the header, who
 * wrote it, which way the stock goes, and one row per line with its chamber, its
 * item, its batch dates and its quantity, then the total. A draft has no
 * movements yet, so nothing here reads the ledger; every fact comes from the
 * permit and its lines.
 *
 * Arabic shaping is why this goes through Chrome, exactly as the movement permit
 * does: renderPdf is shared, and the page is built from lib/paper.ts so it wears
 * the same band, the same table and the same footer as every other paper.
 */
import { escapeHtml, formatDate, isolate, ltr, paperDocument, type PaperContext } from './paper.js'
import { renderPdf } from './permit-pdf.js'
import { printWords } from './print-words.js'
import { directionLabel, statusLabel } from './permit-words.js'

export type PermitSheetLine = {
  position: number
  chamberCode: string
  itemCode: string
  itemNameAr: string
  productionDate: string | null
  expiryDate: string | null
  qty: string
}

export type PermitSheet = {
  permitNo: string
  permitYear: number
  permitDate: string | null
  direction: string | null
  status: string
  permitPassNo: string | null
  storekeeperName: string | null
  receiverName: string | null
  destinationName: string | null
  notes: string | null
  qtyTotal: string
  lines: PermitSheetLine[]
}

/** 2888.800 reads as 2888.8; a whole number keeps no decimal point at all. */
function trimQty(value: string): string {
  if (!value.includes('.')) return value
  return value.replace(/0+$/, '').replace(/\.$/, '')
}

/**
 * The permit's own facts, two to a line.
 *
 * A label-and-value table with one pair per row runs thirteen lines deep on A4
 * and pushes the lines table onto a second page for no reason. Two pairs a line
 * keeps the head a head: the reader still finds رقم الإذن where he expects it.
 */
function factGrid(facts: [string, string][]): string {
  const rows: string[] = []
  for (let index = 0; index < facts.length; index += 2) {
    const first = facts[index]!
    const second = facts[index + 1]
    const firstCell = `<th>${escapeHtml(first[0])}</th><td>${first[1]}</td>`
    if (second === undefined) {
      // An odd number of facts: the last value takes the rest of the line
      // rather than leaving an empty bordered cell beside it.
      rows.push(`<tr><th>${escapeHtml(first[0])}</th><td colspan="3">${first[1]}</td></tr>`)
    } else {
      rows.push(`<tr>${firstCell}<th>${escapeHtml(second[0])}</th><td>${second[1]}</td></tr>`)
    }
  }
  return `<table class="facts pairs"><tbody>${rows.join('')}</tbody></table>`
}

/**
 * The sheet. An empty permit still prints: a draft with no lines is a real
 * document the storekeeper may want to look at, and refusing to print it would
 * hide the reason it is empty.
 */
export function renderPermitSheetHtml(sheet: PermitSheet, context: PaperContext = {}): string {
  const words = printWords(context.lang)
  const S = words.permitSheet
  const C = words.common
  const title =
    sheet.direction === null
      ? S.titlePlain
      : sheet.direction === 'inflow'
        ? S.titleIn
        : S.titleOut

  const lines = sheet.lines
    .map(
      (line) => `<tr>
      <td class="num center">${line.position}</td>
      <td>${escapeHtml(line.chamberCode)}</td>
      <td>${ltr(line.itemCode)}</td>
      <td>${escapeHtml(line.itemNameAr)}</td>
      <td class="num">${ltr(formatDate(line.productionDate))}</td>
      <td class="num">${ltr(formatDate(line.expiryDate))}</td>
      <td class="num">${ltr(trimQty(line.qty))}</td>
    </tr>`,
    )
    .join('')

  const facts: [string, string][] = [
    [S.permitNo, ltr(`${sheet.permitNo} / ${sheet.permitYear}`)],
    [S.date, ltr(formatDate(sheet.permitDate))],
    [S.direction, escapeHtml(directionLabel(sheet.direction, context.lang) || '-')],
    [S.status, escapeHtml(statusLabel(sheet.status, context.lang))],
    [S.storekeeper, escapeHtml(sheet.storekeeperName ?? '-')],
    [S.destination, escapeHtml(sheet.destinationName ?? '-')],
    [S.receiver, escapeHtml(sheet.receiverName ?? '-')],
  ]
  if (sheet.permitPassNo !== null && sheet.permitPassNo !== '') {
    facts.push([S.passNo, ltr(sheet.permitPassNo)])
  }

  const body = `
  ${factGrid(facts)}
  <table class="grid lines">
    <thead>
      <tr>
        <th style="width: 6%" class="center">${escapeHtml(C.position)}</th>
        <th style="width: 10%">${escapeHtml(C.chamber)}</th>
        <th style="width: 12%">${escapeHtml(C.itemCode)}</th>
        <th>${escapeHtml(C.item)}</th>
        <th style="width: 14%">${escapeHtml(S.produced)}</th>
        <th style="width: 14%">${escapeHtml(S.expires)}</th>
        <th style="width: 11%">${escapeHtml(S.qty)}</th>
      </tr>
    </thead>
    <tbody>
      ${lines}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="6" class="total-label">${escapeHtml(C.total)}</td>
        <td class="num">${ltr(trimQty(sheet.qtyTotal))}</td>
      </tr>
    </tfoot>
  </table>
  ${sheet.lines.length === 0 ? `<div class="empty">${escapeHtml(S.empty)}</div>` : ''}
  ${
    sheet.notes !== null && sheet.notes !== ''
      ? `<div class="note">${escapeHtml(S.notes)}: ${escapeHtml(sheet.notes)}</div>`
      : ''
  }
  <table class="sign">
    <tr>
      <td>${escapeHtml(S.storekeeperSign)}</td>
      <td>${escapeHtml(S.receiverSign)}</td>
      <td>${escapeHtml(S.approval)}</td>
    </tr>
  </table>`

  return paperDocument({
    title,
    subtitle: S.subtitle,
    footerNote: `${title} — ${isolate(`${sheet.permitNo} / ${sheet.permitYear}`)}`,
    body,
    ...context,
  })
}

export async function renderPermitSheetPdf(sheet: PermitSheet, context: PaperContext = {}): Promise<Buffer> {
  return renderPdf(renderPermitSheetHtml(sheet, context))
}
