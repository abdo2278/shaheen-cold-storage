/**
 * The paper every printed document is made of.
 *
 * The app, the count sheet and the seven printed documents (the four reports, the
 * dispatch note, the goods received note, the movement permit and the permit
 * sheet) all read one face: Cairo, served from this repository, never from a CDN.
 * The screen got Cairo first; this module is what carries it onto paper, so a
 * document printed in a warehouse with no internet is the same document as the
 * one on the desk.
 *
 * Four things this file owns, so no template has to invent them again:
 *
 *  1. The font. `cairo.css` in web/public/fonts is the one stylesheet the app
 *     links and the browser downloads. Here the same file is read, and every
 *     `url('/fonts/...woff2')` is rewritten to a base64 data URI, because the
 *     PDF is printed from a temporary directory by a Chrome that has no origin
 *     to resolve `/fonts` against. One stylesheet, two ways of reaching the
 *     same bytes, so the paper can never drift from the screen.
 *  2. The page: A4 and A5 geometry, the header band, the footer band with
 *     `صفحة X من Y`, and a table that repeats its header and never splits a row
 *     across a page.
 *  3. The bidi rule: a date, a code or a number inside Arabic text is wrapped in
 *     `<bdi dir="ltr">`, or the bidi algorithm reorders it and prints a
 *     plausible, wrong date.
 *  4. The language. A page prints in Arabic or in English, and the difference is
 *     not a translation of the labels only: the page direction, the side the
 *     footer bands sit on and the side the numbers hug all follow the language.
 *     Every rule below is written in logical terms (start/end) for that reason,
 *     so there is one layout and two directions rather than two layouts that
 *     drift apart.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { companyContactLine, companyName, type CompanyIdentity } from './company.js'
import { printWords, type PrintLanguage } from './print-words.js'

/** The two papers the system prints on: a report sheet, and a pocket note. */
export type PaperSize = 'A4' | 'A5'

/**
 * The words the page furniture says, wherever it is printed.
 *
 * `modules/documents/strings.ts` is the file the owner reads, and it re-exports
 * these for the wording endpoint: the footer band, the page number and the
 * template stamp are drawn here, so their words are owned here and borrowed
 * there, never written twice.
 */
export const PAPER_WORDS = {
  systemName: 'ثلاجة الإسلامية 1',
  printedFrom: 'نسخة مطبوعة من سجل النظام',
  printedAt: 'وقت الطباعة',
  templateVersion: 'إصدار القالب',
  page: 'صفحة',
  pageOf: 'من',
} as const

/** The same furniture in English, for the English print. */
export const PAPER_WORDS_EN = {
  systemName: 'Al-Islamiya 1',
  printedFrom: 'Printed from the system record',
  printedAt: 'Printed at',
  templateVersion: 'Template version',
  page: 'Page',
  pageOf: 'of',
} as const

/** The furniture's words, in one language. */
export type PaperWords = {
  systemName: string
  printedFrom: string
  printedAt: string
  templateVersion: string
  page: string
  pageOf: string
}

/** The furniture of one language. */
export function paperWords(language: PrintLanguage | undefined): PaperWords {
  return language === 'en' ? PAPER_WORDS_EN : PAPER_WORDS
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * A date, a time, a code or a number printed inside Arabic text.
 *
 * Without this wrapper the bidi algorithm treats "08-12-2026" as one number run
 * in a right-to-left paragraph and prints it as "2026-12-08": the same characters
 * in the wrong order, which is exactly the failure that looks plausible on screen
 * and is wrong on paper. `<bdi dir="ltr">` isolates the run, so the characters
 * print in the order they were written.
 */
export function ltr(value: unknown): string {
  return `<bdi dir="ltr">${escapeHtml(value)}</bdi>`
}

/** A date as the phone and the workbook write it: DD-MM-YYYY. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '-'
  const [year, month, day] = String(iso).slice(0, 10).split('-')
  if (!year || !month || !day) return String(iso)
  return `${day}-${month}-${year}`
}

/**
 * A date and a time, the way the phone writes them: DD-MM-YYYY HH:MM.
 *
 * The ledger stores `2026-12-08 06:55`; the paper says `08-12-2026 06:55`, the
 * same order as every other date on the sheet, so two dates in one document can
 * never be read two ways.
 */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '-'
  const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}:\d{2})/.exec(String(value))
  if (!match) return String(value)
  return `${match[3]}-${match[2]}-${match[1]} ${match[4]}`
}

