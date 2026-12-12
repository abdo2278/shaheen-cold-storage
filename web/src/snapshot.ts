/**
 * The last stock the dispatch screen read, kept on the device.
 *
 * The queue's own words promise that a dispatch recorded without a network shows
 * up in الانتظار, and a cold store is exactly where the network drops. That
 * promise was empty: the item and batch lists were fetched live, so with no
 * network the screen showed an empty list that looked like an empty store
 * (owner, 2026-12-12).
 *
 * So the last successful read is kept, with the time it was read. A dispatch may
 * be recorded against it, and the screen says how old the numbers are. A snapshot
 * that went stale is caught where staleness has always been caught: the server's
 * conflict answer, which is what the conflict screen is for. This file does not
 * reconcile anything.
 */
import type { BatchRecord } from './api'

const KEY = 'shaheen.dispatch.snapshot.v1'

export type DispatchSnapshot = {
  /** When the numbers were read, ISO. */
  at: string
  rows: BatchRecord[]
}

export function saveDispatchSnapshot(rows: BatchRecord[], now: Date = new Date()): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ at: now.toISOString(), rows }))
  } catch {
    // A full or refused storage costs the offline copy, not the dispatch in hand.
  }
}

export function readDispatchSnapshot(): DispatchSnapshot | null {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (raw === null) return null
    const parsed = JSON.parse(raw) as Partial<DispatchSnapshot>
    if (typeof parsed.at !== 'string' || !Array.isArray(parsed.rows) || parsed.rows.length === 0) return null
    return { at: parsed.at, rows: parsed.rows as BatchRecord[] }
  } catch {
    return null
  }
}

/** "13:05" in the reader's own clock, for the line that dates the snapshot. */
export function snapshotClock(at: string): string {
  const when = new Date(at)
  if (Number.isNaN(when.getTime())) return ''
  return when.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}
