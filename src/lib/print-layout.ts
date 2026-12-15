/**
 * The A4 frame every printed sheet shares: the movement permit (permit-pdf.ts)
 * and the full permit (permit-sheet-pdf.ts).
 *
 * Both papers are one form family, laid out top to bottom on an A4 page:
 *
 *   ┌──────────────────────────────────────────────┐
 *   │ [mark] مخزن شاهين      إذن صادر    ┌────────┐ │
 *   │        نسخة مطبوعة…                │رقم الإذن│ │
 *   │                                    │ 15/2026 │ │
 *   ├══════════════════════════════════════════════┤
 *   │ ▌البيانات      (two label/value pairs a row)  │
 *   │ ▌الأصناف       (lines table, header repeats)  │
 *   │ ▌ملاحظات       (box, empty for handwriting)   │
 *   │                 … free space …               │
 *   │ [أمين المخزن]   [المستلم]     [الاعتماد]       │  ← pinned to the bottom
 *   │ طُبع في …                          مرجع …     │
 *   └──────────────────────────────────────────────┘
 *
 * Made for a monochrome office laser printer: black rules, light grey fills
 * only where they help the eye, nothing that relies on colour. Keeping the
 * frame here is what stops the two sheets drifting apart.
 *
 * Three things it borrows from lib/paper.ts rather than inventing again, because
 * every other sheet the system prints already has them and a permit must look
 * like it came from the same office:
 *
 *  1. The font. Cairo is carried inside the page as a data URI, so the paper
 *     printed in the warehouse is the same face as the screen and the reports.
 *  2. The identity. The company in the header is the owner's, read from
 *     settings, with his logo; the mark is drawn only when he has not uploaded
 *     one.
 *  3. The code. The square in the header opens the page that reads the record
 *     and says the sheet is genuine.
 */
import { companyContactLine, companyName, type CompanyIdentity } from './company.js'
import { DRAWN_MARK, formatDate, formatDateTime, paperFontFaceCss, paperWords, type PaperQr } from './paper.js'
import { printWords, type PrintLanguage } from './print-words.js'

export const DASH = '—'

/** Cairo first: the face the app, the reports and the other documents print in. */
const FONT_STACK = `'Cairo', "Noto Naskh Arabic", "Segoe UI", Tahoma, Arial, sans-serif`

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** A text value, or a dash when there is none. */
export function orDash(value: string | null | undefined): string {
  return value !== null && value !== undefined && value !== '' ? escapeHtml(value) : DASH
}

/**
 * A date as DD-MM-YYYY, or the same dash an empty text cell shows.
 *
 * paper.ts's formatDate prints "-" for a missing date, which beside a "—" in the
 * next cell reads as two different kinds of nothing on one page.
 */
export function dateOrDash(value: string | null | undefined): string {
  return value === null || value === undefined || value === '' ? DASH : ltr(formatDate(value))
}

/**
 * A left-to-right island inside the Arabic page. Without it the RTL paragraph
 * reorders "15 / 2026" into "2026 / 15", and "08-12-2026 06:55" comes out as
 * "06:55 08-12-2026".
 */
export function ltr(value: string): string {
  return `<span class="ltr">${escapeHtml(value)}</span>`
}

