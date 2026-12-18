/**
 * The app's addresses.
 *
 * Every screen has a URL, and a screen that shows one record carries its id:
 * `?tab=permits`, `?tab=permits&id=<uuid>`, `?tab=item&id=<uuid>`. This is the
 * whole router: the History API and two pure functions. There is no dependency
 * to keep in step with React, and no hash, so the URLs the office already
 * bookmarks (`?tab=…`) keep working exactly as they did.
 *
 * A URL is edited in place rather than rebuilt, because the app already reads
 * other parameters from it (`?mock=1`, `?lang=`, `?role=`, `?demo=1`): a route
 * change must not drop them.
 */
import type { Tab } from './nav'

/** Every screen the shell knows, in the order nav.ts lists them. */
export const TAB_IDS: Tab[] = [
  'home',
  'dispatch',
  'outbox',
  'approvals',
  'overview',
  'queue',
  'reports',
  'audit',
  'viewer',
  'chambers',
  'items',
  'item',
  'permits',
  'batches',
  'import',
  'movements',
  'users',
  'counts',
  'backups',
  'settings',
  'destinations',
  'account',
  'gallery',
]

const KNOWN: ReadonlySet<string> = new Set<string>(TAB_IDS)

/** Where the app is: one screen, and the record it is showing if it shows one. */
export interface Route {
  tab: Tab
  id: string | null
}

export function isTab(value: unknown): value is Tab {
  return typeof value === 'string' && KNOWN.has(value)
}

/**
 * The route a query string describes. A tab this build does not know, or no tab
 * at all, is Home: a stale bookmark must land somewhere rather than nowhere.
 */
export function parseRoute(search: string): Route {
  const params = new URLSearchParams(search)
  const asked = params.get('tab')
  const id = params.get('id')
  return {
    tab: isTab(asked) ? asked : 'home',
    id: id === null || id === '' ? null : id,
  }
}

/** The same query string with the route written into it, everything else kept. */
export function withRoute(search: string, route: Route): string {
  const params = new URLSearchParams(search)
  params.set('tab', route.tab)
  if (route.id === null || route.id === '') params.delete('id')
  else params.set('id', route.id)
  return params.toString()
}

/**
 * The same query string with some parameters set or removed: the filters and the
 * page of a list, which are replaced in the history rather than pushed, so
 * paging through a table does not fill the phone's back stack.
 */
export function withQuery(search: string, patch: Record<string, string | number | null | undefined>): string {
  const params = new URLSearchParams(search)
  for (const [key, value] of Object.entries(patch)) {
    if (value === null || value === undefined || value === '') params.delete(key)
    else params.set(key, String(value))
  }
  return params.toString()
}

/** A full URL for a route, keeping the parameters already in the address. */
export function routeUrl(search: string, route: Route): string {
  return `?${withRoute(search, route)}`
}

export function sameRoute(left: Route, right: Route): boolean {
  return left.tab === right.tab && left.id === right.id
}

/** A stable key for a route, for remembering things per screen and record. */
export function routeKey(route: Route): string {
  return route.id === null ? route.tab : `${route.tab}:${route.id}`
}

/** The list a detail screen belongs to, so closing a record lands on its list. */
export function listTabFor(tab: Tab): Tab {
  return tab === 'item' ? 'items' : tab
}
