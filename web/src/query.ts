/**
 * The cache every list and detail reads through.
 *
 * Why this and not TanStack Query: the app needs four things — a cached answer
 * shown at once, a background refresh, refetch on focus and on reconnect, and a
 * precise invalidation after a write. That is about a hundred and fifty lines
 * over a `Map`, and the alternative adds a dependency, its own vocabulary and its
 * own release cycle to a repository that has deliberately kept none of the three
 * (no router, no state library). The cache is per tab and lives as long as the
 * page does: this is not an offline store, and the offline path it must not touch
 * is `outbox.ts`.
 *
 * The rules:
 *   - A key names one answer. Two screens reading the same key share one fetch.
 *   - Cached data is drawn immediately; a refresh runs underneath and is shown as
 *     `updating`, never as a skeleton over data that is already on screen.
 *   - `invalidate(prefix)` marks every key that starts with the prefix stale and
 *     refreshes the ones something is watching.
 *   - A screen that polls says so (`refetchInterval`), and polling stops while the
 *     tab is hidden: a background tab must not spend the shop's one connection.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Forbidden } from './api'
import { errorTextFor } from './error-messages'

export type QueryKey = string

interface Entry {
  data: unknown
  error: string | null
  forbidden: boolean
  /** When the data last arrived; 0 when it never did. */
  at: number
  /** A fetch is in flight for this key. */
  fetching: boolean
  fetcher: (() => Promise<unknown>) | null
  listeners: Set<() => void>
}

const cache = new Map<QueryKey, Entry>()

/** How long an answer is fresh enough to show without asking again. */
export const STALE_MS = 30_000

function entryOf(key: QueryKey): Entry {
  const existing = cache.get(key)
  if (existing !== undefined) return existing
  const created: Entry = { data: undefined, error: null, forbidden: false, at: 0, fetching: false, fetcher: null, listeners: new Set() }
  cache.set(key, created)
  return created
}

function notify(entry: Entry): void {
  for (const listener of entry.listeners) listener()
}

/** The answer in the cache, or undefined. */
export function peek<T>(key: QueryKey): T | undefined {
  return cache.get(key)?.data as T | undefined
}

/** Write an answer without asking the server: what an optimistic update needs. */
export function setQueryData<T>(key: QueryKey, data: T | ((current: T | undefined) => T)): void {
  const entry = entryOf(key)
  entry.data = typeof data === 'function' ? (data as (current: T | undefined) => T)(entry.data as T | undefined) : data
  entry.at = Date.now()
  entry.error = null
  notify(entry)
}

/**
 * Mark keys stale and refresh the ones in use.
 *
 * `prefix` matches by string prefix, so `invalidate('permits')` also reaches
 * `permits:page:2` and `permit:pm-1`. It is deliberately not a glob: a key is a
 * name, and the map of what a write touches is written down in `query-keys.ts`
 * where a test can read it.
 */
export function invalidate(prefix: QueryKey | QueryKey[]): void {
  const prefixes = Array.isArray(prefix) ? prefix : [prefix]
  for (const [key, entry] of cache) {
    if (!prefixes.some((value) => key === value || key.startsWith(`${value}:`) || key.startsWith(value))) continue
    entry.at = 0
    if (entry.listeners.size > 0 && entry.fetcher !== null) void run(key, entry)
  }
}

/**
 * A write landed: refresh every key `query-keys.ts` says it touches.
 *
 * The screens still call their own `reload()` for the row they are looking at;
 * this is what makes the *other* screens right, so the bell's count and the stock
 * figure do not wait for a manual refresh.
 */
export function afterWrite(mutation: string, keys: string[]): void {
  invalidate(keys)
}

/** Forget everything. Used by the tests, and by a sign-out. */
export function clearCache(): void {
  cache.clear()
}

/* How many fetches are in flight, so the shell can show one quiet line rather
 * than every screen drawing its own spinner. */
let inFlight = 0
const busyListeners = new Set<() => void>()

function setInFlight(delta: number): void {
  inFlight += delta
  for (const listener of busyListeners) listener()
}

