/**
 * Helpers the phone screens share: the outbox's refusal wording, the payload
 * line and carton totals, and the screenshot affordances (?fail= / ?slow=).
 *
 * They lived in App.tsx when the three phone screens were one file; the shell
 * no longer needs them, and the screens do.
 */
import type { OutboxItem } from '../outbox'

/** Day, month and time of day for a queued dispatch, pinned left-to-right. */
export function formatStamp(iso: string): string {
  const when = new Date(iso)
  if (Number.isNaN(when.getTime())) return iso
  const day = String(when.getDate()).padStart(2, '0')
  const month = String(when.getMonth() + 1).padStart(2, '0')
  const hh = String(when.getHours()).padStart(2, '0')
  const mm = String(when.getMinutes()).padStart(2, '0')
  return `\u2066${day}-${month} ${hh}:${mm}\u2069`
}

/** Screenshot affordances, in the same spirit as demo.ts and the ?tab= switch:
 *  the running app never sets these. They exist so the loading and error states
 *  can be photographed without a slow network or a stopped server. */
export function asShot<T>(value: T): Promise<T> {
  const query = new URLSearchParams(window.location.search)
  if (query.has('fail')) return Promise.reject(new Error('screenshot: forced failure'))
  if (query.has('slow')) return new Promise<T>(() => undefined)
  return Promise.resolve(value)
}

/** The words the outbox shows for a dispatch the server refused. */
export function refusalText(
  item: OutboxItem,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  if (item.lastCode !== undefined) {
    const known = t(`err.${item.lastCode}`, { defaultValue: '' })
    if (known !== '') return known
  }
  return t('err.generic')
}

/**
 * What a queued dispatch holds, in the two numbers the storekeeper thinks in.
 * The payload carries one entry per line and no top-level qty, so reading
 * `payload.qty` put "undefined" on this card for every multi-line dispatch.
 */
export function payloadTotals(payload: Record<string, unknown>): { qty: number; lines: number } {
  const lines = Array.isArray(payload.lines) ? (payload.lines as Array<{ qty?: unknown }>) : []
  if (lines.length > 0) {
    return {
      qty: lines.reduce((sum, line) => sum + Number(line.qty ?? 0), 0),
      lines: lines.length,
    }
  }
  return { qty: Number(payload.qty ?? 0), lines: 1 }
}
