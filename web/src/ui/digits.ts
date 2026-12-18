/**
 * Digits, in the two directions the app needs.
 *
 * A storekeeper types ٢٥ on an Arabic phone keyboard and the number must reach
 * the ledger as 25; the screens show numbers in the language of the interface.
 * The conversion is a table lookup, so it is pure and testable.
 */

const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩'
const EXTENDED_ARABIC_INDIC = '۰۱۲۳۴۵۶۷۸۹'

/**
 * Latin digits from whatever the keyboard sent: Arabic-Indic (٠-٩),
 * extended Arabic-Indic (۰-۹), the Arabic decimal separator ٫ and the Arabic
 * thousands separator ٬. Anything else is left exactly as typed, so a minus
 * sign, a letter or a stray space still reaches validation and can be refused
 * with a real message instead of being silently eaten.
 */
export function toLatinDigits(value: string): string {
  let out = ''
  for (const character of value) {
    const arabic = ARABIC_INDIC.indexOf(character)
    if (arabic >= 0) {
      out += String(arabic)
      continue
    }
    const extended = EXTENDED_ARABIC_INDIC.indexOf(character)
    if (extended >= 0) {
      out += String(extended)
      continue
    }
    if (character === '٫') {
      out += '.'
      continue
    }
    if (character === '٬' || character === '٬') {
      continue
    }
    out += character
  }
  return out
}

/** A quantity as the API wants it: at most three decimals, no thousands. */
export function normaliseQuantity(value: string): string {
  const latin = toLatinDigits(value).replace(/[٬,\s]/g, '')
  const match = /^(-?)(\d*)(?:\.(\d*))?$/.exec(latin)
  if (match === null) return latin
  const sign = match[1] ?? ''
  const whole = match[2] ?? ''
  const fraction = (match[3] ?? '').slice(0, 3)
  if (whole === '' && fraction === '') return sign === '-' ? '-' : ''
  return fraction === '' ? `${sign}${whole}` : `${sign}${whole === '' ? '0' : whole}.${fraction}`
}
