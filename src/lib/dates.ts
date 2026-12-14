/**
 * Dates, in the one timezone this system runs in.
 *
 * Plan section 4.8: store UTC, display Africa/Cairo. Timestamps are stored as
 * timestamptz and travel as ISO strings with a Z. Calendar dates (a production
 * date, an effective-from date, a movement date) are plain dates with no zone at
 * all, and "today" for those means today in Cairo, not today in UTC. At 01:00 in
 * Cairo those are different days, which is exactly the bug this file prevents.
 */
const CAIRO = 'Africa/Cairo'

/** Today's date in Cairo, as YYYY-MM-DD. */
export function todayInCairo(now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD, which is the shape the API and Postgres want.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: CAIRO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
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

/** Adds whole months to a date, keeping the day of month where it exists. */
export function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number]
  const target = new Date(Date.UTC(year, month - 1 + months, day))
  return target.toISOString().slice(0, 10)
}
