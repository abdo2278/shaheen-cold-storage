/**
 * The manual-movements screen's vocabulary: the four actions, the ledger's page
 * size and type tokens, the tones, and the two small formatters.
 */
export type Action = 'opening' | 'return' | 'adjustment' | 'reverse'

/** The ledger pages at 30, the same as every other list. */
export const LEDGER_PAGE = 30

/**
 * What the ledger's type filter offers. A تسوية is two things to the office, so
 * it is two choices; رصيد افتتاحي is an inflow that came from a count, and the
 * server tells it apart by the movement's source.
 */
export const TYPE_TOKENS = ['inflow', 'outflow', 'return', 'adjustmentIn', 'adjustmentOut', 'reversal', 'opening'] as const

export const TYPE_TONE: Record<string, 'ok' | 'warn' | 'bad' | 'neutral'> = {
  inflow: 'ok',
  outflow: 'neutral',
  return: 'ok',
  adjustment: 'warn',
  reversal: 'bad',
}

export interface MovementsProps {
  canCreate: boolean
  canPrint?: boolean
  canAdjust: boolean
  canReverse: boolean
  canCount: boolean
  /** Pre-filled when the action starts from a chamber's own item row. */
  preset?: { itemId?: string; itemName?: string } | null
}

/** Today in the local calendar, which is the date a paper permit carries. */
export function today(): string {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export function num(value: string | number | undefined | null): string {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) ? String(Number(parsed.toFixed(3))) : '0'
}
