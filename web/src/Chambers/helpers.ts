/**
 * The chambers screen's small vocabulary: the row shape, the carton format, today,
 * the panel's modes, and how a movement reads when it has no permit.
 */
import type { ChamberRow } from '../api'

export type Row = ChamberRow & {
  totals?: { cartons: string; items: number; batches: number; bands: Record<string, string> }
}

export function cartons(value: string | number | undefined): string {
  const number = Number(value ?? 0)
  return Number.isFinite(number) ? String(Number(number.toFixed(3))) : '0'
}

/** Today in the local calendar, which is the date a paper record carries. */
export function todayIso(): string {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export type Mode = 'detail' | 'add' | 'addItem' | 'rename' | 'stop' | 'adjust' | 'reverse'

/** The movement's own kind, in the reader's language, for the rows with no permit. */
export function movementTypeLabel(
  t: (key: string) => string,
  i18n: { exists: (key: string) => boolean },
  type: string,
): string {
  // The same entry the item detail reads (itemDetail.move.*): one word for a
  // movement type in the whole app, never the raw enum.
  const key = `itemDetail.move.${type}`
  return i18n.exists(key) ? t(key) : type
}
