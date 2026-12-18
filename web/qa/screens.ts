/**
 * The screens the visual and accessibility suite walks.
 *
 * The list mirrors two files that own the truth: the `Tab` union in
 * web/src/nav.ts and the capability each screen requires in web/src/App.tsx
 * (NAV_ENTRIES). The `Record<Tab, ScreenSpec>` below makes the mirror
 * exhaustive: adding a tab to nav.ts without adding it here is a type error.
 *
 * Which role may open a screen is the server's matrix (src/lib/capabilities.ts),
 * copied in CAPABILITY_ROLES. A screen with no capability (Home, the account
 * screen) is offered to everyone.
 */
import type { Tab } from '../src/nav'

export type Role = 'admin' | 'storekeeper' | 'viewer'

export const ROLES: Role[] = ['admin', 'storekeeper', 'viewer']

export const VIEWPORTS = [
  { id: '360x740', width: 360, height: 740 },
  { id: '768x1024', width: 768, height: 1024 },
  { id: '1366x800', width: 1366, height: 800 },
] as const

export const LANGS = ['ar', 'en'] as const
export const SKINS = ['light', 'dark'] as const

export type Viewport = (typeof VIEWPORTS)[number]
export type Lang = (typeof LANGS)[number]
export type Skin = (typeof SKINS)[number]

/** Capability → the roles that hold it, from src/lib/capabilities.ts. */
const CAPABILITY_ROLES: Record<string, Role[]> = {
  'masterdata.read': ['admin', 'storekeeper', 'viewer'],
  'masterdata.manage': ['admin'],
  'batch.create': ['admin', 'storekeeper'],
  'users.read': ['admin'],
  'settings.read': ['admin'],
  'audit.read': ['admin'],
  'movement.create': ['admin'],
  'submission.create': ['admin', 'storekeeper'],
  'approval.decide': ['admin'],
  'adjustment.post': ['admin'],
  'movement.reverse': ['admin'],
  'count.post': ['admin', 'storekeeper'],
  'destination.manage': ['admin'],
  'import.run': ['admin'],
  'backup.read': ['admin'],
}

export interface ScreenSpec {
  tab: Tab
  /** The capability the shell asks for before it offers the screen, or null. */
  capability: string | null
}

/**
 * Every screen, in the order nav.ts lists them. The detail screens (`item`,
 * `queue`) have no nav entry of their own; they are reachable from the list or
 * the desk twin, exactly as App.tsx decides.
 */
export const SCREENS: Record<Tab, ScreenSpec> = {
  home: { tab: 'home', capability: null },
  dispatch: { tab: 'dispatch', capability: 'submission.create' },
  outbox: { tab: 'outbox', capability: 'submission.create' },
  approvals: { tab: 'approvals', capability: 'approval.decide' },
  overview: { tab: 'overview', capability: 'masterdata.read' },
  queue: { tab: 'queue', capability: 'approval.decide' },
  reports: { tab: 'reports', capability: 'masterdata.read' },
  audit: { tab: 'audit', capability: 'audit.read' },
  viewer: { tab: 'viewer', capability: 'masterdata.read' },
  chambers: { tab: 'chambers', capability: 'masterdata.read' },
  items: { tab: 'items', capability: 'masterdata.read' },
  item: { tab: 'item', capability: 'masterdata.read' },
  permits: { tab: 'permits', capability: 'masterdata.read' },
  batches: { tab: 'batches', capability: 'masterdata.read' },
  import: { tab: 'import', capability: 'import.run' },
  movements: { tab: 'movements', capability: 'movement.create' },
  users: { tab: 'users', capability: 'users.read' },
  counts: { tab: 'counts', capability: 'count.post' },
  backups: { tab: 'backups', capability: 'backup.read' },
  settings: { tab: 'settings', capability: 'settings.read' },
  destinations: { tab: 'destinations', capability: 'destination.manage' },
  account: { tab: 'account', capability: null },
  // Hidden from the navigation: the component library's gallery, mock sessions only.
  gallery: { tab: 'gallery', capability: 'settings.read' },
}

/** The screens one role is offered, in nav order. */
export function screensFor(role: Role): ScreenSpec[] {
  return Object.values(SCREENS).filter(
    (screen) =>
      screen.capability === null || (CAPABILITY_ROLES[screen.capability] ?? []).includes(role),
  )
}

/**
 * The reports screen draws one report at a time, behind a picker. A walk that
 * only opened the default one verified a sixth of the screen, so the suite opens
 * each section in turn: these ids are the six in `web/src/Reports/types.ts`, in
 * the order the picker offers them.
 */
export const REPORT_SECTIONS = ['stock', 'daily', 'movements', 'keeper', 'expiry', 'slow'] as const
export type ReportSection = (typeof REPORT_SECTIONS)[number]

/**
 * Which part of a screen a walk opens, for the screens that have more than one.
 *
 * - reports: one walk per report, because the picker hides five of the six.
 * - dispatch: the item step, and the form step behind `?batch=1`, because the
 *   batch, quantity, lines and header cards only exist once a batch is chosen.
 */
export function variantsFor(tab: string): Array<string | null> {
  if (tab === 'reports') return [...REPORT_SECTIONS]
  // The first walk keeps the plain screen label, so a finding recorded against
  // `dispatch` stays the same finding and does not look new under a new name.
  if (tab === 'dispatch') return [null, 'batch']
  return [null]
}

/**
 * `web/qa/screenshots/<screen>-<viewport>-<lang>-<skin>.png`, with the role in
 * front for the two roles that are not the admin: a storekeeper's Home and an
 * admin's Home are different screens and must not overwrite each other.
 */
export function screenshotName(
  role: Role,
  screen: string,
  viewport: string,
  lang: string,
  skin: string,
): string {
  const prefix = role === 'admin' ? '' : `${role}-`
  return `${prefix}${screen}-${viewport}-${lang}-${skin}.png`
}