/** Now on the Cairo clock as YYYY-MM-DD HH:mm: the workshop reads local time. */
export function cairoNow(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date())
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`
}

/** One label and its value; the value is HTML, escaped by the caller. */
export type Fact = { label: string; html: string }

/**
 * The facts as a grid of two pairs a row (label, value, label, value), which
 * fills the A4 width instead of one long narrow column. An odd last fact takes
 * the rest of its row.
 */
export function factsTable(facts: Fact[]): string {
  const rows: string[] = []
  for (let i = 0; i < facts.length; i += 2) {
    const a = facts[i]!
    const b = facts[i + 1]
    rows.push(
      b === undefined
        ? `<tr><th>${escapeHtml(a.label)}</th><td colspan="3">${a.html}</td></tr>`
        : `<tr><th>${escapeHtml(a.label)}</th><td>${a.html}</td><th>${escapeHtml(b.label)}</th><td>${b.html}</td></tr>`,
    )
  }
  return `<table class="facts">
    <colgroup><col class="k" /><col class="v" /><col class="k" /><col class="v" /></colgroup>
    <tbody>${rows.join('')}</tbody>
  </table>`
}

/** A titled block of the page. */
export function section(title: string, inner: string): string {
  return `<section class="block"><h2 class="block-title">${escapeHtml(title)}</h2>${inner}</section>`
}

/**
 * Where the signature belongs inside a long sheet's table. A report template puts
 * this marker as the last thing in the row group that carries its final row and
 * its totals, and renderA4Page turns it into the signature row. Keeping the three
 * in one unbreakable group is what stops a sheet ending on a page that holds
 * nothing but a signature (owner, 2026-12-15).
 */
export const CLOSING_SLOT = '<!--closing-->'

/**
 * Puts the signature row inside a sheet's table, in one unbreakable group with the
 * last row and the totals: the closing markup goes after the total row, and a new
 * row group opens at the last data row so the engine cannot break between them.
 * Returns null when the sheet has no totals row, and the caller then leaves the
 * signature where it was.
 */
function spliceClosingRow(body: string, closingRow: string): string | null {
  const tbodyEnd = body.lastIndexOf('</tbody>')
  if (tbodyEnd === -1) return null
  const lastRowAt = body.lastIndexOf('<tr', tbodyEnd)
  if (lastRowAt === -1) return null
  // The group that travels with the signature is the last row or two: a totals
  // row and the row above it, or just the last rows when the sheet has no totals.
  const headEnd = body.lastIndexOf('</thead>', lastRowAt)
  const prevRowAt = body.lastIndexOf('<tr', lastRowAt - 1)
  const keepFrom = prevRowAt === -1 || prevRowAt < headEnd ? lastRowAt : prevRowAt
  const close = '</tbody>'
  return `${body.slice(0, keepFrom)}${close}<tbody class="keep">${body.slice(keepFrom, tbodyEnd)}${closingRow}${close}${body.slice(tbodyEnd + close.length)}`
}

/** A signature box; a known name is printed, otherwise the line is left to fill by hand. */
export type Signature = { role: string; name?: string | null }

function signatureBlock(signs: Signature[], language: PrintLanguage | undefined): string {
  const L = printWords(language).layout
  const boxes = signs
    .map(
      (sign) => `<div class="sign">
      <div class="sign-role">${escapeHtml(sign.role)}</div>
      <div class="sign-row"><span class="k">${escapeHtml(L.name)}</span><span class="fill">${sign.name ? escapeHtml(sign.name) : ''}</span></div>
      <div class="sign-row tall"><span class="k">${escapeHtml(L.signature)}</span><span class="fill"></span></div>
    </div>`,
    )
    .join('')
  return `<div class="signs" style="grid-template-columns: repeat(${signs.length}, 1fr)">${boxes}</div>`
}

export type PageSpec = {
  /** The HTML <title>, which also becomes the PDF's title. */
  docTitle: string
  heading: string
  subheading: string
  refLabel: string
  refValue: string | null
  badge?: string | null
  /** The page's sections, already HTML. */
  body: string
  notes: string | null
  /** Draw the notes box even when there is nothing to write in it (a permit
   * leaves it empty on purpose, for the storekeeper's pen). */
  notesBox?: boolean
  signatures: Signature[]
  footer?: { label: string; value: string }
  /** Arabic unless asked for English; the whole page turns with it. */
  lang?: PrintLanguage
  /** The company in the header. Unset prints the system's own name and mark. */
  company?: CompanyIdentity
  /** The square that proves the sheet, when the caller could build one. */
  qr?: PaperQr
  /**
   * This sheet is expected to run past one page, so its head repeats.
   *
   * A report of four pages used to carry the owner's mark, the company and the
   * title on page one and a bare table after that (owner, 2026-12-14). Chromium
   * repeats a table's `<thead>` on every page it prints, so for these sheets the
   * head goes there. The one-page documents — the permit, the two notes — keep
   * the plain markup they had, because their head is already at the foot of
   * nothing and their signature block must stay pinned to the bottom.
   */
  longSheet?: boolean
}

/*
 * The page box is A4 with 14/12/16 mm margins, so the printable area is
 * 186 × 267 mm. `.sheet` is held to just under that height so the signatures
 * sit at the foot of a one-page permit; a long permit simply flows on, the
 * lines header repeats on each page, and the signatures follow the last line.
 */
function printCss(language: PrintLanguage | undefined): string {
  const words = paperWords(language)
  return `
  @page {
    size: A4;
    margin: 14mm 12mm 16mm 12mm;
    @bottom-center {
      content: "${words.page} " counter(page) " ${words.pageOf} " counter(pages);
      font-family: ${FONT_STACK};
      font-size: 8.5pt;
      color: #555;
    }
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font-family: ${FONT_STACK}; font-size: 10.5pt; line-height: 1.45; color: #000; background: #fff; }

  .sheet { min-height: 264mm; display: flex; flex-direction: column; }

  /* A long sheet is one table whose head is the repeating <thead>: the mark, the
     company, the title, the date box and the code land on every page. */
  .long { width: 100%; border-collapse: collapse; table-layout: fixed; }
  .long > thead > tr > td, .long > tbody > tr > td { border: 0; padding: 0; }
  .long > tbody > tr { break-inside: auto; }
  .long .sheet { min-height: 234mm; }
  /* A sheet that closes inside its own table is as tall as its rows: the minimum
     that pins a free-standing signature to the foot would push the last row group
     onto a page of its own. */
  .long .sheet.sheet-tight { min-height: 0; }
  .ltr { direction: ltr; unicode-bidi: isolate; display: inline-block; }

  .doc-head { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 4mm; padding-bottom: 3mm; border-bottom: 1.5pt solid #000; }
  .rule { border-bottom: 0.5pt solid #000; margin: 0.8mm 0 5mm; }

  /* The identity: the owner's mark on a white tile, then his company, then the
     line under it that says where the paper came from. */
  .org { display: flex; align-items: center; gap: 2.5mm; min-width: 0; }
  .org-mark { width: 13mm; height: 13mm; flex: none; border: 0.6pt solid #000; padding: 0.8mm; background: #fff; display: flex; align-items: center; justify-content: center; }
  .org-mark svg, .org-mark img { width: 100%; height: 100%; object-fit: contain; display: block; }
  .org-name { font-size: 14pt; font-weight: 700; line-height: 1.2; }
  .org-sub { font-size: 9pt; color: #444; margin-top: 0.8mm; }
  .org-contact { font-size: 7.4pt; color: #555; margin-top: 0.4mm; }

  .doc-title { text-align: center; }
  .doc-title h1 { font-size: 20pt; margin: 0; line-height: 1.25; }
  .badge { display: inline-block; margin-top: 1.5mm; padding: 0.3mm 3.5mm; border: 0.8pt solid #000; border-radius: 3mm; font-size: 9pt; }

  .doc-end { display: flex; align-items: center; gap: 3mm; justify-self: end; }
  .doc-ref { width: 46mm; border: 1.5pt solid #000; text-align: center; }
  .doc-ref .k { background: #000; color: #fff; font-size: 9pt; font-weight: 600; padding: 0.8mm 0; }
  .doc-ref .v { font-size: 16pt; font-weight: 700; padding: 1.4mm 2mm; line-height: 1.3; }
  .doc-qr { flex: none; text-align: center; }
  .doc-qr-box { width: 15mm; height: 15mm; border: 0.6pt solid #000; padding: 0.8mm; background: #fff; }
  .doc-qr-box svg { width: 100%; height: 100%; display: block; }
  .doc-qr span { display: block; font-size: 6.2pt; color: #333; margin-top: 0.6mm; line-height: 1.1; }

  .block { margin-bottom: 5mm; }
  .block-title { font-size: 10.5pt; font-weight: 700; margin: 0 0 1.8mm; padding: 0.8mm 2.5mm; background: #e9e9e9; border-inline-start: 2.5pt solid #000; break-after: avoid; }

  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th, td { border: 0.6pt solid #000; padding: 1.6mm 2.5mm; text-align: start; vertical-align: middle; overflow-wrap: anywhere; }

  .facts col.k { width: 17%; }
  .facts col.v { width: 33%; }
  .facts th { background: #f0f0f0; font-weight: 600; font-size: 9.5pt; }

  .lines thead { display: table-header-group; }
  .lines th { background: #e3e3e3; font-weight: 700; font-size: 9.5pt; text-align: center; }
  .lines tbody tr { break-inside: avoid; }
  .lines tbody tr:nth-child(even):not(.total) td { background: #f7f7f7; }
  .lines td.c { text-align: center; }
  .lines td.num { text-align: center; direction: ltr; font-variant-numeric: tabular-nums; }
  .lines tr.total td { background: #e3e3e3; font-weight: 700; border-top: 1.2pt solid #000; }
  /* A date or a code must stay on one line: a wrapped permit date reads as two
     numbers (owner, 2026-12-15). */
  .lines td.nowrap { white-space: nowrap; }
  /* The final row, the totals and the signature are one group: a break inside it
     is refused, so the signature never sits on a page of its own. */
  .lines tbody.keep { break-inside: avoid; }
  .lines tr.closing-row > td,
  .lines tbody tr.closing-row:nth-child(even) > td { border: 0; padding: 0; background: none; }
  .lines tr.empty td { text-align: center; color: #555; padding: 5mm; }
  /* An item is its name first and its code under it: the code alone is not a
     name the floor knows, and the name alone cannot be looked up in the system
     (owner, 2026-12-15). */
  .lines td.item .item-name { display: block; }
  .lines td.item .item-code { display: block; font-size: 8.5pt; color: #444; direction: ltr; text-align: start; }

  .notes-box { border: 0.6pt solid #000; min-height: 16mm; padding: 2mm 3mm; white-space: pre-wrap; }
  .grow { flex: 1 1 auto; min-height: 4mm; }

  .closing { break-inside: avoid; }
  .signs { display: grid; gap: 6mm; }
  .sign { border: 0.8pt solid #000; padding: 2.5mm 3mm 3mm; }
  .sign-role { font-weight: 700; text-align: center; border-bottom: 0.5pt solid #999; padding-bottom: 1.5mm; margin-bottom: 1mm; }
  .sign-row { display: flex; align-items: flex-end; gap: 2mm; margin-top: 2.5mm; }
  .sign-row .k { font-size: 9pt; color: #333; white-space: nowrap; }
  .sign-row .fill { flex: 1; min-height: 5mm; border-bottom: 0.6pt dotted #000; font-size: 10pt; }
  .sign-row.tall .fill { min-height: 12mm; }

  .doc-foot { margin-top: 4mm; padding-top: 1.5mm; border-top: 0.5pt solid #777; display: flex; justify-content: space-between; gap: 6mm; font-size: 8.5pt; color: #555; }
`
}

export function renderA4Page(spec: PageSpec): string {
  const language = spec.lang
  const words = printWords(language)
  const owner = spec.company === undefined ? paperWords(language).systemName : companyName(spec.company, language)
  const contact = spec.company === undefined ? '' : companyContactLine(spec.company)
  const mark =
    spec.company?.logoDataUri === null || spec.company?.logoDataUri === undefined
      ? DRAWN_MARK
      : `<img src="${spec.company.logoDataUri}" alt="${escapeHtml(owner)}" />`

  const ref = spec.refValue ? ltr(spec.refValue) : DASH
  const badge = spec.badge ? `<div class="badge">${escapeHtml(spec.badge)}</div>` : ''
  const qr =
    spec.qr === undefined
      ? ''
      : `<div class="doc-qr">
      <div class="doc-qr-box">${spec.qr.svg}</div>
      <span>${escapeHtml(spec.qr.caption)}</span>
    </div>`
  const footerRef = spec.footer
    ? `<span>${escapeHtml(spec.footer.label)}: ${ltr(spec.footer.value)}</span>`
    : ''

  const head = `<header class="doc-head">
    <div class="org">
      <div class="org-mark">${mark}</div>
      <div>
        <div class="org-name">${escapeHtml(owner)}</div>
        <div class="org-sub">${escapeHtml(spec.subheading)}</div>
        ${contact === '' ? '' : `<div class="org-contact">${escapeHtml(contact)}</div>`}
      </div>
    </div>
    <div class="doc-title">
      <h1>${escapeHtml(spec.heading)}</h1>
      ${badge}
    </div>
    <div class="doc-end">
      <div class="doc-ref">
        <div class="k">${escapeHtml(spec.refLabel)}</div>
        <div class="v">${ref}</div>
      </div>
      ${qr}
    </div>
  </header>
  <div class="rule"></div>`

  const closing = `<div class="closing">
    ${signatureBlock(spec.signatures, language)}
    <footer class="doc-foot">
      <span>${escapeHtml(words.layout.printedAt)} ${ltr(formatDateTime(cairoNow()))}</span>
      ${footerRef}
    </footer>
  </div>`

  // A long sheet carries the signature inside its own table, in the same
  // unbreakable group as its last row and its totals, so the engine moves that
  // group to the next page rather than leaving a page with a signature alone.
  const spliced =
    spec.longSheet === true
      ? spliceClosingRow(spec.body, `<tr class="closing-row"><td colspan="40">${closing}</td></tr>`)
      : null
  const inTable = spliced !== null
  const body = spliced ?? spec.body
  const inner = `${body}
  ${
    spec.notesBox === true || (spec.notes !== null && spec.notes !== '')
      ? `<section class="block">
    <h2 class="block-title">${escapeHtml(words.common.notes)}</h2>
    <div class="notes-box">${spec.notes ? escapeHtml(spec.notes) : ''}</div>
  </section>`
      : ''
  }
  ${inTable ? '' : `<div class="grow"></div>${closing}`}`

  // A one-page document keeps exactly the markup it had: the head inside the
  // sheet, so the sheet's height still pins the signature to the foot.
  const page =
    spec.longSheet === true
      ? `<table class="long"><thead><tr><td>${head}</td></tr></thead>` +
        // A sheet that closes inside its own table sets its own height: the
        // minimum that pins a free-standing signature to the foot would push the
        // last row group onto a page of its own.
        `<tbody><tr><td><main class="sheet${inTable ? ' sheet-tight' : ''}">${inner}</main></td></tr></tbody></table>`
      : `<main class="sheet">${head}${inner}</main>`

  return `<!doctype html>
<html lang="${language === 'en' ? 'en' : 'ar'}" dir="${language === 'en' ? 'ltr' : 'rtl'}">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(spec.docTitle)}</title>
<style>${paperFontFaceCss()}${printCss(language)}</style>
</head>
<body>
${page}
</body>
</html>`
}
