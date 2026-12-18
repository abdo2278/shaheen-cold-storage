/**
 * Dates, in the one timezone this system runs in.
 *
 * Plan section 4.8: store UTC, display Africa/Cairo. Timestamps are stored as
 * timestamptz and travel as ISO strings with a Z. Calendar dates (a production
 * date, an effective-from date, a movement date) are plain dates with no zone at
 * all, and "today" for those means today in Cairo, not today in UTC. At 01:00 in
 * Cairo those are different days, which is exactly the bug this file prevents.
 *
 * This file is also the one place that decides what a date string is. Every
 * module that takes a date from a request uses the schema below, so an impossible
 * date such as 2026-02-30 is refused with a 422 in every module instead of
 * reaching PostgreSQL and coming back as a 500.
 */
import { z } from 'zod'
import { errors } from './errors.js'

const CAIRO = 'Africa/Cairo'

/**
 * One formatter for every Cairo calendar date.
 *
 * en-CA formats as YYYY-MM-DD, which is the shape the API and Postgres want.
 * The formatter is built once: it is not cheap, and every request that carries a
 * date builds one.
 */
const CAIRO_DATE_FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: CAIRO,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** Today's date in Cairo, as YYYY-MM-DD. */
export function todayInCairo(now: Date = new Date()): string {
  return CAIRO_DATE_FORMAT.format(now)
}

/**
 * The Cairo calendar date of an instant, as YYYY-MM-DD.
 *
 * The one place a timestamp becomes a business date. `recordedAtDevice` is a
 * timestamp the phone sends, and slicing its ISO string gave the *UTC* date:
 * a dispatch recorded at 00:30 in Cairo was written down as the day before.
 * This is the same conversion, done with the zone named.
 */
export function cairoDateOf(value: string | Date, path = 'date'): string {
  const instant = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(instant.getTime())) {
    throw errors.validationFailed([{ path, message: 'Expected an ISO timestamp' }])
  }
  return CAIRO_DATE_FORMAT.format(instant)
}

/**
 * "Today in Cairo" as a SQL expression, for the queries that compare a stored
 * date to today.
 *
 * CURRENT_DATE is the database session's date, and a server set to UTC is a day
 * behind Cairo between midnight and 2am. Naming the zone in the statement makes
 * the answer the same whatever the server's clock is set to.
 */
export const CAIRO_TODAY_SQL = "(now() AT TIME ZONE 'Africa/Cairo')::date"

/** True for a real calendar date written as YYYY-MM-DD (2026-02-30 is false). */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return false
  // Round trip catches 2026-02-30, which Date would happily roll over to March.
  return parsed.toISOString().slice(0, 10) === value
}

/**
 * The one date shape every module takes from a request.
 *
 * The shape alone is not enough: 2026-02-30 is shaped like a date and is not
 * one. So the check is isIsoDate(), and the message says what was expected.
 */
export const isoDateSchema = z.string().refine(isIsoDate, {
  message: 'Expected a real calendar date as YYYY-MM-DD',
})

/**
 * The oldest day a movement may carry.
 *
 * The ledger starts with the system; a movement dated before the year 2000 is
 * a typing mistake, not a history. It is refused rather than stored.
 */
export const EARLIEST_MOVEMENT_DATE = '2000-01-01'

/** The batch a movement is checked against: only its production date matters. */
export type MovementDateBatch = { productionDate: string }

/**
 * The rules a movement date has to obey, in one place.
 *
 *   - not later than today in Cairo (the server's own clock, not UTC's);
 *   - not earlier than 2000-01-01;
 *   - not earlier than the production date of the batch it belongs to: goods
 *     cannot leave before they were made.
 *
 * Every one of them is a 422 VALIDATION_FAILED with the path 'movementDate', so
 * the phone can put the message under the field it belongs to.
 */
export function assertMovementDate(date: string, batch?: MovementDateBatch | null): void {
  const today = todayInCairo()

  if (date > today) {
    throw errors.validationFailed([
      { path: 'movementDate', message: 'A movement cannot be dated in the future' },
    ])
  }

  if (date < EARLIEST_MOVEMENT_DATE) {
    throw errors.validationFailed([
      { path: 'movementDate', message: `A movement cannot be dated before ${EARLIEST_MOVEMENT_DATE}` },
    ])
  }

  if (batch?.productionDate !== undefined && date < batch.productionDate) {
    throw errors.validationFailed([
      {
        path: 'movementDate',
        message: `A movement cannot be dated before the batch was produced (${batch.productionDate})`,
      },
    ])
  }
}

/**
 * A device clock that is more than a day ahead of the server is not a clock.
 *
 * The phone records when the dispatch happened; a phone whose clock is wrong
 * (or malicious) would otherwise write a movement into the future, or a permit
 * into the wrong day. One day of slack covers a timezone the phone did not know
 * about; more than that is refused with a 422.
 */
export function assertNotFarFuture(timestamp: string, path = 'recordedAtDevice', now: Date = new Date()): void {
  const instant = new Date(timestamp)
  if (Number.isNaN(instant.getTime())) {
    throw errors.validationFailed([{ path, message: 'Expected an ISO timestamp' }])
  }
  const aheadMs = instant.getTime() - now.getTime()
  if (aheadMs > 24 * 60 * 60 * 1000) {
    throw errors.validationFailed([
      { path, message: 'The device clock is more than a day ahead of the server' },
    ])
  }
}

/** Adds whole months to a date, keeping the day of month where it exists. */
export function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number]
  const target = new Date(Date.UTC(year, month - 1 + months, day))
  return target.toISOString().slice(0, 10)
}
