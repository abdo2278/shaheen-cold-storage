/**
 * Where the app can go, and who may go there.
 *
 * The navigation is data, not markup: one entry per screen with the capability
 * the server's matrix requires, and the groups the side bar draws them in. The
 * shell reads this to draw the menu, `canOpen` reads it to refuse a screen the
 * account does not have, and `navTarget` decides whether a phone entry lands on
 * its desk twin (the approvals queue is the one screen the two layouts keep
 * apart).
 *
 * `web/qa/screens.ts` mirrors this list on purpose: the visual suite has to walk
 * every screen, and a type there makes a missing screen a compile error.
 */
import {
  ArrowLeftRight,
  BarChart3,
  Boxes,
  ClipboardCheck,
  ClipboardList,
  Database,
  FileSpreadsheet,
  FileText,
  Gauge,
  Layers,
  LayoutGrid,
  MapPin,
  Package,
  Send,
  Settings as SettingsIcon,
  Truck,
  Users as UsersIcon,
  Warehouse,
  type LucideIcon,
} from 'lucide-react'
import type { Me } from '../api'
import type { Tab } from '../nav'

/** One place to stand in the navigation: an icon, a label key, and the
 *  capability the server's matrix requires before the screen is offered.
 *  `onDesk` redirects a nav entry to the desk twin of the same work when the
 *  two layouts keep two screens for it (the approvals queue). */
export interface NavEntry {
  id: Tab
  capability: string | null
  icon: LucideIcon
  onDesk?: Tab
}

export const NAV_ENTRIES: NavEntry[] = [
  { id: 'home', capability: null, icon: LayoutGrid },
  { id: 'dispatch', capability: 'submission.create', icon: Truck },
  { id: 'outbox', capability: 'submission.create', icon: Send },
  { id: 'approvals', capability: 'approval.decide', icon: ClipboardCheck, onDesk: 'queue' },
  { id: 'viewer', capability: 'masterdata.read', icon: Boxes },
  { id: 'chambers', capability: 'masterdata.read', icon: Warehouse },
  { id: 'items', capability: 'masterdata.read', icon: Package },
  { id: 'batches', capability: 'masterdata.read', icon: Layers },
  { id: 'counts', capability: 'count.post', icon: ClipboardList },
  { id: 'permits', capability: 'masterdata.read', icon: FileText },
  { id: 'movements', capability: 'movement.create', icon: ArrowLeftRight },
  { id: 'import', capability: 'import.run', icon: FileSpreadsheet },
  { id: 'destinations', capability: 'destination.manage', icon: MapPin },
  { id: 'reports', capability: 'masterdata.read', icon: BarChart3 },
  { id: 'overview', capability: 'masterdata.read', icon: Gauge },
  { id: 'audit', capability: 'audit.read', icon: FileText },
  { id: 'users', capability: 'users.read', icon: UsersIcon },
  { id: 'backups', capability: 'backup.read', icon: Database },
  { id: 'settings', capability: 'settings.read', icon: SettingsIcon },
]

/** The five groups, in the order a newcomer should meet them. */
export const NAV_GROUPS: Array<{ id: string; label: string; tabs: Tab[] }> = [
  { id: 'daily', label: 'navGroup.daily', tabs: ['home', 'dispatch', 'outbox', 'approvals'] },
  { id: 'stock', label: 'navGroup.stock', tabs: ['viewer', 'chambers', 'items', 'batches', 'counts'] },
  { id: 'movement', label: 'navGroup.movement', tabs: ['permits', 'movements', 'import', 'destinations'] },
  { id: 'reports', label: 'navGroup.reports', tabs: ['reports', 'overview', 'audit'] },
  { id: 'admin', label: 'navGroup.admin', tabs: ['users', 'backups', 'settings'] },
]

/** The bottom bar takes the first four of these that this role may open. */
export const BOTTOM_NAV: Tab[] = ['home', 'dispatch', 'outbox', 'approvals', 'viewer', 'reports']

export function navEntry(id: Tab): NavEntry | undefined {
  return NAV_ENTRIES.find((entry) => entry.id === id)
}

export function canOpen(session: Me, id: Tab): boolean {
  const entry = navEntry(id)
  if (entry === undefined) return false
  if (entry.capability === null) return true
  return session.capabilities.includes(entry.capability)
}

/** The tab a nav entry leads to on this layout. */
export function navTarget(id: Tab, desk: boolean): Tab {
  const entry = navEntry(id)
  if (desk && entry?.onDesk !== undefined) return entry.onDesk
  return id
}