/**
 * A value kept left-to-right in a place that cannot hold a `<bdi>`.
 *
 * A CSS `content:` string is one of those places: the footer band is written in
 * CSS, so `08-12-2026` there is reordered to `2026-12-08` by the same bidi rule
 * that `<bdi>` defeats in the page body. U+2066 (LEFT-TO-RIGHT ISOLATE) and
 * U+2069 (POP DIRECTIONAL ISOLATE) do the job `<bdi>` does, and Chrome prints
 * them as nothing at all.
 */
export function isolate(value: unknown): string {
  return `\u2066${String(value ?? '')}\u2069`
}

/**
 * Where the font files are.
 *
 * Compiled, this module sits in dist/lib and the fonts in web/public/fonts, so
 * the relative path is the same whether it runs from src (tsx) or from dist.
 * The two cwd-relative paths cover a deployment that copied the built web app
 * instead of the source tree; a missing font is reported once and the document
 * still prints, in whatever Arabic face the machine has.
 */
const FONT_DIRS = [
  fileURLToPath(new URL('../../web/public/fonts', import.meta.url)),
  join(process.cwd(), 'web', 'public', 'fonts'),
  join(process.cwd(), 'dist-web', 'fonts'),
]

let fontFaceCss: string | undefined

/** `@font-face` rules for Cairo, with the files carried inside the page. */
export function paperFontFaceCss(): string {
  if (fontFaceCss !== undefined) return fontFaceCss

  for (const dir of FONT_DIRS) {
    const cssPath = join(dir, 'cairo.css')
    if (!existsSync(cssPath)) continue
    const css = readFileSync(cssPath, 'utf8')
    fontFaceCss = css.replace(/url\('\/fonts\/([a-z-]+\.woff2)'\)/g, (_match, file: string) => {
      const bytes = readFileSync(join(dir, file))
      return `url(data:font/woff2;base64,${bytes.toString('base64')}) format('woff2')`
    })
    return fontFaceCss
  }

  // Never reached in a checkout: web/public/fonts ships with the repository. A
  // missing file must not stop a permit being printed at the counter, so the
  // page falls back to the machine's Arabic face and says so in the log.
  console.warn('[paper] Cairo is not in web/public/fonts: printing in the system Arabic face')
  fontFaceCss = ''
  return fontFaceCss
}

/** A string safe inside a CSS `content:` literal. */
function cssString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ')
}

/**
 * The geometry and the furniture, once for both papers and both languages.
 *
 * `@page` margin boxes are how a page numbers itself: Chrome renders
 * `counter(page)` and `counter(pages)` there, so the footer can say
 * `صفحة 3 من 7` without any template knowing how many pages the table made.
 */
