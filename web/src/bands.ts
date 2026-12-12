/**
 * The expiry band, in one place, for every surface that draws a chip.
 *
 * The band itself is the server's decision: bandFor() and bandSql() in
 * src/lib/expiry.ts compare a batch's expiry date with today against the three
 * thresholds in settings (red 30, orange 60, yellow 90 days by default). The
 * client never invents a band from a date; it only picks the worst band a row
 * carries, and gives it a tone and a word.
 *
 * Why this file exists (owner, 2026-12-12): the stock table, the chamber cards
 * and the الصلاحية report each had their own idea of which band to show, and the
 * chamber cards dropped the chip entirely for an item whose only batch had
 * emptied out — a row whose nearest expiry was already in the past came out
 * blank. One function now answers for all of them.
 */
export type Band = 'expired' | 'red' | 'orange' | 'yellow' | 'ok'

/** Worst first. */
export const BAND_ORDER: Band[] = ['expired', 'red', 'orange', 'yellow', 'ok']

/**
 * The band a row is shown with.
 *
 * The worst band that still carries cartons, so the row says what needs
 * attention first. When nothing is left in the chamber, the worst band the row's
 * batches are in: a batch that expired and then emptied still reads expired,
 * which is what the expiry report says about it too. A row that has batches is
 * never blank.
 */
export function worstBand(bands: Record<string, string | number> | undefined | null): Band | null {
  if (!bands) return null
  for (const band of BAND_ORDER) {
    if (Number(bands[band] ?? 0) > 0) return band
  }
  for (const band of BAND_ORDER) {
    if (bands[band] !== undefined && bands[band] !== null) return band
  }
  return null
}

/**
 * The chip's colour. Red and expired are bad, the two middle bands are a
 * warning, ok is fine, and a row with no band at all is neutral — never blank.
 */
export function bandTone(band: string | null | undefined): 'ok' | 'warn' | 'bad' | 'neutral' {
  if (band === 'expired' || band === 'red') return 'bad'
  if (band === 'orange' || band === 'yellow') return 'warn'
  if (band === 'ok' || band === 'green') return 'ok'
  return 'neutral'
}
