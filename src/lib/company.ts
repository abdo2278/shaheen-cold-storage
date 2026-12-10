/**
 * The company on the paper: the name, the address, the phone, the commercial
 * register and the logo.
 *
 * The owner types these once in the settings screen (plan section 7.21: settings
 * are data, never code) and every printed page carries them. Two rules this file
 * keeps:
 *
 *  1. Nothing is invented. A field the owner has not filled in is empty, and the
 *     header simply does not draw it; it never prints a placeholder address that
 *     looks like a real one.
 *  2. The logo travels inside the PDF as a data URI, exactly like the font, so a
 *     page printed in a warehouse with no internet still carries the mark.
 */
import { readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { query } from '../db/pool.js'
import { type PrintLanguage } from './print-words.js'
import { absolutePath } from './uploads.js'

export type CompanyIdentity = {
  nameAr: string
  nameEn: string
  address: string
  phone: string
  registerNo: string
  /** A `data:` URI for the logo, or null when no logo is set. */
  logoDataUri: string | null
}

/** The names of the settings keys the identity is read from, in one place. */
export const COMPANY_KEYS = {
  nameAr: 'company.nameAr',
  nameEn: 'company.nameEn',
  address: 'company.address',
  phone: 'company.phone',
  registerNo: 'company.registerNo',
  logoPath: 'company.logoPath',
} as const

/** No logo set: the page draws its own mark, which is the app's icon. */
export const NO_COMPANY: CompanyIdentity = {
  nameAr: 'ثلاجة الإسلامية 1',
  nameEn: 'shaheen group',
  address: '',
  phone: '',
  registerNo: '',
  logoDataUri: null,
}

/** The mime type of a stored logo, from the extension the upload gave it. */
function logoMimeType(path: string): string | undefined {
  switch (extname(path).toLowerCase()) {
    case '.png':
      return 'image/png'
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.webp':
      return 'image/webp'
    default:
      return undefined
  }
}

/**
 * Turns the settings rows into the identity the paper needs.
 *
 * Kept separate from the database read so a test can check the mapping without a
 * server, and so the logo read (which touches the disk) is the only part that
 * can fail on a missing file.
 */
export function companyFromSettings(
  values: Partial<Record<keyof typeof COMPANY_KEYS, string>>,
): Omit<CompanyIdentity, 'logoDataUri'> {
  return {
    nameAr: values.nameAr?.trim() || NO_COMPANY.nameAr,
    nameEn: values.nameEn?.trim() || NO_COMPANY.nameEn,
    address: values.address?.trim() ?? '',
    phone: values.phone?.trim() ?? '',
    registerNo: values.registerNo?.trim() ?? '',
  }
}

/** The logo as a data URI, or null when it is unset or unreadable. */
export function logoDataUri(relativePath: string): string | null {
  if (relativePath === '') return null
  const mimeType = logoMimeType(relativePath)
  if (mimeType === undefined) return null
  try {
    const bytes = readFileSync(absolutePath(relativePath))
    if (bytes.length === 0) return null
    return `data:${mimeType};base64,${bytes.toString('base64')}`
  } catch {
    // A logo file that has been moved or deleted must not stop a permit being
    // printed at the counter: the page falls back to the drawn mark.
    console.warn(`[company] the logo at ${relativePath} could not be read`)
    return null
  }
}

/** Reads the identity from the settings table and the logo from disk. */
export async function loadCompany(): Promise<CompanyIdentity> {
  const rows = await query<{ key: string; value: unknown }>(
    `SELECT key, value_json AS value FROM settings WHERE key LIKE 'company.%'`,
  )
  const byKey = new Map(rows.map((row) => [row.key, typeof row.value === 'string' ? row.value : '']))
  const identity = companyFromSettings({
    nameAr: byKey.get(COMPANY_KEYS.nameAr),
    nameEn: byKey.get(COMPANY_KEYS.nameEn),
    address: byKey.get(COMPANY_KEYS.address),
    phone: byKey.get(COMPANY_KEYS.phone),
    registerNo: byKey.get(COMPANY_KEYS.registerNo),
  })
  return { ...identity, logoDataUri: logoDataUri(byKey.get(COMPANY_KEYS.logoPath) ?? '') }
}

/** The name in the page's own language. */
export function companyName(company: CompanyIdentity, language: PrintLanguage | undefined): string {
  return language === 'en' ? company.nameEn : company.nameAr
}

/**
 * The line under the name: address, phone and register, whichever are filled in.
 *
 * An empty identity prints nothing here rather than a row of dashes: a header
 * with three dashes looks like a mistake, and a header with nothing under the
 * name looks like a name.
 */
export function companyContactLine(company: CompanyIdentity): string {
  return [company.address, company.phone, company.registerNo]
    .filter((part) => part !== '')
    .map(keepDigitsLeftToRight)
    .join(' · ')
}

/**
 * A part of the contact line that carries digits but no Arabic letter.
 *
 * The phone number is the case that matters: on the English page the whole line
 * is left to right, so "0109 871 9783" is one run of weak characters and the
 * bidi algorithm prints it "9783 871 0109" — a plausible phone number that
 * nobody can dial. U+2066/U+2069 isolate the run so its digits keep their order
 * in either direction. A part with Arabic in it is left alone: it already reads
 * correctly and an isolate would only move it.
 */
function keepDigitsLeftToRight(part: string): string {
  if (!/\d/.test(part)) return part
  if (/[\u0600-\u06FF]/.test(part)) return part
  return `\u2066${part}\u2069`
}