function paperCss(size: PaperSize, footerNote: string, language: PrintLanguage | undefined, owner: string): string {
  const a5 = size === 'A5'
  const rtl = language !== 'en'
  const words = paperWords(language)
  // A5 is a pocket note: the same furniture at a smaller scale, because 148mm
  // does not hold an A4 header or an A4 footer.
  // The bottom margin is the footer band's height, so the band fills it and
  // touches the page edge: a band that floats in the middle of the margin reads
  // as a printing mistake, not as furniture.
  const margin = a5 ? '10mm 10mm 9mm' : '13mm 13mm 11mm'
  const bandPad = a5 ? '1.6mm 3mm' : '2mm 4mm'
  const base = a5 ? '9pt' : '10.2pt'
  const bandFont = a5 ? '6.6pt' : '7.4pt'
  const gold = '1.4px solid #ffd23f'
  const footerText = cssString(`${owner} — ${footerNote}`)
  // The note sits at the reading end of the band and the page count at the far
  // end: on an Arabic sheet that is right and left, on an English one the other
  // way round. One rule, two directions.
  const noteBox = rtl ? 'bottom-right' : 'bottom-left'
  const pageBox = rtl ? 'bottom-left' : 'bottom-right'
  const noteAlign = rtl ? 'right' : 'left'
  const pageAlign = rtl ? 'left' : 'right'

  return `
  @page {
    size: ${size};
    margin: ${margin};
    @${noteBox} {
      content: "${footerText}";
      width: ${a5 ? '58%' : '62%'};
      background: #0a2233; color: #dce8f2; border-top: ${gold};
      padding: ${bandPad}; font-family: 'Cairo', sans-serif; font-size: ${bandFont};
      direction: ${rtl ? 'rtl' : 'ltr'}; text-align: ${noteAlign}; vertical-align: middle;
    }
    @${pageBox} {
      content: "${cssString(words.page)} " counter(page) " ${cssString(words.pageOf)} " counter(pages);
      width: ${a5 ? '42%' : '38%'};
      background: #0a2233; color: #ffd23f; border-top: ${gold};
      padding: ${bandPad}; font-family: 'Cairo', sans-serif; font-size: ${bandFont};
      font-weight: 600; direction: ${rtl ? 'rtl' : 'ltr'}; text-align: ${pageAlign}; vertical-align: middle;
    }
  }

  html, body { margin: 0; padding: 0; }
  body {
    font-family: 'Cairo', 'Segoe UI', Tahoma, sans-serif;
    color: #14202b; font-size: ${base}; line-height: 1.5;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  bdi { unicode-bidi: isolate; }

  /* The header band: the app's navy, a gold rule under it, the mark and the
     company at the start of the line, the document's name at the end, and the
     code that proves the sheet at the very end. */
  .doc-head {
    display: flex; align-items: center; justify-content: space-between; gap: ${a5 ? '4mm' : '6mm'};
    background: #0a2233; color: #f2f7fb;
    border-bottom: 1.6px solid #ffd23f;
    padding: ${a5 ? '3.5mm 4mm' : '4.5mm 5mm'};
  }
  .doc-brand { display: flex; align-items: center; gap: ${a5 ? '2.5mm' : '3.5mm'}; min-width: 0; }
  /* The logo tile: a white card, because the owner's mark is a JPEG on white and
     a white rectangle laid straight on the navy band reads as a printing fault. */
  .doc-mark {
    width: ${a5 ? '11mm' : '14mm'}; height: ${a5 ? '11mm' : '14mm'}; flex: none;
    background: #ffffff; border-radius: 1.6mm; padding: 0.7mm;
    display: flex; align-items: center; justify-content: center;
  }
  .doc-mark svg, .doc-mark img { width: 100%; height: 100%; object-fit: contain; display: block; }
  .doc-name { font-size: ${a5 ? '11pt' : '13pt'}; font-weight: 800; color: #ffd23f; line-height: 1.2; }
  .doc-from { font-size: ${a5 ? '6.4pt' : '7.2pt'}; color: #a9bccd; margin-top: 0.6mm; }
  .doc-kind { text-align: end; }
  .doc-title { font-size: ${a5 ? '10.5pt' : '12.5pt'}; font-weight: 700; line-height: 1.25; text-wrap: balance; }
  .doc-sub {
    font-size: ${a5 ? '6.8pt' : '7.8pt'}; color: #a9bccd; margin-top: 0.8mm;
    text-wrap: balance;
  }
  /* A5 is 148mm wide: the mark, the company and the document's name cannot share
     one line without squeezing the subtitle into two words a line. The name and
     the mark keep the first row, the document's name takes the second, and the
     code stays at the far end of the first. */
  ${a5 ? `.doc-head { flex-wrap: wrap; row-gap: 2.4mm; }
  .doc-brand { flex: 1 1 auto; }
  .doc-kind { flex: 0 0 100%; order: 3; text-align: start; }
  .doc-qr { order: 2; }` : ''}

  /* The code. A white tile again, with the padding that is the quiet zone a
     phone camera needs, and its words under it in the band's muted grey. */
  .doc-qr { flex: none; text-align: center; }
  .doc-qr-box {
    width: ${a5 ? '13mm' : '16mm'}; height: ${a5 ? '13mm' : '16mm'};
    background: #ffffff; border-radius: 1.2mm; padding: 0.9mm;
  }
  .doc-qr-box svg { width: 100%; height: 100%; display: block; }
  .doc-qr span {
    display: block; font-size: ${a5 ? '5.6pt' : '6.4pt'}; color: #a9bccd;
    margin-top: 0.7mm; line-height: 1.1;
  }

  /* The strip under the band: what a reader checks before reading the table. */
  .doc-facts {
    display: flex; flex-wrap: wrap; gap: 1mm 7mm;
    border: 1px solid #dfe6ee; border-top: 0; background: #f6f8fb;
    padding: ${a5 ? '2mm 4mm' : '2.4mm 5mm'}; font-size: ${a5 ? '7.2pt' : '8pt'};
  }
  .doc-facts span { color: #5a6b7c; }
  .doc-facts b { color: #14202b; font-weight: 600; }

  .doc-body { margin-top: ${a5 ? '4mm' : '5mm'}; }

  /* A table that knows how to be a page: the header repeats on every page, a
     row is never cut in half, and the totals line never lands alone. */
  table.grid { width: 100%; border-collapse: collapse; }
  table.grid thead { display: table-header-group; }
  table.grid thead th {
    background: #0a2233; color: #ffffff; font-weight: 600;
    font-size: ${a5 ? '7.4pt' : '8.2pt'}; text-align: start;
    padding: ${a5 ? '1.8mm 2mm' : '2.2mm 2.6mm'};
    border-bottom: 1.4px solid #ffd23f; break-after: avoid;
  }
  table.grid tbody td {
    padding: ${a5 ? '1.6mm 2mm' : '2mm 2.6mm'};
    border-bottom: 1px solid #e3e9f0; vertical-align: top;
    line-height: 1.45;
  }
  table.grid tbody tr:nth-child(even) td { background: #f7f9fc; }
  table.grid tbody tr { break-inside: avoid; }
  table.grid tfoot { display: table-row-group; }
  table.grid tfoot td {
    background: #eef2f7; font-weight: 700;
    border-top: 2px solid #0a2233;
    padding: ${a5 ? '1.8mm 2mm' : '2.2mm 2.6mm'};
  }
  table.grid tfoot tr { break-inside: avoid; }
  /* Numbers sit on the leading edge of their column, in tabular figures, so a
     column of cartons can be added up with a finger. */
  .num { font-variant-numeric: tabular-nums; text-align: start; white-space: nowrap; }
  .center { text-align: center; }
  th.center { text-align: center; }
  /* A spanned total label belongs beside its figure, which in a right-to-left
     sheet is the far edge of the cell. */
  .total-label { text-align: end; }

  /* A permit's facts: the label column is a tint, the value is the page. */
  table.facts { width: 100%; border-collapse: collapse; }
  table.facts th, table.facts td {
    border-bottom: 1px solid #e3e9f0; padding: ${a5 ? '1.7mm 2.5mm' : '2mm 3mm'};
    text-align: start; vertical-align: top;
  }
  table.facts th {
    width: ${a5 ? '36%' : '30%'}; background: #f6f8fb; color: #3c4c5c;
    font-weight: 600; font-size: ${a5 ? '8pt' : '8.8pt'};
    border-inline-end: 1px solid #e3e9f0;
  }
  table.facts td { font-weight: 400; }
  table.facts tr:first-child th, table.facts tr:first-child td { border-top: 1px solid #e3e9f0; }
  table.facts tr { break-inside: avoid; }
  /* Two pairs to a line: a permit's head stays a head, not a column of labels. */
  table.facts.pairs th { width: 15%; }
  table.facts.pairs td { width: 35%; }
  table.facts + table.grid { margin-top: ${a5 ? '4mm' : '5mm'}; }

  /* The three figures at the top of the daily report. */
  table.cards { width: 100%; border-collapse: separate; border-spacing: 3mm 0; margin: 0 -3mm ${a5 ? '4mm' : '5mm'}; }
  table.cards td {
    width: 33.33%; border: 1px solid #dfe6ee; border-top: 3px solid #0a2233;
    padding: ${a5 ? '2.5mm' : '3.2mm'}; text-align: center; vertical-align: middle;
  }
  table.cards .label { display: block; color: #5a6b7c; font-size: ${a5 ? '7pt' : '7.8pt'}; }
  table.cards .value {
    display: block; color: #0a2233; font-size: ${a5 ? '15pt' : '18pt'};
    font-weight: 800; line-height: 1.2; margin-top: 1mm;
  }

  /* The signature line: a rule to sign on, and the words under it. */
  table.sign {
    width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 8mm 0;
    margin: ${a5 ? '8mm -8mm 0' : '12mm -8mm 0'}; break-inside: avoid;
  }
  table.sign td {
    border: 0; border-top: 1px solid #9fb0c0; padding-top: 2mm;
    text-align: center; color: #3c4c5c; font-size: ${a5 ? '7.8pt' : '8.6pt'};
  }

  .note {
    margin-top: ${a5 ? '3mm' : '4mm'}; padding: ${a5 ? '2.5mm 3mm' : '3mm 4mm'};
    background: #f6f8fb; border-inline-start: 3px solid #ffd23f;
    font-size: ${a5 ? '7.4pt' : '8.2pt'}; color: #3c4c5c; break-inside: avoid;
  }
  .empty {
    padding: ${a5 ? '6mm' : '10mm'}; text-align: center; color: #5a6b7c;
    border: 1px dashed #cbd7e2; font-size: ${a5 ? '8pt' : '9pt'};
  }
  h2 {
    font-size: ${a5 ? '9pt' : '9.6pt'}; margin: ${a5 ? '4mm' : '5mm'} 0 2mm;
    color: #0a2233; font-weight: 700; break-after: avoid;
  }
  h2::after {
    content: ''; display: block; height: 1.4px; background: #ffd23f;
    margin-top: 1mm; width: 18mm;
  }
  p { margin: 0 0 2mm; }
`
}

