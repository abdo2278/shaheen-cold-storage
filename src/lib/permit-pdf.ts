/**
 * The permit PDF (plan sections 5.6 and 8.4: a dispatch's paper permit is
 * printable from the record, in Arabic, on the office printer).
 *
 * The plan's stack table picks Chromium for this rather than a PDF drawing
 * library, for one reason: the permit is Arabic text and Chromium is the only
 * thing on the machine that shapes and joins Arabic correctly without extra
 * work. So this file builds an HTML page and asks the installed Chrome to print
 * it to PDF. Nothing is fetched from the network: the HTML is self-contained.
 */
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export type PermitData = {
  movementId: string
  movementType: string
  movementDate: string
  permitNo: string | null
  permitYear: number | null
  itemName: string
  batchCode: string
  qty: number
  warehouseName: string
  destinationName: string | null
  receiverName: string | null
  storekeeperName: string
  receivedAt: string
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * The permit sheet: header, the movement's facts in a table, and two signature
 * lines (storekeeper and receiver), which is what the paper permit in the
 * workshop already has.
 */
export function renderPermitHtml(data: PermitData): string {
  const row = (label: string, value: string) =>
    `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<style>
  @page { size: A5; margin: 12mm; }
  body { font-family: "Noto Naskh Arabic", "Noto Sans Arabic", "Segoe UI", Tahoma, sans-serif; color: #111; font-size: 13px; }
  h1 { font-size: 18px; margin: 0 0 2mm; text-align: center; }
  .sub { text-align: center; color: #444; margin-bottom: 6mm; font-size: 11px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #333; padding: 2mm 3mm; text-align: right; }
  th { width: 38%; background: #eee; font-weight: 600; }
  .sign { margin-top: 10mm; display: flex; justify-content: space-between; }
  .sign div { width: 45%; border-top: 1px solid #333; padding-top: 2mm; text-align: center; }
</style>
</head>
<body>
  <h1>إذن صرف من المخزن</h1>
  <div class="sub">مخزن شاهين - نسخة مطبوعة من سجل الحركة</div>
  <table>
    ${row('رقم الحركة', data.movementId)}
    ${row('رقم الإذن', data.permitNo ?? '-')}
    ${row('سنة الإذن', data.permitYear ? String(data.permitYear) : '-')}
    ${row('نوع الحركة', data.movementType)}
    ${row('التاريخ', data.movementDate)}
    ${row('الصنف', data.itemName)}
    ${row('الدفعة', data.batchCode)}
    ${row('عدد الكراتين', String(data.qty))}
    ${row('الغرفة', data.warehouseName)}
    ${row('الوجهة', data.destinationName ?? '-')}
    ${row('المستلم', data.receiverName ?? '-')}
    ${row('أمين المخزن', data.storekeeperName)}
    ${row('وقت التسجيل', data.receivedAt)}
  </table>
  <div class="sign">
    <div>توقيع أمين المخزن</div>
    <div>توقيع المستلم</div>
  </div>
</body>
</html>`
}

/** Where Chrome lives. Overridable for a machine that keeps it elsewhere. */
function chromeBinary(): string {
  return process.env.CHROME_BIN ?? 'google-chrome'
}

/**
 * Prints the HTML to PDF with Chrome's headless mode.
 *
 * The throw on a non-zero exit carries Chrome's stderr, because the usual
 * failure is a missing binary or a bad flag and both are unhelpful without it.
 */
export async function renderPdf(html: string): Promise<Buffer> {
  const workDir = await mkdtemp(join(tmpdir(), 'shaheen-pdf-'))
  const htmlPath = join(workDir, 'permit.html')
  const pdfPath = join(workDir, 'permit.pdf')
  try {
    await writeFile(htmlPath, html, 'utf8')
    await new Promise<void>((resolve, reject) => {
      const child = spawn(
        chromeBinary(),
        [
          '--headless=new',
          '--disable-gpu',
          '--no-sandbox',
          '--no-pdf-header-footer',
          '--virtual-time-budget=3000',
          `--print-to-pdf=${pdfPath}`,
          `file://${htmlPath}`,
        ],
        { stdio: ['ignore', 'ignore', 'pipe'] },
      )
      let stderr = ''
      child.stderr.on('data', (chunk) => {
        stderr += String(chunk)
      })
      child.on('error', reject)
      child.on('close', (code) => {
        if (code === 0) resolve()
        else reject(new Error(`chrome exited with ${code}: ${stderr.slice(-500)}`))
      })
    })
    const pdf = await readFile(pdfPath)
    if (pdf.subarray(0, 4).toString() !== '%PDF') {
      throw new Error('chrome did not produce a PDF')
    }
    return pdf
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }
}
