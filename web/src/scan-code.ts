/**
 * Reading a scanned code.
 *
 * The camera gives back whatever the label holds: an item code (CHK-01), the
 * same code in small letters, or the supplier's own number. The first two are
 * the app's to answer; the third is not, and saying so plainly is better than a
 * search that finds nothing for a reason the person cannot see.
 */

/** A code as the app stores it: no spaces, upper case. */
export function normaliseCode(raw: string): string {
  return raw.trim().replace(/\s+/g, '').toUpperCase()
}

/**
 * A supplier's barcode: eight to fourteen digits, nothing else. The app has no
 * table of these, so it is told apart from an unknown item code on purpose.
 */
export function isSupplierBarcode(raw: string): boolean {
  return /^\d{8,14}$/.test(normaliseCode(raw))
}

/** The one row whose code is exactly this, or nothing. */
export function pickByCode<T extends { code: string }>(rows: readonly T[], raw: string): T | null {
  const want = normaliseCode(raw)
  if (want === '') return null
  return rows.find((row) => normaliseCode(row.code) === want) ?? null
}
