/**
 * The permit PDF (plan sections 5.6 and 8.4: a dispatch's paper permit is
 * printable from the record, in Arabic, on the office printer).
 *
 * The plan's stack table picks Chromium for this rather than a PDF drawing
 * library, for one reason: the permit is Arabic text and Chromium is the only
 * thing on the machine that shapes and joins Arabic correctly without extra
 * work. So this file builds an HTML page and asks the installed Chrome to print
 * it to PDF. Nothing is fetched from the network: the HTML is self-contained,
 * Cairo included (lib/paper.ts carries the font as a data URI).
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { errors } from './errors.js'
import {
  escapeHtml,
  formatDate,
  formatDateTime,
  isolate,
  ltr,
  paperDocument,
  type PaperContext,
} from './paper.js'
import { printWords } from './print-words.js'
import { directionLabel } from './permit-words.js'

export type PermitData = {
  /** The row's key, for the caller; it is never printed. */
  movementId: string
  /** The number on the paper (M-2026-000417), the same one the dispatch note
   * prints: a uuid cannot be read out, written on a paper file, or searched by
   * anyone holding the sheet. */
  movementNo: string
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

/**
 * A batch has no code of its own: the query names it as `item code / production
 * date`. The date half is rewritten to DD-MM-YYYY like every other date on the
 * paper, and the whole thing is isolated so the slash does not drag the code to
 * the wrong end of the line.
 */
function batchLine(batchCode: string): string {
  const [code, date] = batchCode.split(' / ')
  if (date === undefined) return batchCode
  return `${code} / ${formatDate(date)}`
}

/**
 * The permit sheet: header, the movement's facts in a table, and two signature
 * lines (storekeeper and receiver), which is what the paper permit in the
 * workshop already has. A5, because it is folded into a pocket, not filed.
 *
 * It prints in the language the caller asks for, carries the company in its band
 * and the code that proves it, exactly as the documents in modules/documents do:
 * one paper, one identity, whichever template draws it.
 */
export function renderPermitHtml(data: PermitData, context: PaperContext = {}): string {
  const S = printWords(context.lang).permit
  const C = printWords(context.lang).common
  const row = (label: string, value: string) =>
    `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`
  /** A row whose value is a date, a time, a code or a number: printed LTR. */
  const rowLtr = (label: string, value: string) =>
    `<tr><th>${escapeHtml(label)}</th><td>${ltr(value)}</td></tr>`

  const body = `
  <table class="facts">
    ${rowLtr(S.movementNo, data.movementNo)}
    ${rowLtr(S.permitNo, data.permitNo ?? '-')}
    ${rowLtr(S.permitYear, data.permitYear ? String(data.permitYear) : '-')}
    ${row(S.direction, directionLabel(data.movementType, context.lang))}
    ${rowLtr(C.date, formatDate(data.movementDate))}
    ${row(S.item, data.itemName)}
    ${rowLtr(S.batch, batchLine(data.batchCode))}
    ${rowLtr(S.qty, String(data.qty))}
    ${row(C.chamber, data.warehouseName)}
    ${row(S.destination, data.destinationName ?? '-')}
    ${row(S.receiver, data.receiverName ?? '-')}
    ${row(S.storekeeper, data.storekeeperName)}
    ${rowLtr(S.recordedAt, formatDateTime(data.receivedAt))}
  </table>
  <table class="sign">
    <tr>
      <td>${escapeHtml(S.storekeeperSign)}</td>
      <td>${escapeHtml(S.receiverSign)}</td>
    </tr>
  </table>`

  return paperDocument({
    size: 'A5',
    title: S.title,
    subtitle: S.subtitle,
    footerNote:
      data.permitNo === null
        ? S.title
        : `${S.title} — ${isolate(`${data.permitNo} / ${data.permitYear ?? ''}`)}`.trim(),
    body,
    // A permit is printed from a stored record, not generated as a document, so
    // it carries no template stamp and no print time: the page already says
    // when the movement was recorded.
    ...context,
  })
}

/**
 * Where a Chromium browser lives.
 *
 * CHROME_BIN wins. Without it the usual install paths are tried per platform:
 * on Windows `google-chrome` is not a command at all, Chrome lives under
 * Program Files (or Edge, which is Chromium and prints the same way), and that
 * is why a permit printed on a Linux server and failed on the office PC.
 */
function chromeBinary(): string {
  const configured = process.env.CHROME_BIN
  if (configured !== undefined && configured !== '') return configured

  const candidates: string[] = []
  if (process.platform === 'win32') {
    const roots = [process.env['PROGRAMFILES'], process.env['PROGRAMFILES(X86)'], process.env['LOCALAPPDATA']]
    for (const root of roots) {
      if (root === undefined || root === '') continue
      candidates.push(join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'))
      candidates.push(join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'))
    }
  } else if (process.platform === 'darwin') {
    candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
    candidates.push('/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge')
  } else {
    candidates.push('/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser')
  }

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  // A Linux or macOS machine may keep it on the PATH under another name: let the
  // spawn try, and turn its ENOENT into the same clear refusal below.
  if (process.platform === 'win32') throw errors.pdfNoBrowser()
  return 'google-chrome'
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
          // Chrome's own header and footer are off; the document draws its own
          // footer band, with the page number, from CSS `@page` margin boxes.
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
      child.on('error', (error) => {
        // ENOENT is "there is no such program", which is a missing browser and
        // not a broken permit: say which one it is.
        reject((error as NodeJS.ErrnoException).code === 'ENOENT' ? errors.pdfNoBrowser() : error)
      })
      child.on('close', (code) => {
        if (code === 0) resolve()
        else reject(errors.pdfRenderFailed(`chrome exited with ${code}: ${stderr.slice(-400)}`))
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
