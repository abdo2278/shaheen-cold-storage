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

/** A permit's state, in the words the counter uses. */
export const STATUS_LABEL: Record<string, string> = {
  draft: 'مسودة',
  pending: 'بانتظار الاعتماد',
  approved: 'معتمد',
  rejected: 'مرفوض',
  conflict: 'متعارض',
}

/** The direction in Arabic; an unknown direction prints as it was stored. */
export function directionLabel(direction: string | null): string {
  if (direction === null) return ''
  return DIRECTION_LABEL[direction] ?? direction
}

/** The state in Arabic; an unknown state prints as it was stored. */
export function statusLabel(status: string): string {
  return STATUS_LABEL[status] ?? status
}