/** True while any query is fetching. The shell draws a thin line for it. */
export function useIsFetching(): boolean {
  const [busy, setBusy] = useState(() => inFlight > 0)
  useEffect(() => {
    const listener = () => setBusy(inFlight > 0)
    busyListeners.add(listener)
    return () => {
      busyListeners.delete(listener)
    }
  }, [])
  return busy
}

async function run(key: QueryKey, entry: Entry): Promise<void> {
  if (entry.fetcher === null || entry.fetching) return
  entry.fetching = true
  setInFlight(1)
  notify(entry)
  try {
    const value = await entry.fetcher()
    entry.data = value
    entry.error = null
    entry.forbidden = false
    entry.at = Date.now()
  } catch (problem) {
    if (problem instanceof Forbidden) {
      entry.forbidden = true
      entry.error = null
    } else {
      // The old answer stays on screen: a refresh that failed is not a reason to
      // throw away what the person is reading.
      entry.error = errorTextFor(problem)
    }
  } finally {
    entry.fetching = false
    setInFlight(-1)
    notify(entry)
  }
}

export interface QueryOptions {
  /** Ask again every this many milliseconds, while the tab is visible. */
  refetchInterval?: number
  /** Do not ask on mount if the cached answer is younger than this. */
  staleMs?: number
}

export interface QueryState<T> {
  data: T | null
  /** No answer yet: the screen draws a skeleton. */
  loading: boolean
  /** An answer is on screen and another is on its way: a quiet indicator. */
  updating: boolean
  error: string | null
  forbidden: boolean
  /** Ask now, whatever the cache says. */
  reload: () => void
}

export function useQuery<T>(key: QueryKey, fetcher: () => Promise<T>, options: QueryOptions = {}): QueryState<T> {
  const [, force] = useState(0)
  const entry = entryOf(key)
  const fetcherRef = useRef(fetcher)
  fetcherRef.current = fetcher
  entry.fetcher = () => fetcherRef.current()
  const staleMs = options.staleMs ?? STALE_MS
  const interval = options.refetchInterval

  // Subscribe, and ask on mount when the answer is old or missing.
  useEffect(() => {
    const current = entryOf(key)
    const listener = () => force((value) => value + 1)
    current.listeners.add(listener)
    const age = Date.now() - current.at
    if (current.data === undefined || age > staleMs) void run(key, current)
    return () => {
      current.listeners.delete(listener)
    }
  }, [key, staleMs])

  // Polling: only while the tab is visible, and only for a screen that asked.
  useEffect(() => {
    if (interval === undefined || interval <= 0) return
    const tick = () => {
      if (document.visibilityState !== 'visible') return
      const current = entryOf(key)
      void run(key, current)
    }
    const timer = window.setInterval(tick, interval)
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [key, interval])

  const reload = useCallback(() => {
    const current = entryOf(key)
    current.at = 0
    void run(key, current)
  }, [key])

  const current = entryOf(key)
  return {
    data: (current.data ?? null) as T | null,
    // No answer and nothing to say about why: the screen draws its skeleton. Once
    // an answer has arrived it stays on screen through every later refresh.
    loading: current.data === undefined && current.error === null && !current.forbidden,
    updating: current.data !== undefined && current.fetching,
    error: current.error,
    forbidden: current.forbidden,
    reload,
  }
}

/**
 * A refresh when the window comes back into focus and when the network returns.
 *
 * Both are mounted once, in the shell: a phone that slept in a pocket comes back
 * with numbers that are hours old, and the first thing the storekeeper does is
 * read them.
 */
export function useRefetchOnFocus(): void {
  useEffect(() => {
    const refresh = () => {
      for (const [key, entry] of cache) {
        if (entry.listeners.size === 0 || entry.fetcher === null) continue
        void run(key, entry)
      }
    }
    const onFocus = () => refresh()
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    window.addEventListener('focus', onFocus)
    window.addEventListener('online', onFocus)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('online', onFocus)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])
}

/** For a test or a hand check: how many keys are cached right now. */
export function cacheSize(): number {
  return cache.size
}
