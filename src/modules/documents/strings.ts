/**
 * Every word that appears on a printed document, in both languages it prints in
 * (plan section 4.11 and the Phase 5 note that the owner approves the printed
 * output).
 *
 * The owner reads this file, not the templates. If a label is wrong, it is wrong
 * here and only here. The two dictionaries are the same rows in two languages:
 * the Arabic one is the original, the English one is what an inspector or a
 * client who does not read Arabic gets handed. The English column beside each
 * string in lib/print-words.ts is for the developer and the reviewer.
 */
import { PAPER_WORDS } from '../../lib/paper.js'
import { PRINT_WORDS, type PrintLanguage } from '../../lib/print-words.js'

/**
 * The furniture the page draws itself (the header band, the footer band and the
 * page number) says these words in lib/paper.ts, so they are owned there and
 * read here: the wording endpoint and the paper cannot disagree.
 */
const furniture = {
  systemName: PAPER_WORDS.systemName,
  printedFrom: PAPER_WORDS.printedFrom,
  generatedAt: PAPER_WORDS.printedAt,
  templateVersion: PAPER_WORDS.templateVersion,
  page: PAPER_WORDS.page,
  of: PAPER_WORDS.pageOf,
}

export const DOCUMENT_STRINGS = {
  common: { ...furniture, ...PRINT_WORDS.ar.common },
  bands: PRINT_WORDS.ar.bands,
  daily: PRINT_WORDS.ar.daily,
  movements: PRINT_WORDS.ar.movements,
  storekeeper: PRINT_WORDS.ar.storekeeper,
  slow: PRINT_WORDS.ar.slow,
  reconciliation: PRINT_WORDS.ar.reconciliation,
  aging: PRINT_WORDS.ar.aging,
  stockSummary: PRINT_WORDS.ar.stockSummary,
  ledger: PRINT_WORDS.ar.ledger,
  stock: PRINT_WORDS.ar.stock,
  expiry: PRINT_WORDS.ar.expiry,
  countSheet: PRINT_WORDS.ar.countSheet,
  dispatchNote: PRINT_WORDS.ar.dispatchNote,
  receiptNote: PRINT_WORDS.ar.receiptNote,
  permit: PRINT_WORDS.ar.permit,
  permitSheet: PRINT_WORDS.ar.permitSheet,
} as const

export const DOCUMENT_STRINGS_EN = {
  common: { ...furniture, ...PRINT_WORDS.en.common },
  bands: PRINT_WORDS.en.bands,
  daily: PRINT_WORDS.en.daily,
  movements: PRINT_WORDS.en.movements,
  storekeeper: PRINT_WORDS.en.storekeeper,
  slow: PRINT_WORDS.en.slow,
  reconciliation: PRINT_WORDS.en.reconciliation,
  aging: PRINT_WORDS.en.aging,
  stockSummary: PRINT_WORDS.en.stockSummary,
  ledger: PRINT_WORDS.en.ledger,
  stock: PRINT_WORDS.en.stock,
  expiry: PRINT_WORDS.en.expiry,
  countSheet: PRINT_WORDS.en.countSheet,
  dispatchNote: PRINT_WORDS.en.dispatchNote,
  receiptNote: PRINT_WORDS.en.receiptNote,
  permit: PRINT_WORDS.en.permit,
  permitSheet: PRINT_WORDS.en.permitSheet,
} as const

/** The dictionary a page prints from; Arabic unless English was asked for. */
export function documentStrings(language: PrintLanguage | undefined): typeof DOCUMENT_STRINGS {
  return language === 'en' ? (DOCUMENT_STRINGS_EN as unknown as typeof DOCUMENT_STRINGS) : DOCUMENT_STRINGS
}

/**
 * The version of each document's layout and wording. A printed page carries it,
 * so a document on paper can always be traced to the template that made it, and
 * a change to a label is a version bump rather than a silent difference.
 *
 * /3 is the round that put the company in the header, the code on the page and
 * the English face beside the Arabic one. /4 is the round that put the three
 * reports on the permit's A4 frame, so a sheet can be traced to the layout that
 * made it.
 */
export const TEMPLATE_VERSIONS = {
  daily: 'daily-report/5',
  movements: 'movements-report/1',
  storekeeper: 'storekeeper-report/1',
  slow: 'slow-stock-report/1',
  ledger: 'movement-ledger/1',
  stockSummary: 'stock-summary/1',
  reconciliation: 'reconciliation/1',
  aging: 'aging/1',
  stock: 'stock-report/5',
  expiry: 'expiry-report/5',
  // The sheet the counter carries into the chamber: the last of the documents to
  // leave the browser's printer for the server's own page.
  countSheet: 'count-sheet/1',
  dispatchNote: 'dispatch-note/3',
  inboundNote: 'receipt-note/1',
  permit: 'permit/3',
} as const

export type DocumentKind = keyof typeof TEMPLATE_VERSIONS