/**
 * The mark the page draws when the owner has not uploaded a logo: the install
 * icon's own geometry, as SVG, so the paper carries the same mark as the phone
 * and the browser tab with no image file to lose.
 */
export const DRAWN_MARK = `<svg viewBox="0 0 512 512" role="presentation">
        <rect x="4" y="4" width="504" height="504" rx="96" fill="#0a2233" stroke="#ffd23f" stroke-width="26" />
        <rect x="132" y="248" width="56" height="136" fill="#ffd23f" />
        <rect x="228" y="248" width="56" height="136" fill="#ffd23f" />
        <rect x="324" y="248" width="56" height="136" fill="#ffd23f" />
        <rect x="132" y="168" width="248" height="40" fill="#ffd23f" />
      </svg>`

/** The code a page carries, already drawn, with its caption. */
export type PaperQr = {
  svg: string
  caption: string
}

/**
 * What every page needs beyond its own fields: the language it prints in, the
 * company in the band, and the code that proves the sheet. One type for the
 * documents, the movement permit and the permit sheet, so all three carry the
 * same three things and none of them invents a fourth.
 */
export type PaperContext = {
  lang?: PrintLanguage
  company?: CompanyIdentity
  qr?: PaperQr
}

export type PaperOptions = {
  size?: PaperSize
  /** The document's name in the header band, e.g. تقرير المخزون. */
  title: string
  /** One line under it, saying what the document covers. */
  subtitle: string
  /** What the footer band says beside the company name, so a loose page can be
   * put back in its document: the document's name and its date. */
  footerNote: string
  /** The strip under the band: the facts a reader checks first. */
  facts?: { label: string; value: string }[]
  /** The document's own words, already built and escaped. */
  body: string
  /** When it was printed. Left out by a permit, whose page carries the moment
   * the movement was recorded instead. */
  generatedAt?: string
  /** The template stamp, for the documents the system generates and keeps. A
   * permit is printed from a stored record and has no template of its own. */
  templateVersion?: string
  /** Arabic unless asked for English; the whole page turns with it. */
  lang?: PrintLanguage
  /** The company in the band and in the footer. Unset draws the app's own mark. */
  company?: CompanyIdentity
  /** The square that proves the sheet, when the caller could build one. */
  qr?: PaperQr
}

