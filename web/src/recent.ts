/**
 * What was used lately: the screens, and the records opened on them.
 *
 * A desk user goes back to the same permit, the same batch, the same two
 * screens all morning. The command palette and the side navigation both want
 * that list, so it lives here rather than in either of them: newest first, no
 * duplicates, short enough to stay a shortcut and not a history.
 *
 * The store is a small cache in front of `localStorage`, with listeners, so a
 * screen that records a visit makes the navigation redraw without a reload.
 */
import type { Tab } from './nav'

export type RecentRecord = {
  /** The screen that shows it. */
  tab: Tab
  /** The record's own id, as the route carries it. */
  id: string
  /** What to call it in a list: a permit number, an item name. */
  label: string
  /** When it was last opened, so the newest can be first. */
  at: number
}

const RECORDS_KEY = 'shaheen.recent.records'
const SCREENS_KEY = 'shaheen.recent.screens'
const MAX_RECORDS = 8
const MAX_SCREENS = 3

type Memory = Pick<Storage, 'getItem' | 'setItem'>

function storage(): Memory | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

function read<T>(key: string, fallback: T): T {
  const memory = storage()
  if (memory === null) return fallback
  try {
    const raw = memory.getItem(key)
    if (raw === null || raw === '') return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown): void {
  const memory = storage()
  if (memory === null) return
  try {
    memory.setItem(key, JSON.stringify(value))
  } catch {
    // Out of quota, or storage turned off: the list is a convenience.
  }
}

const listeners = new Set<() => void>()

export function subscribeRecent(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function announce(): void {
  for (const listener of listeners) listener()
}

/** The records opened lately, newest first. */
export function readRecentRecords(): RecentRecord[] {
  const rows = read<RecentRecord[]>(RECORDS_KEY, [])
  if (!Array.isArray(rows)) return []
  return rows
    .filter(
      (row): row is RecentRecord =>
        row !== null &&
        typeof row === 'object' &&
        typeof row.id === 'string' &&
        typeof row.label === 'string' &&
        typeof row.tab === 'string' &&
        typeof row.at === 'number',
    )
    .slice(0, MAX_RECORDS)
}

/** Records a record as just opened, moving it to the front. */
export function rememberRecord(record: { tab: Tab; id: string; label: string }): void {
  const rest = readRecentRecords().filter((row) => !(row.tab === record.tab && row.id === record.id))
  const next = [{ ...record, at: Date.now() }, ...rest].slice(0, MAX_RECORDS)
  write(RECORDS_KEY, next)
  announce()
}

/** The screens used lately, newest first. */
export function readRecentScreens(): Tab[] {
  const rows = read<Tab[]>(SCREENS_KEY, [])
  if (!Array.isArray(rows)) return []
  return rows.filter((row): row is Tab => typeof row === 'string').slice(0, MAX_SCREENS)
}

/** Records a screen as just opened. Home is not a place anyone returns to. */
export function rememberScreen(tab: Tab): void {
  if (tab === 'home') return
  const rest = readRecentScreens().filter((row) => row !== tab)
  write(SCREENS_KEY, [tab, ...rest].slice(0, MAX_SCREENS))
  announce()
}
