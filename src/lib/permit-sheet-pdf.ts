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
 * does: renderPdf is shared, and the HTML below is self-contained.
 */
import { renderPdf } from './permit-pdf.js'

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

/** The workbook's own words for the direction of the stock. */
const DIRECTION_LABEL: Record<string, string> = {
  inflow: 'وارد',
  outflow: 'صادر',
  return: 'مرتجع',
  adjustment: 'تسوية',
  reversal: 'عكس قيد',
}

const STATUS_LABEL: Record<string, string> = {
  draft: 'مسودة',
  pending: 'بانتظار الاعتماد',
  approved: 'معتمد',
  rejected: 'مرفوض',
  conflict: 'متعارض',
}

/** 2888.800 reads as 2888.8; a whole number keeps no decimal point at all. */
function trimQty(value: string): string {
  if (!value.includes('.')) return value
  return value.replace(/0+$/, '').replace(/\.$/, '')
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function directionLabel(direction: string | null): string {
  if (direction === null) return ''
  return DIRECTION_LABEL[direction] ?? direction
}

/**
 * The sheet. An empty permit still prints: a draft with no lines is a real
 * document the storekeeper may want to look at, and refusing to print it would
 * hide the reason it is empty.
 */
export function renderPermitSheetHtml(sheet: PermitSheet): string {
  const title = sheet.direction === null ? 'إذن' : `إذن ${directionLabel(sheet.direction)}`
  const status = STATUS_LABEL[sheet.status] ?? sheet.status
  const lines = sheet.lines
    .map(
      (line) => `<tr>
      <td class="num">${line.position}</td>
      <td>${escapeHtml(line.chamberCode)}</td>
      <td>${escapeHtml(line.itemCode)}</td>
      <td>${escapeHtml(line.itemNameAr)}</td>
      <td class="num">${escapeHtml(line.productionDate ?? '-')}</td>
      <td class="num">${escapeHtml(line.expiryDate ?? '-')}</td>
      <td class="num">${escapeHtml(trimQty(line.qty))}</td>
    </tr>`,
    )
    .join('')

  const facts = [
    ['رقم الإذن', `${sheet.permitNo} / ${sheet.permitYear}`],
    ['التاريخ', sheet.permitDate ?? '-'],
    ['الاتجاه', directionLabel(sheet.direction) || '-'],
    ['الحالة', status],
    ['أمين المخزن', sheet.storekeeperName ?? '-'],
    ['الوجهة', sheet.destinationName ?? '-'],
    ['المستلم', sheet.receiverName ?? '-'],
  ]
  if (sheet.permitPassNo !== null && sheet.permitPassNo !== '') {
    facts.push(['رقم العبور', sheet.permitPassNo])
  }

  const factRows = facts
    .map(
      ([label, value]) =>
        `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`,
    )
    .join('')

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<style>
  @page { size: A4; margin: 12mm; }
  body { font-family: "Noto Naskh Arabic", "Noto Sans Arabic", "Segoe UI", Tahoma, sans-serif; color: #111; font-size: 12px; }
  h1 { font-size: 19px; margin: 0 0 1mm; text-align: center; }
  .sub { text-align: center; color: #444; margin-bottom: 5mm; font-size: 11px; }
  .head { width: 100%; border-collapse: collapse; margin-bottom: 5mm; }
  .head th, .head td { border: 1px solid #333; padding: 1.6mm 3mm; text-align: right; }
  .head th { width: 18%; background: #eee; font-weight: 600; }
  table.lines { width: 100%; border-collapse: collapse; }
  table.lines th, table.lines td { border: 1px solid #333; padding: 1.4mm 2mm; text-align: right; }
  table.lines th { background: #eee; font-weight: 600; font-size: 11px; }
  table.lines td.num { text-align: center; font-variant-numeric: tabular-nums; }
  table.lines tr.total td { background: #f4f4f4; font-weight: 700; }
  .empty { text-align: center; color: #666; padding: 4mm; }
  .notes { margin-top: 4mm; font-size: 11px; }
  .sign { margin-top: 12mm; display: flex; justify-content: space-between; }
  .sign div { width: 30%; border-top: 1px solid #333; padding-top: 2mm; text-align: center; font-size: 11px; }
</style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <div class="sub">مخزن شاهين - نسخة مطبوعة من الإذن</div>
  <table class="head"><tbody>${factRows}</tbody></table>
  <table class="lines">
    <thead>
      <tr>
        <th style="width:6%">م</th>
        <th style="width:12%">العنبر</th>
        <th style="width:12%">كود الصنف</th>
        <th style="width:30%">الصنف</th>
        <th style="width:13%">الإنتاج</th>
        <th style="width:13%">الانتهاء</th>
        <th style="width:12%">الكمية</th>
      </tr>
    </thead>
    <tbody>
      ${lines}
      <tr class="total">
        <td colspan="6">الإجمالي</td>
        <td class="num">${escapeHtml(trimQty(sheet.qtyTotal))}</td>
      </tr>
    </tbody>
  </table>
  ${sheet.lines.length === 0 ? '<div class="empty">لا توجد سطور على هذا الإذن بعد.</div>' : ''}
  ${sheet.notes !== null && sheet.notes !== '' ? `<div class="notes">ملاحظات: ${escapeHtml(sheet.notes)}</div>` : ''}
  <div class="sign">
    <div>توقيع أمين المخزن</div>
    <div>توقيع المستلم</div>
    <div>الاعتماد</div>
  </div>
</body>
</html>`
}

export async function renderPermitSheetPdf(sheet: PermitSheet): Promise<Buffer> {
  return renderPdf(renderPermitSheetHtml(sheet))
}
