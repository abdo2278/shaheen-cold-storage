/**
 * What a list is showing, kept in the address and remembered per screen.
 *
 * A desk user narrows the movements to one chamber, sorts by date, walks to page
 * four, opens a permit to look at it and comes back: the list should still be
 * where it was. So the filters, the sort and the page live in the query string,
 * written with `replaceState` rather than `pushState` so the back button still
 * walks screens and not every keystroke in a filter box.
 *
 * Opened with nothing in the address, a list falls back to what it showed last
 * time, which is what a person means by "the list". Only the keys the list
 * declares are read back, so an old address or an old memory cannot inject a
 * filter the screen does not understand.
 */

export type SortDirection = 'asc' | 'desc'

export type SortState = {
  /** The column, as the table names it. */
  key: string
  direction: SortDirection
}

export type ListState = {
  /** Only the filters with a value: an empty filter is not a filter. */
  filters: Record<string, string>
  sort: SortState | null
  /** 1-based, and 1 when the address says nothing sensible. */
  page: number
}

/** What one screen's list understands. */
export type ListSpec = {
  filters: readonly string[]
  sortable: readonly string[]
}

export const EMPTY_LIST_STATE: ListState = { filters: {}, sort: null, page: 1 }

/** The query-string names this module owns. */
export const PAGE_KEY = 'page'
export const SORT_KEY = 'sort'

/** `sort=date:desc` — the column and the direction in one value. */
function readSort(value: string | null, spec: ListSpec): SortState | null {
  if (value === null || value === '') return null
  const [key, direction] = value.split(':')
  if (!spec.sortable.includes(key)) return null
  return { key, direction: direction === 'asc' ? 'asc' : 'desc' }
}

function writeSort(sort: SortState | null): string | null {
  if (sort === null) return null
  return `${sort.key}:${sort.direction}`
}

function readPage(value: string | null): number {
  if (value === null) return 1
  const page = Number(value)
  if (!Number.isFinite(page) || page < 1) return 1
  return Math.floor(page)
}

/** The list state an address describes, with everything else dropped. */
export function readListState(search: string, spec: ListSpec): ListState {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  const filters: Record<string, string> = {}
  for (const name of spec.filters) {
    const value = params.get(name)
    if (value !== null && value.trim() !== '') filters[name] = value
  }
  return { filters, sort: readSort(params.get(SORT_KEY), spec), page: readPage(params.get(PAGE_KEY)) }
}

/**
 * The address with this list's state written into it, and everything else kept.
 *
 * `?mock=1`, `?lang=` and `?role=` belong to the session and the QA walk, and a
 * filter change must not drop them.
 */
export function withListState(search: string, state: ListState, spec: ListSpec): string {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  for (const name of spec.filters) params.delete(name)
  params.delete(SORT_KEY)
  params.delete(PAGE_KEY)
  for (const [name, value] of Object.entries(state.filters)) {
    if (spec.filters.includes(name) && value !== '') params.set(name, value)
  }
  const sort = writeSort(state.sort)
  if (sort !== null) params.set(SORT_KEY, sort)
  if (state.page > 1) params.set(PAGE_KEY, String(state.page))
  const text = params.toString()
  return text === '' ? '' : `?${text}`
}

/** True when the list is showing everything, on the first page, unsorted. */
export function isEmptyListState(state: ListState): boolean {
  return Object.keys(state.filters).length === 0 && state.sort === null && state.page === 1
}

/** The small part of `localStorage` this module needs, so a test can pass its own. */
export interface ListMemory {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

const MEMORY_PREFIX = 'shaheen.list.'

function browserMemory(): ListMemory | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    // A browser with storage off keeps the list for this visit only.
    return null
  }
}

/** Remembers what this screen's list was showing, for the next time it opens. */
export function rememberListState(screen: string, state: ListState, memory: ListMemory | null = browserMemory()): void {
  if (memory === null) return
  try {
    if (isEmptyListState(state)) memory.setItem(`${MEMORY_PREFIX}${screen}`, '')
    else memory.setItem(`${MEMORY_PREFIX}${screen}`, JSON.stringify(state))
  } catch {
    // Out of quota, or storage turned off between the two calls.
  }
}

/**
 * What this screen's list was showing last time, or null when it was showing
 * everything (which needs no memory) or there is no memory.
 */
export function recallListState(
  screen: string,
  spec: ListSpec,
  memory: ListMemory | null = browserMemory(),
): ListState | null {
  if (memory === null) return null
  let raw: string | null = null
  try {
    raw = memory.getItem(`${MEMORY_PREFIX}${screen}`)
  } catch {
    return null
  }
  if (raw === null || raw === '') return null
  try {
    const parsed = JSON.parse(raw) as { filters?: unknown; sort?: unknown; page?: unknown }
    const filters: Record<string, string> = {}
    if (parsed.filters !== null && typeof parsed.filters === 'object') {
      for (const [name, value] of Object.entries(parsed.filters as Record<string, unknown>)) {
        if (spec.filters.includes(name) && typeof value === 'string' && value !== '') filters[name] = value
      }
    }
    const sort =
      parsed.sort !== null && typeof parsed.sort === 'object'
        ? readSort(
            `${(parsed.sort as SortState).key}:${(parsed.sort as SortState).direction}`,
            spec,
          )
        : null
    const page = typeof parsed.page === 'number' ? readPage(String(parsed.page)) : 1
    const state: ListState = { filters, sort, page }
    return isEmptyListState(state) ? null : state
  } catch {
    return null
  }
}

/**
 * The state a list opens with: the address when it says something, otherwise
 * what it showed last time, otherwise everything on the first page.
 */
export function openingListState(screen: string, search: string, spec: ListSpec, memory?: ListMemory | null): ListState {
  const fromAddress = readListState(search, spec)
  if (!isEmptyListState(fromAddress)) return fromAddress
  return recallListState(screen, spec, memory === undefined ? browserMemory() : memory) ?? EMPTY_LIST_STATE
}
