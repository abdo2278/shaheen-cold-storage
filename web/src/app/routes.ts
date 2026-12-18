/**
 * Where the app can go, and who may go there.
 *
 * Two lists, because a newcomer and the shell need different things from them.
 *
 * `SCREEN_ENTRIES` is one row per screen: the capability the server's matrix
 * requires before it is offered, the icon, and the desk twin when the two layouts
 * keep two screens for the same work (the approvals queue). `canOpen` reads it to
 * refuse a screen the account does not have.
 *
 * `MENU` is what a person sees: thirteen places to stand, in four groups, and the
 * screens a place holds. Chambers, items, batches and stock are one place
 * (المخزون) with a strip of four tabs; so are users, backups and settings (الإدارة).
 * The screens inside keep their own addresses, so a bookmark to `?tab=items` still
 * lands on the items tab of المخزون.
 *
 * `web/qa/screens.ts` mirrors the screen list on purpose: the visual suite has to
 * walk every screen, and a type there makes a missing screen a compile error.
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
  LayoutGrid,
  Layers,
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

/** One screen: what it needs, what it looks like in a menu, where it lands on a
 *  desk. `onDesk` redirects a nav entry to the desk twin of the same work. */
export interface ScreenEntry {
  id: Tab
  capability: string | null
  icon: LucideIcon
  onDesk?: Tab
}

/** One place in the menu: a label, an icon, and the screens behind it. The first
 *  screen the role may open is where the place lands. */
export interface MenuEntry {
  id: Tab
  labelKey: string
  icon: LucideIcon
  tabs: Tab[]
}

/** A group of menu entries, with the heading a person reads. */
export interface MenuGroup {
  id: string
  label: string
  entries: Tab[]
}

/** One slot in the phone's bottom bar. */
export interface BottomEntry {
  id: Tab
  labelKey: string
}

export const SCREEN_ENTRIES: ScreenEntry[] = [
  { id: 'home', capability: null, icon: LayoutGrid },
  { id: 'dispatch', capability: 'submission.create', icon: Truck },
  { id: 'outbox', capability: 'submission.create', icon: Send },
  { id: 'approvals', capability: 'approval.decide', icon: ClipboardCheck, onDesk: 'queue' },
  { id: 'queue', capability: 'approval.decide', icon: ClipboardCheck },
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
  { id: 'audit', capability: 'audit.read', icon: FileText },
  { id: 'users', capability: 'users.read', icon: UsersIcon },
  { id: 'backups', capability: 'backup.read', icon: Database },
  { id: 'settings', capability: 'settings.read', icon: SettingsIcon },
  { id: 'item', capability: 'masterdata.read', icon: Package },
  { id: 'account', capability: null, icon: UsersIcon },
  { id: 'gallery', capability: 'settings.read', icon: Boxes },
]

/** Thirteen places to stand, in the order a newcomer should meet them. */
export const MENU: MenuEntry[] = [
  { id: 'home', labelKey: 'nav.home', icon: LayoutGrid, tabs: ['home'] },
  { id: 'dispatch', labelKey: 'nav.dispatch', icon: Truck, tabs: ['dispatch'] },
  { id: 'outbox', labelKey: 'nav.outbox', icon: Send, tabs: ['outbox'] },
  { id: 'approvals', labelKey: 'nav.approvals', icon: ClipboardCheck, tabs: ['approvals'] },
  { id: 'viewer', labelKey: 'nav.stock', icon: Warehouse, tabs: ['viewer', 'chambers', 'items', 'batches'] },
  { id: 'counts', labelKey: 'nav.counts', icon: ClipboardList, tabs: ['counts'] },
  { id: 'permits', labelKey: 'nav.permits', icon: FileText, tabs: ['permits'] },
  { id: 'movements', labelKey: 'nav.movements', icon: ArrowLeftRight, tabs: ['movements'] },
  { id: 'import', labelKey: 'nav.import', icon: FileSpreadsheet, tabs: ['import'] },
  { id: 'destinations', labelKey: 'nav.destinations', icon: MapPin, tabs: ['destinations'] },
  { id: 'reports', labelKey: 'nav.reports', icon: BarChart3, tabs: ['reports'] },
  { id: 'audit', labelKey: 'nav.audit', icon: FileText, tabs: ['audit'] },
  { id: 'users', labelKey: 'nav.admin', icon: UsersIcon, tabs: ['users', 'backups', 'settings'] },
]

/** The four groups, in the order a newcomer should meet them. */
export const NAV_GROUPS: MenuGroup[] = [
  { id: 'today', label: 'navGroup.today', entries: ['home', 'dispatch', 'outbox', 'approvals'] },
  { id: 'stock', label: 'navGroup.stock', entries: ['viewer', 'counts'] },
  { id: 'papers', label: 'navGroup.papers', entries: ['permits', 'movements', 'import', 'destinations'] },
  { id: 'office', label: 'navGroup.office', entries: ['reports', 'audit', 'users'] },
]

export function screenEntry(id: Tab): ScreenEntry | undefined {
  return SCREEN_ENTRIES.find((entry) => entry.id === id)
}

export function menuEntry(id: Tab): MenuEntry | undefined {
  return MENU.find((entry) => entry.id === id)
}

/** The menu place a screen belongs to, so the bar can light up the place rather
 *  than the tab: standing in الأصناف is standing in المخزون. */
export function menuFor(tab: Tab): MenuEntry | undefined {
  return MENU.find((entry) => entry.tabs.includes(tab))
}

export function canOpen(session: Me, id: Tab): boolean {
  const entry = screenEntry(id)
  if (entry === undefined) return false
  if (entry.capability === null) return true
  return session.capabilities.includes(entry.capability)
}

/** The tab a nav entry leads to on this layout. */
export function navTarget(id: Tab, desk: boolean): Tab {
  const entry = screenEntry(id)
  if (desk && entry?.onDesk !== undefined) return entry.onDesk
  return id
}

/** Where a menu place lands: its first screen this role may open, or null when
 *  the role can open none of them. */
export function landing(entry: MenuEntry, reachable: Set<Tab>): Tab | null {
  const found = entry.tabs.find((tab) => reachable.has(tab))
  return found ?? null
}

/**
 * The phone's four places plus the More sheet.
 *
 * A storekeeper gets the two doors he stands at (صرف، استلام) and the stock he
 * answers for; the office gets its queue where he had استلام, because he does not
 * receive anything and it does approve.
 */
export function bottomEntries(session: Me): BottomEntry[] {
  const entries: BottomEntry[] = [
    { id: 'home', labelKey: 'nav.home' },
    { id: 'dispatch', labelKey: 'nav.dispatch' },
  ]
  if (session.capabilities.includes('approval.decide')) {
    entries.push({ id: 'approvals', labelKey: 'nav.approvalsShort' })
  } else if (session.capabilities.includes('batch.create')) {
    entries.push({ id: 'chambers', labelKey: 'nav.receive' })
  }
  entries.push({ id: 'viewer', labelKey: 'nav.stock' })
  return entries
}
