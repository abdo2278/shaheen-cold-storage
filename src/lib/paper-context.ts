/**
 * The furniture around a printed page, built once for every template.
 *
 * Three documents and two permit pages print the company's identity and a code
 * that proves the sheet, and all five need the same two answers: who is the
 * company, and what address should the code point at. Building that here rather
 * than in each caller is what keeps a permit and a delivery note from drifting
 * apart on the paper.
 */
import { loadCompany, type CompanyIdentity } from './company.js'
import { qrCaption, type PaperContext } from './paper.js'
import { verifyPath, type PrintKind } from './print-token.js'
import { qrSvg } from './qr.js'
import type { PrintLanguage } from './print-words.js'

export type PrintContextOptions = {
  lang?: PrintLanguage
  /** The site's own origin, e.g. `https://shaheen.example`; empty means no code. */
  baseUrl?: string
}

/**
 * The company in the band, and the square that carries the address of the page
 * which proves the sheet.
 *
 * The address is built from the origin the request came in on rather than from a
 * configured hostname: the phone that scans the paper is on the same site as the
 * browser that printed it, and a hard-coded host would be wrong the first time
 * the warehouse moves to another domain.
 */
export async function printContext(
  kind: PrintKind,
  reference: string,
  options: PrintContextOptions = {},
  company?: CompanyIdentity,
): Promise<PaperContext> {
  const owner = company ?? (await loadCompany())
  const base = (options.baseUrl ?? '').replace(/\/+$/, '')
  return {
    lang: options.lang,
    company: owner,
    qr:
      base === ''
        ? undefined
        : {
            svg: qrSvg(`${base}/api/v1${verifyPath(kind, reference)}`),
            caption: qrCaption(options.lang),
          },
  }
}
