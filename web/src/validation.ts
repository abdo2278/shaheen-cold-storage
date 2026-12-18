/**
 * What a form can refuse before the server sees it.
 *
 * The server still checks everything: this is the fast answer, in the reader's
 * language, beside the field that is wrong. Two things are worth catching here
 * because the server's own refusal costs a round trip and names a code rather
 * than a field: a date that is not a real day (2026-02-30 passes every naive
 * pattern), and a quantity with more than three decimals, which the ledger
 * cannot hold.
 *
 * The functions are pure and take and return strings, so they are tested without
 * a DOM. They return an issue code, not a sentence: the screen owns the words.
 */
import { toLatinDigits } from './ui/digits'

export type DateIssue = 'missing' | 'invalid'
export type QuantityIssue = 'missing' | 'notNumber' | 'tooManyDecimals' | 'zero' | 'negative'

/** A calendar date written YYYY-MM-DD, and a day that exists in that month. */
export function isCalendarDate(value: string): boolean {
  const text = toLatinDigits(value).trim()
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (match === null) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1) return false
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return day <= daysInMonth
}

export function dateIssue(value: string, options: { required?: boolean } = {}): DateIssue | null {
  const text = value.trim()
  if (text === '') return options.required === false ? null : 'missing'
  return isCalendarDate(text) ? null : 'invalid'
}

/**
 * A quantity the ledger can hold: a number with at most three decimals.
 * Arabic-Indic digits and the Arabic decimal separator are read as numbers,
 * because that is what an Arabic keyboard sends.
 */
export function quantityIssue(
  value: string,
  options: { required?: boolean; allowZero?: boolean; allowNegative?: boolean } = {},
): QuantityIssue | null {
  const text = toLatinDigits(value).replace(/[٬,\s]/g, '').trim()
  if (text === '') return options.required === false ? null : 'missing'
  if (!/^-?\d*(?:\.\d*)?$/.test(text) || text === '-' || text === '.') return 'notNumber'
  const fraction = text.split('.')[1] ?? ''
  if (fraction.length > 3) return 'tooManyDecimals'
  const number = Number(text)
  if (!Number.isFinite(number)) return 'notNumber'
  if (number < 0 && options.allowNegative !== true) return 'negative'
  if (number === 0 && options.allowZero !== true) return 'zero'
  return null
}

/** True when nothing in the map is set: the form may be sent. */
export function isValid(errors: Record<string, string | null | undefined>): boolean {
  return Object.values(errors).every((value) => value === null || value === undefined || value === '')
}

/**
 * Put the cursor where the problem is: the first control the form marked
 * `aria-invalid`, in reading order. Returns false when there is none, so a
 * caller can fall back to the summary.
 */
export function focusFirstInvalid(root: ParentNode | null = typeof document === 'undefined' ? null : document): boolean {
  if (root === null) return false
  const first = root.querySelector<HTMLElement>('[aria-invalid="true"]')
  if (first === null) return false
  first.focus()
  return true
}

/**
 * The same, after the next paint.
 *
 * A submit handler runs before React has put `aria-invalid` on the fields, so a
 * focus call in the handler finds nothing. One frame later the form is drawn and
 * the first invalid control exists.
 */
export function focusFirstInvalidSoon(
  root: () => ParentNode | null = () => (typeof document === 'undefined' ? null : document),
): void {
  if (typeof requestAnimationFrame === 'undefined') return
  requestAnimationFrame(() => {
    focusFirstInvalid(root())
  })
}

/** Focus one field by its id, which is what an error summary link does. */
export function focusField(id: string, root: ParentNode | null = typeof document === 'undefined' ? null : document): void {
  if (root === null) return
  root.querySelector<HTMLElement>(`#${id}`)?.focus()
}
