/**
 * The permit's own vocabulary: the three directions, the five states, and the
 * readers the header and the register share. No React and no requests here.
 */
import type { useTranslation } from 'react-i18next'
import { formatDate } from '../ui'
import type { PermitDirection, PermitRecord } from '../api'

export const DIRECTIONS: PermitDirection[] = ['outflow', 'inflow', 'return']
/** The states a permit can be in, in the order the register reads them. */
export const PERMIT_STATUSES = ['draft', 'pending', 'approved', 'rejected', 'conflict'] as const

type T = ReturnType<typeof useTranslation>['t']

export function todayIso(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

export function statusTone(status: string) {
  if (status === 'approved') return 'ok' as const
  if (status === 'rejected' || status === 'conflict') return 'bad' as const
  if (status === 'pending') return 'warn' as const
  return 'neutral' as const
}

/**
 * A permit has one date. The owner's rule (2026-12-09): the date on the paper is
 * the permit's own date, so the card shows that and never a range derived from
 * the lines. A line still keeps its own date in the ledger, because a movement
 * takes the storekeeper's recorded day, but that is not what the permit says.
 */
export function permitDateLabel(permit: PermitRecord): string {
  return permit.permitDate === null ? '—' : formatDate(permit.permitDate)
}

/* A permit is cancelled when every line of it was undone. There is no status
   for that: the ledger holds it, so the page reads it from the numbers the
   server counted. */
export function isReversed(permit: PermitRecord): boolean {
  return permit.lineCount > 0 && (permit.reversedLines ?? 0) >= permit.lineCount
}

export function directionLabel(t: T, permit: PermitRecord): string {
  const directions = permit.directions.length > 0 ? permit.directions : permit.direction === null ? [] : [permit.direction]
  if (directions.length === 0) return '—'
  return directions.map((value) => t(`permits.direction.${value}`, { defaultValue: value })).join(' + ')
}
