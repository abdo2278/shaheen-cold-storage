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
 * does: renderPdf is shared, and so is the A4 frame in print-layout.ts. A long
 * permit runs onto more pages with the lines header repeated on each one.
 */
import { type PaperContext } from './paper.js'
import { renderPdf } from './permit-pdf.js'
import { directionLabel, statusLabel } from './permit-words.js'
import { printWords } from './print-words.js'
import {
  dateOrDash,
  escapeHtml,
  factsTable,
  ltr,
  orDash,
  renderA4Page,
  section,
  type Fact,
} from './print-layout.js'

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
 * The sheet. An empty permit still prints: a draft with no lines is a real
 * document the storekeeper may want to look at, and refusing to print it would
 * hide the reason it is empty.
 */
export function renderPermitSheetHtml(sheet: PermitSheet, context: PaperContext = {}): string {
  const W = printWords(context.lang)
  const S = W.permitSheet
  const C = W.common
  const L = W.layout
  const direction = directionLabel(sheet.direction, context.lang)
  const title = sheet.direction === null ? S.titlePlain : sheet.direction === 'inflow' ? S.titleIn : S.titleOut
  const status = statusLabel(sheet.status, context.lang)
  const ref = `${sheet.permitNo} / ${sheet.permitYear}`

  const facts: Fact[] = [
    { label: S.date, html: dateOrDash(sheet.permitDate) },
    { label: S.direction, html: orDash(direction) },
    { label: S.storekeeper, html: orDash(sheet.storekeeperName) },
    { label: S.destination, html: orDash(sheet.destinationName) },
    { label: S.receiver, html: orDash(sheet.receiverName) },
    { label: L.lineCount, html: ltr(String(sheet.lines.length)) },
  ]
  if (sheet.permitPassNo !== null && sheet.permitPassNo !== '') {
    facts.push({ label: S.passNo, html: ltr(sheet.permitPassNo) })
  }

  const rows =
    sheet.lines.length === 0
      ? `<tr class="empty"><td colspan="7">${escapeHtml(S.empty)}</td></tr>`
      : sheet.lines
          .map(
            (line) => `<tr>
        <td class="c">${line.position}</td>
        <td class="c">${escapeHtml(line.chamberCode)}</td>
        <td class="num">${escapeHtml(line.itemCode)}</td>
        <td>${escapeHtml(line.itemNameAr)}</td>
        <td class="num">${dateOrDash(line.productionDate)}</td>
        <td class="num">${dateOrDash(line.expiryDate)}</td>
        <td class="num">${escapeHtml(trimQty(line.qty))}</td>
      </tr>`,
          )
          .join('')

  const linesTable = `<table class="lines">
    <colgroup>
      <col style="width:6%" /><col style="width:12%" /><col style="width:12%" /><col style="width:30%" />
      <col style="width:14%" /><col style="width:14%" /><col style="width:12%" />
    </colgroup>
    <thead>
      <tr>
        <th>${escapeHtml(C.position)}</th><th>${escapeHtml(C.chamber)}</th><th>${escapeHtml(C.itemCode)}</th><th>${escapeHtml(C.item)}</th>
        <th>${escapeHtml(S.produced)}</th><th>${escapeHtml(S.expires)}</th><th>${escapeHtml(S.qty)}</th>
      </tr>
    </thead>
    <tbody>
      ${rows}
      <tr class="total">
        <td colspan="6">${escapeHtml(C.total)}</td>
        <td class="num">${escapeHtml(trimQty(sheet.qtyTotal))}</td>
      </tr>
    </tbody>
  </table>`

  return renderA4Page({
    docTitle: `${title} ${ref}`,
    heading: title,
    subheading: S.subtitle,
    refLabel: S.permitNo,
    refValue: ref,
    badge: `${S.status}: ${status}`,
    body: section(L.permitSection, factsTable(facts)) + section(L.itemsSection, linesTable),
    notes: sheet.notes,
    signatures: [
      { role: S.storekeeper, name: sheet.storekeeperName },
      { role: S.receiver, name: sheet.receiverName },
      { role: L.approval },
    ],
    footer: { label: S.permitNo, value: ref },
    ...context,
  })
}

export async function renderPermitSheetPdf(sheet: PermitSheet, context: PaperContext = {}): Promise<Buffer> {
  return renderPdf(renderPermitSheetHtml(sheet, context))
}
