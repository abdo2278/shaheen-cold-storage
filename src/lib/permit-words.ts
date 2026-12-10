/**
 * The words a permit prints for a movement's direction and a permit's state.
 *
 * The database stores `inflow`, `outflow`, `return`, `adjustment` and the permit
 * states in English, because that is what the ledger and the API speak. The
 * paper is Arabic, and the workbook the owner already keeps calls these وارد,
 * صادر, مرتجع, تسوية. Both permit documents read the labels from here, so the
 * movement permit and the permit sheet can never name the same movement two
 * different ways.
 */

/** A movement's direction, in the workbook's words. */
export const DIRECTION_LABEL: Record<string, string> = {
  inflow: 'وارد',
  outflow: 'صادر',
  return: 'مرتجع',
  adjustment: 'تسوية',
  reversal: 'عكس قيد',
}

/** The same directions in English, for the English print. */
export const DIRECTION_LABEL_EN: Record<string, string> = {
  inflow: 'In',
  outflow: 'Out',
  return: 'Return',
  adjustment: 'Adjustment',
  reversal: 'Reversal',
}

/** A permit's state, in the words the counter uses. */
export const STATUS_LABEL: Record<string, string> = {
  draft: 'مسودة',
  pending: 'بانتظار الاعتماد',
  approved: 'معتمد',
  rejected: 'مرفوض',
  conflict: 'متعارض',
}

/** The same states in English. */
export const STATUS_LABEL_EN: Record<string, string> = {
  draft: 'Draft',
  pending: 'Awaiting approval',
  approved: 'Approved',
  rejected: 'Rejected',
  conflict: 'In conflict',
}

/** The direction in the page's language; unknown prints as it was stored. */
export function directionLabel(direction: string | null, language?: string): string {
  if (direction === null) return ''
  const table = language === 'en' ? DIRECTION_LABEL_EN : DIRECTION_LABEL
  return table[direction] ?? direction
}

/** The state in the page's language; unknown prints as it was stored. */
export function statusLabel(status: string, language?: string): string {
  const table = language === 'en' ? STATUS_LABEL_EN : STATUS_LABEL
  return table[status] ?? status
}
