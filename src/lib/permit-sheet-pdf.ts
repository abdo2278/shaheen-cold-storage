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
import { escapeHtml, formatDate, isolate, ltr, paperDocument } from './paper.js'
import { renderPdf } from './permit-pdf.js'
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
export function renderPermitSheetHtml(sheet: PermitSheet): string {
  const title = sheet.direction === null ? 'إذن' : `إذن ${directionLabel(sheet.direction)}`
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
    ['رقم الإذن', ltr(`${sheet.permitNo} / ${sheet.permitYear}`)],
    ['التاريخ', ltr(formatDate(sheet.permitDate))],
    ['الاتجاه', escapeHtml(directionLabel(sheet.direction) || '-')],
    ['الحالة', escapeHtml(statusLabel(sheet.status))],
    ['أمين المخزن', escapeHtml(sheet.storekeeperName ?? '-')],
    ['الوجهة', escapeHtml(sheet.destinationName ?? '-')],
    ['المستلم', escapeHtml(sheet.receiverName ?? '-')],
  ]
  if (sheet.permitPassNo !== null && sheet.permitPassNo !== '') {
    facts.push(['رقم العبور', ltr(sheet.permitPassNo)])
  }

  const body = `
  ${factGrid(facts)}
  <table class="grid lines">
    <thead>
      <tr>
        <th style="width: 6%" class="center">م</th>
        <th style="width: 10%">العنبر</th>
        <th style="width: 12%">كود الصنف</th>
        <th>الصنف</th>
        <th style="width: 14%">الإنتاج</th>
        <th style="width: 14%">الانتهاء</th>
        <th style="width: 11%">الكمية</th>
      </tr>
    </thead>
    <tbody>
      ${lines}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="6" class="total-label">الإجمالي</td>
        <td class="num">${ltr(trimQty(sheet.qtyTotal))}</td>
      </tr>
    </tfoot>
  </table>
  ${sheet.lines.length === 0 ? '<div class="empty">لا توجد سطور على هذا الإذن بعد.</div>' : ''}
  ${sheet.notes !== null && sheet.notes !== '' ? `<div class="note">ملاحظات: ${escapeHtml(sheet.notes)}</div>` : ''}
  <table class="sign">
    <tr>
      <td>توقيع أمين المخزن</td>
      <td>توقيع المستلم</td>
      <td>الاعتماد</td>
    </tr>
  </table>`

  return paperDocument({
    title,
    subtitle: 'نسخة مطبوعة من الإذن',
    footerNote: `${title} — إذن ${isolate(`${sheet.permitNo} / ${sheet.permitYear}`)}`,
    body,
  })
}

export async function renderPermitSheetPdf(sheet: PermitSheet): Promise<Buffer> {
  return renderPdf(renderPermitSheetHtml(sheet))
}
