/**
 * One spelling for رقم الإذن, the same rule the server applies.
 *
 * The number is copied off paper by hand: it arrives with a space in the middle
 * or with Arabic-Indic digits (١٢٣) from a keyboard set to Arabic, and the same
 * permit then looked like two different permits (owner, 2026-12-14). Trimmed,
 * spaces removed, digits folded to ASCII, capped at the server's limit.
 */
const ARABIC_INDIC = /[\u0660-\u0669]/g
const EXTENDED_ARABIC_INDIC = /[\u06F0-\u06F9]/g

export const PERMIT_NO_MAX = 40

export function normalizePermitNo(value: string): string {
  return value
    .replace(ARABIC_INDIC, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(EXTENDED_ARABIC_INDIC, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/\s+/g, '')
    .trim()
    .slice(0, PERMIT_NO_MAX)
}