/** One page of the system, ready for Chrome to print. */
export function paperDocument(options: PaperOptions): string {
  const size = options.size ?? 'A4'
  const language = options.lang
  const words = paperWords(language)
  const company = options.company
  const owner = company === undefined ? words.systemName : companyName(company, language)
  const contact = company === undefined ? '' : companyContactLine(company)
  const facts = [
    ...(options.facts ?? []),
    ...(options.generatedAt === undefined ? [] : [{ label: words.printedAt, value: ltr(options.generatedAt) }]),
    ...(options.templateVersion === undefined || options.templateVersion === ''
      ? []
      : [{ label: words.templateVersion, value: escapeHtml(options.templateVersion) }]),
  ]
  const mark =
    company?.logoDataUri === null || company?.logoDataUri === undefined
      ? DRAWN_MARK
      : `<img src="${company.logoDataUri}" alt="${escapeHtml(owner)}" />`

  return `<!doctype html>
<html lang="${language === 'en' ? 'en' : 'ar'}" dir="${language === 'en' ? 'ltr' : 'rtl'}">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(options.title)}</title>
<style>
${paperFontFaceCss()}
${paperCss(size, options.footerNote, language, owner)}
</style>
</head>
<body>
  <header class="doc-head">
    <div class="doc-brand">
      <div class="doc-mark">${mark}</div>
      <div>
        <div class="doc-name">${escapeHtml(owner)}</div>
        <div class="doc-from">${escapeHtml(contact === '' ? words.printedFrom : contact)}</div>
      </div>
    </div>
    <div class="doc-kind">
      <div class="doc-title">${escapeHtml(options.title)}</div>
      <div class="doc-sub">${escapeHtml(options.subtitle)}</div>
    </div>
    ${
      options.qr === undefined
        ? ''
        : `<div class="doc-qr">
      <div class="doc-qr-box">${options.qr.svg}</div>
      <span>${escapeHtml(options.qr.caption)}</span>
    </div>`
    }
  </header>
  ${
    facts.length === 0
      ? ''
      : `<div class="doc-facts">
    ${facts.map((fact) => `<span>${escapeHtml(fact.label)}: <b>${fact.value}</b></span>`).join('')}
  </div>`
  }
  <div class="doc-body">
${options.body}
  </div>
</body>
</html>`
}

/** The caption under the code, in the page's language. */
export function qrCaption(language: PrintLanguage | undefined): string {
  return printWords(language).qr.caption
}
