/**
 * The dispatch screen's own vocabulary: the dates it reads, the quantity it
 * parses, and the three shapes it draws.
 *
 * None of this knows about React, and none of it asks the server anything.
 */
import type { BatchView } from '../../api'

/** Today in the phone's own calendar, as the date the permit carries. */
export function localToday(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

export function formatDate(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-')
  if (!year || !month || !day) return iso
  // The two hyphens are neutral characters, so inside an Arabic line the bidi
  // algorithm is free to lay the three number groups out right to left and
  // "01-11-2026" comes back as "2026-11-01" - a different date to read. The
  // isolate marks pin the whole date to left-to-right, so it reads DD-MM-YYYY on
  // both languages. U+2066 starts an isolate, U+2069 ends it.
  return `\u2066${day}-${month}-${year}\u2069`
}

/**
 * Whole days from today to an expiry date, in the phone's own calendar.
 *
 * Counted from the date strings rather than from a timestamp, so a batch that
 * expires today reads 0 whatever the hour is.
 */
export function daysTo(iso: string): number {
  const expiry = Date.parse(`${iso.slice(0, 10)}T00:00:00`)
  if (Number.isNaN(expiry)) return 0
  const today = new Date()
  const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  return Math.round((expiry - midnight) / 86_400_000)
}

/** What is left of a batch, in the same words the rest of the app uses. */
export function leftLabel(t: (key: string, opts?: Record<string, unknown>) => string, iso: string): string {
  const days = daysTo(iso)
  if (days <= 0) return t('bandValue.expired')
  return t('dispatch.daysLeft', { count: days })
}

/** The same three tones the batches screen uses, so one band looks like one thing. */
export function bandPill(band: string): string {
  if (band === 'expired' || band === 'red') return 'pill pill-off'
  if (band === 'yellow' || band === 'orange') return 'pill pill-queued'
  return 'pill pill-ok'
}

/** The plan's approval threshold; the server enforces the real one from settings. */
// Only a fallback: the real number is approval.cartonThreshold from settings,
// carried to the form on the session, so the pill and the server cannot disagree.
export const CARTON_THRESHOLD = 25

/**
 * What the queue holds for a dispatch the screen just recorded. 'sent' means the
 * item left the queue because the server took it; nothing else is a success.
 */
export type OutboxOutcome = 'sent' | 'queued' | 'failed' | 'conflict'

/** The last receiver name typed on this phone, so a repeat trip is not retyped. */
export const RECEIVER_KEY = 'shaheen.receiver'
/** The destination picked last, so the next trip to the same customer is one tap. */
export const DESTINATION_KEY = 'shaheen.destination'

/**
 * Cartons per tap. 20 is a compromise: the plan's tap budget is five taps from
 * the app opening to a recorded dispatch, and at 10 a 60-carton trip costs six.
 * The real step should be set from the per-trip counts the storekeepers record
 * in the first month.
 */
export const STEP = 20
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩'
const SEPARATORS = ['٫', ',', '.']

export function parseQty(text: string): number {
  const normalised = text.replace(/[٫,]/g, '.')
  const value = Number(normalised)
  if (!Number.isFinite(value) || value <= 0) return 0
  return Math.round(value * 1000) / 1000
}

export function sanitiseQtyInput(raw: string): string {
  let out = ''
  let seenSeparator = false
  let decimals = 0
  for (const char of raw) {
    const arabicIndex = ARABIC_DIGITS.indexOf(char)
    const digit = arabicIndex >= 0 ? String(arabicIndex) : char
    if (digit >= '0' && digit <= '9') {
      if (seenSeparator) {
        if (decimals >= 3) continue
        decimals += 1
      }
      out += digit
    } else if (!seenSeparator && SEPARATORS.includes(char)) {
      seenSeparator = true
      out += char
    }
  }
  return out
}

export function formatQty(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(3)))
}

export type StockItem = {
  itemId: string
  itemCode: string
  itemName: string
  itemNameEn: string
  qty: number
  chambers: number
}

/**
 * One line of the dispatch being written: a batch, and how much of it leaves.
 * A dispatch that takes the same item from two chambers is two lines on one
 * permit, and one decision.
 */
export type DraftLine = {
  batchId: string
  chamberName: string
  chamberNameEn: string
  qty: number
  /* What the grid shows on the row, and what F2 needs to put the line back in
     the entry row. Optional so a line built before this change still draws. */
  chamberId?: string
  itemCode?: string
  itemName?: string
  itemNameEn?: string
  expiryDate?: string
  /* The batch itself, so F2 can restore the row he is editing without asking
     the server for something the screen already has. */
  batch?: BatchView
}

export type StockChamber = {
  warehouseId: string
  warehouseCode: string
  qty: number
  batches: number
  nearest: string | null
}
