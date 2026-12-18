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
 *
 * The page itself (A4, header, facts grid, signatures at the foot) is the
 * shared frame in print-layout.ts, so this permit and the full permit sheet
 * look like the same form.
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { errors } from './errors.js'
import { formatDate, formatDateTime, type PaperContext } from './paper.js'
import { directionLabel } from './permit-words.js'
import { printWords } from './print-words.js'
import {
  DASH,
  dateOrDash,
  escapeHtml,
  factsTable,
  ltr,
  orDash,
  renderA4Page,
  section,
  type Fact,
} from './print-layout.js'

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
  /** The permit's own date: a permit may be printed on a later day than the
   * one it was written on, so the paper carries both. */
  permitDate: string | null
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
 * One movement on one A4 sheet: who, when and where in a facts grid, the item
 * as a one-row lines table (the same table the full permit uses), a notes box
 * to write on, and three signature boxes at the foot of the page.
 *
 * It prints in the language the caller asks for, carries the company in its band
 * and the code that proves it, exactly as the documents in modules/documents do:
 * one paper, one identity, whichever template draws it.
 */
export function renderPermitHtml(data: PermitData, context: PaperContext = {}): string {
  const W = printWords(context.lang)
  const S = W.permit
  const C = W.common
  const L = W.layout
  const label = directionLabel(data.movementType, context.lang)
  const ref =
    data.permitNo === null || data.permitNo === ''
      ? null
      : data.permitYear
        ? `${data.permitNo} / ${data.permitYear}`
        : data.permitNo
  const heading = context.lang === 'en' ? S.title : `إذن ${label}`

  const facts: Fact[] = [
    { label: S.movementNo, html: ltr(data.movementNo) },
    { label: L.movementDate, html: dateOrDash(data.movementDate) },
    { label: S.permitDate, html: dateOrDash(data.permitDate) },
    { label: S.direction, html: orDash(label) },
    { label: S.recordedAt, html: ltr(formatDateTime(data.receivedAt)) },
    { label: C.chamber, html: escapeHtml(data.warehouseName) },
    { label: S.destination, html: orDash(data.destinationName) },
    { label: S.receiver, html: orDash(data.receiverName) },
    { label: S.storekeeper, html: orDash(data.storekeeperName) },
  ]

  const item = `<table class="lines">
    <colgroup>
      <col style="width:7%" /><col style="width:41%" /><col style="width:24%" /><col style="width:12%" /><col style="width:16%" />
    </colgroup>
    <thead>
      <tr><th>${escapeHtml(C.position)}</th><th>${escapeHtml(C.item)}</th><th>${escapeHtml(S.batch)}</th><th>${escapeHtml(C.chamber)}</th><th>${escapeHtml(S.qty)}</th></tr>
    </thead>
    <tbody>
      <tr>
        <td class="c">1</td>
        <td>${escapeHtml(data.itemName)}</td>
        <td class="num">${escapeHtml(batchLine(data.batchCode))}</td>
        <td class="c">${escapeHtml(data.warehouseName)}</td>
        <td class="num"><strong>${escapeHtml(String(data.qty))}</strong></td>
      </tr>
    </tbody>
  </table>`

  return renderA4Page({
    docTitle: `${heading} ${ref ?? data.movementNo}`,
    heading,
    subheading: S.subtitle,
    refLabel: S.permitNo,
    refValue: ref,
    body: section(L.movementSection, factsTable(facts)) + section(C.item, item),
    notes: null,
    notesBox: true,
    signatures: [
      { role: S.storekeeper, name: data.storekeeperName === DASH ? null : data.storekeeperName },
      { role: S.receiver, name: data.receiverName },
      { role: L.approval },
    ],
    // A loose permit has to find its way back to its file: the permit number
    // when it has one, and the movement number when it does not. The uuid stays
    // the internal key and never reaches the paper.
    footer: ref === null ? { label: S.movementNo, value: data.movementNo } : { label: S.permitNo, value: ref },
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
 * The paper size comes from the page's own `@page { size: A4 }`, so every
 * sheet decides its paper in one place. The throw on a non-zero exit carries
 * Chrome's stderr, because the usual failure is a missing binary or a bad flag
 * and both are unhelpful without it.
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
          /* Reproducible output. Chrome's font subsetter is otherwise free to
             order the glyphs it embeds differently from one render to the next,
             which changes the font program, the CID mapping and the ToUnicode
             table even when the page is byte-for-byte the same input. That is
             what made "printing it twice gives the same bytes" fail on roughly
             one full-suite run in two. --deterministic-mode is Chrome's own
             switch for this (fixed seed, no font hinting variance, the
             compositor flushed before the print); the two flags after it are
             what it turns on, written out so a reader does not have to know. */
          '--deterministic-mode',
          '--font-render-hinting=none',
          '--run-all-compositor-stages-before-draw',
          // Chrome's own header and footer are off; the document draws its own
          // footer band, with the page number, from CSS `@page` margin boxes.
          '--no-pdf-header-footer',
          '--virtual-time-budget=3000',
          `--print-to-pdf=${pdfPath}`,
          // pathToFileURL, not `file://${path}`: on Windows the path is
          // C:\Users\…, and "file://C:\Users\…" is not a valid URL.
          pathToFileURL(htmlPath).href,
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
