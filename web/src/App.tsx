/**
 * The app shell.
 *
 * Two shapes, one navigation model (redesign 2026-12):
 *  - a desk (≥900px) with a fixed side navigation on the trailing edge (right in
 *    Arabic, left in English), grouped into Daily work / Stock / Movements /
 *    Reports / Administration, and a top bar that holds only the search, the
 *    scan, the notifications, the connection and outbox status, and the user
 *    menu (language, theme, password, sign out);
 *  - a phone with a bottom navigation of at most four items and a More sheet
 *    that lists every permitted screen in the same groups.
 *
 * Every screen the navigation offers is gated by session.capabilities exactly as
 * the server's matrix gates the calls behind it: a role never sees a screen it
 * cannot open. Deep links (?tab=…) keep working; each role lands on a Home that
 * states what it does and what to do next.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Printer,
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Bell,
  Boxes,
  ClipboardCheck,
  ClipboardList,
  Database,
  FileSpreadsheet,
  FileText,
  Gauge,
  KeyRound,
  Languages,
  Layers,
  LayoutGrid,
  LogOut,
  MapPin,
  Moon,
  Package,
  ScanLine,
  Search as SearchIcon,
  Send,
  Settings as SettingsIcon,
  Sun,
  Truck,
  Users as UsersIcon,
  Warehouse,
  X,
  type LucideIcon,
} from 'lucide-react'
import { createOutbox, openIdbStore, type OutboxItem } from './outbox'
import { demoConflict, demoOutbox } from './demo'
import {
  fetchCountSheetPdf,
  fetchPendingApprovals,
  getAccessToken,
  isMock,
  logout,
  me,
  refreshSession,
  sendSubmission,
  type Me,
  PasswordChangeRequired,
} from './api'
import { useCompanyLogo } from './use-logo'
import { Button, ErrorState, formatDateTime } from './ui'
import { useIsFetching, useRefetchOnFocus } from './query'
import { AdminAudit, AdminQueue } from './Admin'
import { AdminReports } from './Reports'
import { Destinations } from './Destinations'
import { Viewer } from './Viewer'
import { Counts } from './Counts'
import { Backups } from './Backups'
import { Overview } from './Overview'
import { Settings } from './Settings'
import { Users } from './Users'
import { Login } from './Login'
import { ChangePassword } from './ChangePassword'
import { AccountPassword } from './AccountPassword'
import { IdleLock } from './IdleLock'
import { Bell as BellPanel } from './Bell'
import { Search } from './Search'
import { Scan } from './Scan'
import { Chambers } from './Chambers'
import { ItemDetail } from './ItemDetail'
import { Items } from './Items'
import { Permits } from './Permits'
import { Batches } from './Batches'
import { Import } from './Import'
import { Movements } from './Movements'
import { Home } from './screens/Home'
import type { Tab } from './nav'
import { listTabFor, parseRoute, routeUrl, sameRoute, withRoute, type Route } from './route'
import { confirmLeave, hasUnsavedChanges, useHistoryLayer } from './history-guards'
import { DispatchScreen } from './screens/Dispatch'
import { ConflictScreen, OutboxScreen } from './screens/Outbox'
import { switchLanguage } from './lang'
import { ApprovalsScreen } from './screens/Approvals'
import { Gallery } from './Gallery'
import { errorTextFor } from './error-messages'

/**
 * Two skins of one design language, not two designs: the same layout, spacing and
 * type, with a light and a dark set of colours. The choice is remembered on the
 * device, and the app opens light unless the system asks for dark, so it looks
 * the same every morning until someone flips the switch in the user menu.
 */
type Skin = 'light' | 'dark'

const SKIN_KEY = 'shaheen.skin'

function useSkin(): [Skin, () => void] {
  const [skin, setSkin] = useState<Skin>(() => {
    const saved = window.localStorage.getItem(SKIN_KEY)
    if (saved === 'dark' || saved === 'light') return saved
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  })

  useEffect(() => {
    document.documentElement.dataset.skin = skin
    window.localStorage.setItem(SKIN_KEY, skin)
  }, [skin])

  return [skin, () => setSkin((current) => (current === 'dark' ? 'light' : 'dark'))]
}

/** One place to stand in the navigation: an icon, a label key, and the
 *  capability the server's matrix requires before the screen is offered.
 *  `onDesk` redirects a nav entry to the desk twin of the same work when the
 *  two layouts keep two screens for it (the approvals queue). */
interface NavEntry {
  id: Tab
  capability: string | null
  icon: LucideIcon
  onDesk?: Tab
}

const NAV_ENTRIES: NavEntry[] = [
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
const NAV_GROUPS: Array<{ id: string; label: string; tabs: Tab[] }> = [
  { id: 'daily', label: 'navGroup.daily', tabs: ['home', 'dispatch', 'outbox', 'approvals'] },
  { id: 'stock', label: 'navGroup.stock', tabs: ['viewer', 'chambers', 'items', 'batches', 'counts'] },
  { id: 'movement', label: 'navGroup.movement', tabs: ['permits', 'movements', 'import', 'destinations'] },
  { id: 'reports', label: 'navGroup.reports', tabs: ['reports', 'overview', 'audit'] },
  { id: 'admin', label: 'navGroup.admin', tabs: ['users', 'backups', 'settings'] },
]

/** The bottom bar takes the first four of these that this role may open. */
const BOTTOM_NAV: Tab[] = ['home', 'dispatch', 'outbox', 'approvals', 'viewer', 'reports']

function navEntry(id: Tab): NavEntry | undefined {
  return NAV_ENTRIES.find((entry) => entry.id === id)
}

function canOpen(session: Me, id: Tab): boolean {
  const entry = navEntry(id)
  if (entry === undefined) return false
  if (entry.capability === null) return true
  return session.capabilities.includes(entry.capability)
}

/** The tab a nav entry leads to on this layout. */
function navTarget(id: Tab, desk: boolean): Tab {
  const entry = navEntry(id)
  if (desk && entry?.onDesk !== undefined) return entry.onDesk
  return id
}

/** The desk layout is the wide one; the phone layout is everything narrower. */
function useIsDesk(): boolean {
  const [desk, setDesk] = useState(() => window.matchMedia('(min-width: 900px)').matches)
  useEffect(() => {
    const query = window.matchMedia('(min-width: 900px)')
    const update = () => setDesk(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return desk
}

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [])
  return online
}

/**
 * What the queue holds for a dispatch the screen just recorded. 'sent' means the
 * item left the queue because the server took it; nothing else is a success.
 */
type OutboxOutcome = 'sent' | 'queued' | 'failed' | 'conflict'

/** Where the last time the queue reached the server is kept, across reloads. */
const LAST_SYNC_KEY = 'shaheen.outbox.lastSync'

function readLastSync(): string | null {
  try {
    return window.localStorage.getItem(LAST_SYNC_KEY)
  } catch {
    return null
  }
}

function useOutbox() {
  const outboxRef = useRef<ReturnType<typeof createOutbox> | null>(null)
  const [items, setItems] = useState<OutboxItem[]>([])
  const [ready, setReady] = useState(false)
  /** When the queue last emptied into the server, so the banner can say how old it is. */
  const [lastSync, setLastSync] = useState<string | null>(readLastSync)

  useEffect(() => {
    let cancelled = false
    void openIdbStore().then((store) => {
      if (cancelled) return
      outboxRef.current = createOutbox(store)
      setReady(true)
      void outboxRef.current.list().then(setItems)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const refresh = useCallback(async () => {
    if (!outboxRef.current) return
    const list = await outboxRef.current.list()
    setItems(list)
    // The queue emptying is the only honest signal that the server has everything:
    // an item that failed is still in it.
    if (list.length === 0) {
      const now = new Date().toISOString()
      setLastSync(now)
      try {
        window.localStorage.setItem(LAST_SYNC_KEY, now)
      } catch {
        // No storage: the banner says it does not know, which is the truth.
      }
    }
  }, [])

  const enqueue = useCallback(
    async (payload: Record<string, unknown>) => {
      if (!outboxRef.current) return null
      const item = await outboxRef.current.enqueue(payload)
      await refresh()
      return item
    },
    [refresh],
  )

  const flush = useCallback(async () => {
    if (!outboxRef.current) return
    await outboxRef.current.flush(sendSubmission)
    await refresh()
  }, [refresh])

  const drop = useCallback(
    async (clientUuid: string) => {
      if (!outboxRef.current) return
      await outboxRef.current.store.delete(clientUuid)
      await refresh()
    },
    [refresh],
  )

  /**
   * Record one dispatch and, when there is a network, send it before answering.
   *
   * The answer is what the queue holds afterwards, not what was hoped for: the
   * screen is allowed to say "تم التسجيل" only when the item is gone because the
   * server took it. Without this, a refused dispatch cleared the form and showed
   * a tick while nothing had reached the ledger (2026-12-10).
   */
  const submit = useCallback(
    async (payload: Record<string, unknown>): Promise<{ status: OutboxOutcome; item: OutboxItem | null }> => {
      if (!outboxRef.current) return { status: 'queued', item: null }
      const item = await outboxRef.current.enqueue(payload)
      if (!navigator.onLine) {
        await refresh()
        return { status: 'queued', item }
      }
      await outboxRef.current.flush(sendSubmission)
      const after = (await outboxRef.current.list()).find((candidate) => candidate.clientUuid === item.clientUuid)
      await refresh()
      if (after === undefined) return { status: 'sent', item }
      if (after.status === 'conflict') return { status: 'conflict', item: after }
      if (after.status === 'failed') return { status: 'failed', item: after }
      return { status: 'queued', item: after }
    },
    [refresh],
  )

  return { items, ready, enqueue, flush, drop, refresh, submit, lastSync }
}

/**
 * The connection and the unsent queue, always in sight: a storekeeper inside a
 * cold room has to know what reached the ledger before he walks away, and the
 * queue pill is a button so one tap answers why it did not.
 */
function StatusBar({
  online,
  queued,
  failed,
  onOpenOutbox,
}: {
  online: boolean
  queued: number
  /** Items the server refused. They stay in the queue until someone acts on them. */
  failed: number
  onOpenOutbox: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="statusbar" role="status">
      <span className={online ? 'status-chip status-ok' : 'status-chip status-bad'}>
        {online ? (
          <>
            <span className="status-dot" aria-hidden="true" />
            {t('status.online')}
          </>
        ) : (
          <>
            <AlertTriangle size={16} aria-hidden="true" />
            {t('status.offline')}
          </>
        )}
      </span>
      {queued > 0 && (
        <button
          type="button"
          className={failed > 0 ? 'status-chip status-bad status-chip-btn' : 'status-chip status-warn status-chip-btn'}
          onClick={onOpenOutbox}
          title={t('status.openOutbox')}
        >
          <Send size={16} aria-hidden="true" />
          {failed > 0 ? t('status.failed', { count: failed }) : t('status.queued', { count: queued })}
        </button>
      )}
    </div>
  )
}

/** A dropdown that closes on Escape, on a click outside, and on a chosen item.
 *  The keyboard moves through it with the arrow keys, as a menu should. */
function useMenuClose(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!open) return
    function away(event: MouseEvent) {
      if (ref.current !== null && !ref.current.contains(event.target as Node)) close()
    }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open, close])
  return ref
}

export default function App() {
  const { t, i18n } = useTranslation()
  const online = useOnline()
  // A phone that slept comes back with hours-old numbers: refresh what is on screen.
  useRefetchOnFocus()
  // One quiet line for every refresh in flight, instead of a skeleton per screen.
  const fetching = useIsFetching()
  const outbox = useOutbox()
  const desk = useIsDesk()

  // The session is restored once, before anything else is drawn: the refresh
  // cookie if there is one, and the access token this tab is already holding.
  const [skin, toggleSkin] = useSkin()
  const [session, setSession] = useState<Me | null>(null)
  const sessionRef = useRef<Me | null>(session)
  sessionRef.current = session
  // The company's own mark in the header. It waits for the session: the first
  // fetch at mount happens before anyone is signed in, and a 401 there used to
  // leave the header with the app's tile for the whole visit (2026-12-12).
  const logo = useCompanyLogo(session !== null)
  const [booting, setBooting] = useState(true)
  // Set while the account still has its temporary password. The username is only
  // known when this tab signed in; after a reload it is null and the screen
  // sends the user back to sign in once the password is changed.
  const [forced, setForced] = useState<{ username: string | null; current: string } | null>(() =>
    new URLSearchParams(window.location.search).has('forced') ? { username: 'demo', current: '' } : null,
  )
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let live = true
    async function restore() {
      try {
        if (isMock()) {
          const demo = await me()
          if (live && !new URLSearchParams(window.location.search).has('forced')) setSession(demo)
          return
        }
        // The token this tab already holds is tried first: it is the session he
        // is in the middle of, and a refresh is only worth asking for when there
        // is none. The other order asked the server first, and any failure there
        // threw away a good token and showed the sign-in screen.
        if (getAccessToken()) {
          const current = await me().catch((problem) => {
            if (problem instanceof PasswordChangeRequired && live) setForced({ username: null, current: '' })
            return null
          })
          if (current !== null) {
            if (live) setSession(current)
            return
          }
        }
        const refreshed = await refreshSession().catch((problem) => {
          if (problem instanceof PasswordChangeRequired && live) setForced({ username: null, current: '' })
          return null
        })
        if (refreshed) {
          if (live) setSession(refreshed)
        }
      } finally {
        if (live) setBooting(false)
      }
    }
    void restore()
    return () => {
      live = false
    }
  }, [])

  /**
   * Where the app is, read from the address bar and kept in step with it
   * (route.ts). Every screen has a URL, a screen that shows one record carries
   * its id, and Back and Forward move between them because they are history
   * entries rather than React state.
   */
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.search))
  const routeRef = useRef<Route>(route)
  routeRef.current = route
  // Set when the chamber detail asks for one item to open on the items screen.
  const [editItemId, setEditItemId] = useState<string | null>(null)
  // A scanned code, waiting for the dispatch screen to take it.
  const [scannedItemId, setScannedItemId] = useState<string | null>(null)
  const [scanOpen, setScanOpen] = useState(false)
  /** The batch an expiry row asked to open, handed to the stock screen. */
  const [batchFocus, setBatchFocus] = useState<{ itemId: string; expiryDate: string } | null>(null)
  /** The user menu and the phone's More sheet: one open at a time. */
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [phoneSearchOpen, setPhoneSearchOpen] = useState(false)
  /** Why the blind sheet did not open, if it did not. */
  const [sheetProblem, setSheetProblem] = useState<string | null>(null)
  const userMenuRef = useMenuClose(userMenuOpen, () => setUserMenuOpen(false))

  /**
   * The blind sheet for one of his own chambers, printed from the server's A4 page.
   *
   * The keeper carries this paper into his own chamber, and count.post is his, but
   * the only button that printed it lived on the admin count screen his nav never
   * offers. This is that one action and nothing else: his own chambers, the same
   * PDF the count screen prints, no book balance on it, and no way from here to
   * open, settle or approve a count. The endpoint refuses any other chamber.
   */
  const printCountSheet = useCallback(async (warehouseId: string) => {
    setSheetProblem(null)
    try {
      const blob = await fetchCountSheetPdf(warehouseId)
      const tab = window.open('', '_blank')
      const url = URL.createObjectURL(blob)
      if (tab === null) {
        const link = document.createElement('a')
        link.href = url
        link.download = 'count-sheet.pdf'
        link.click()
      } else {
        tab.location.href = url
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (failure) {
      setSheetProblem(errorTextFor(failure))
    }
  }, [])
  const moreRef = useMenuClose(moreOpen, () => setMoreOpen(false))

  /* Each open layer owns a history entry, so the phone's back gesture closes the
     topmost one before it changes screen, and Forward reopens it
     (history-guards.ts). */
  useHistoryLayer(moreOpen, 'more', () => setMoreOpen(false))
  useHistoryLayer(userMenuOpen, 'user-menu', () => setUserMenuOpen(false))
  useHistoryLayer(phoneSearchOpen, 'search', () => setPhoneSearchOpen(false))
  useHistoryLayer(scanOpen, 'scan', () => setScanOpen(false))

  const query = new URLSearchParams(window.location.search)
  const conflict = useMemo(
    // ?screen=conflict renders the fixture for screenshots only; the real
    // conflict comes from a 409 the server answered.
    () => outbox.items.find((item) => item.status === 'conflict') ?? (query.has('screen') ? demoConflict : null),
    [outbox.items],
  )
  const queued = useMemo(() => outbox.items.filter((item) => item.status !== 'done').length, [outbox.items])
  /** What the server refused: these never leave the queue on their own. */
  const failed = useMemo(() => outbox.items.filter((item) => item.status === 'failed').length, [outbox.items])

  // Send anything left from a previous session as soon as the app opens with a
  // network, so a dispatch recorded in the chamber does not wait for a tap.
  useEffect(() => {
    if (online && outbox.ready && queued > 0) void outbox.flush()
  }, [online, outbox.ready]) // eslint-disable-line react-hooks/exhaustive-deps

  async function reduceTo(qty: number) {
    const item = outbox.items.find((candidate) => candidate.status === 'conflict')
    if (!item) return
    // The reduced quantity goes into the line it is about. A top-level `qty` was
    // added before, which the dispatch schema refuses outright, so the replay
    // failed for a reason that had nothing to do with the stock.
    const payload = { ...(item.payload as Record<string, unknown>) }
    const lines = Array.isArray(payload.lines) ? (payload.lines as Array<Record<string, unknown>>) : []
    if (lines.length === 1) payload.lines = [{ ...lines[0], qty }]
    delete payload.qty
    await outbox.drop(item.clientUuid)
    await outbox.enqueue(payload)
    await outbox.flush()
  }

  /** Where the page was scrolled to, so Back returns to the same line. */
  function readScroll(): { y: number; main: number } {
    return {
      y: window.scrollY,
      main: document.getElementById('main')?.scrollTop ?? 0,
    }
  }

  function writeScroll(position: { y: number; main: number }): void {
    window.scrollTo(0, position.y)
    document.getElementById('main')?.scrollTo({ top: position.main })
  }

  /** Remember this entry's scroll position before leaving it. */
  function keepScroll(): void {
    window.history.replaceState({ ...(window.history.state ?? {}), scroll: readScroll() }, '')
  }

  /**
   * Back and Forward. The route comes from the address, the scroll position
   * from the entry itself, and an edited form answers before either happens.
   */
  useEffect(() => {
    function onPop(event: PopStateEvent): void {
      const state = event.state as
        | { app?: boolean; sentinel?: boolean; scroll?: { y: number; main: number } }
        | null
      // The entry under Home: the gesture would leave the app, so ask first.
      if (state?.sentinel === true) {
        if (sessionRef.current !== null && !confirmLeave(t('nav.leaveApp'))) {
          window.history.pushState({ app: true }, '')
          return
        }
        window.history.back()
        return
      }
      const next = parseRoute(window.location.search)
      const previous = routeRef.current
      if (!sameRoute(previous, next) && hasUnsavedChanges() && !confirmLeave(t('nav.unsaved'))) {
        window.history.pushState({ app: true }, '', routeUrl(window.location.search, previous))
        return
      }
      setRoute((current) => (sameRoute(current, next) ? current : next))
      // The screen draws its data first; the position is restored after it.
      const scroll = state?.scroll
      if (scroll !== undefined) {
        window.setTimeout(() => writeScroll(scroll), 0)
        window.setTimeout(() => writeScroll(scroll), 150)
      }
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [t])

  /**
   * One entry of our own under Home, so the phone's back gesture on the first
   * screen cannot drop out of the app without a question.
   */
  useEffect(() => {
    const state = window.history.state as { app?: boolean } | null
    if (state?.app === true) return
    window.history.replaceState({ ...(state ?? {}), app: true, sentinel: true }, '')
    window.history.pushState({ app: true }, '')
  }, [])

  /** Leave for another screen: a new history entry, at the top of the page. */
  function go(next: Tab) {
    setMoreOpen(false)
    setUserMenuOpen(false)
    setPhoneSearchOpen(false)
    const target = navTarget(next, desk)
    const current = routeRef.current
    if (target === current.tab && current.id === null) {
      writeScroll({ y: 0, main: 0 })
      return
    }
    if (hasUnsavedChanges() && !confirmLeave(t('nav.unsaved'))) return
    keepScroll()
    const search = withRoute(window.location.search, { tab: target, id: null })
    window.history.pushState({ app: true, scroll: { y: 0, main: 0 } }, '', `?${search}`)
    setRoute({ tab: target, id: null })
    writeScroll({ y: 0, main: 0 })
  }

  /** Open one record: its id goes into the address as well as the screen. */
  function openRecord(tab: Tab, id: string) {
    const next: Route = { tab, id }
    if (sameRoute(routeRef.current, next)) return
    if (hasUnsavedChanges() && !confirmLeave(t('nav.unsaved'))) return
    keepScroll()
    const search = withRoute(window.location.search, next)
    window.history.pushState({ app: true, scroll: { y: 0, main: 0 } }, '', `?${search}`)
    setRoute(next)
  }

  /** Close a record back to its list, which is an entry of its own. */
  function closeRecord(tab: Tab) {
    go(listTabFor(tab))
  }

  if (booting) {
    return (
      <div className="boot">
        <div className="boot-card">
          <span className="boot-mark" aria-hidden="true">
            <SnowflakeMark />
          </span>
          <p className="muted flush">
            {t('common.loading')}
          </p>
        </div>
      </div>
    )
  }

  if (!session && forced) {
    return (
      <ChangePassword
        username={forced.username}
        initialCurrent={forced.current}
        onSignedIn={(next) => {
          setForced(null)
          setSession(next)
        }}
        onBack={(changed) => {
          setForced(null)
          setNotice(changed ? t('forcePw.done') : '')
        }}
      />
    )
  }
  if (!session) {
    return (
      <Login
        onSignedIn={setSession}
        onMustChange={(username, current) => setForced({ username, current })}
        notice={notice}
      />
    )
  }

  // A screen is drawn only when the matrix allows it. The item page and the
  // account page are pages you arrive at rather than places to stand, so they
  // are reachable without a nav entry of their own.
  const reachable = new Set<Tab>(NAV_ENTRIES.filter((entry) => canOpen(session, entry.id)).map((entry) => entry.id))
  if (session.capabilities.includes('masterdata.read')) reachable.add('item')
  // The desk twin of الموافقات: that nav entry points at 'queue' on a desk, and a
  // tab that is not in this set falls back to Home, which is how the approvals
  // screen became unopenable from the side nav (owner, 2026-12-14).
  if (session.capabilities.includes('approval.decide')) reachable.add('queue')
  // Everyone may change their own password.
  reachable.add('account')
  // The component gallery is not a screen of the product: it opens only from a
  // mock session (the visual suite) with the admin capability, and no navigation
  // entry points at it.
  if (isMock() && session.capabilities.includes('settings.read')) reachable.add('gallery')
  const activeTab: Tab = route.tab
  /**
   * A screen the matrix does not give this role is not drawn at all: the
   * address can be typed, so the guard has to be here as well as in the nav.
   * The idle lock and the forced password change are answered before this
   * point, because they come before any screen is chosen.
   */
  const allowed = reachable.has(activeTab)

  /** The nav groups, filtered to what this role may open, with the desk twin
   *  resolved so "where am I" reads the same in the bar and on the screen. */
  const groups = NAV_GROUPS.map((group) => ({
    ...group,
    tabs: group.tabs.filter((id) => reachable.has(id)),
  })).filter((group) => group.tabs.length > 0)

  const bottomTabs = BOTTOM_NAV.filter((id) => reachable.has(id)).slice(0, 4)
  const bottomSet = new Set<Tab>(bottomTabs)
  const sheetGroups = groups.map((group) => ({
    ...group,
    tabs: group.tabs.filter((id) => !bottomSet.has(id)),
  }))
  const sheetHasAccount = !bottomSet.has('account')
  const sheetGroupsDrawn = sheetGroups.filter((group) => group.tabs.length > 0)
  const moreNeeded = sheetGroupsDrawn.length > 0 || sheetHasAccount

  const isCurrent = (id: Tab) => {
    const target = navTarget(id, desk)
    return target === activeTab || (activeTab === 'item' && target === 'items')
  }

  const switchSkinLabel = t('shell.skin.switch')

  return (
    <div className={desk ? 'app app-desk' : 'app app-phone'}>
      {desk && (
        <aside className="sidenav" aria-label={t('app.name')}>
          <div className="sidenav-brand">
            {logo === null ? (
              <span className="brand-mark" aria-hidden="true">
                <SnowflakeMark />
              </span>
            ) : (
              <img className="brand-mark brand-logo" src={logo} alt="" />
            )}
            <div className="brand-text">
              <div className="brand-name">{t('app.name')}</div>
              <div className="brand-sub">{t('app.subtitle')}</div>
            </div>
          </div>
          <nav className="sidenav-groups">
            {groups.map((group) => (
              <div key={group.id} className="sidenav-group">
                <div className="sidenav-group-title" aria-hidden="true">
                  {t(group.label)}
                </div>
                {group.tabs.map((id) => {
                  const entry = navEntry(id)
                  if (entry === undefined) return null
                  const Icon = entry.icon
                  return (
                    <button
                      key={id}
                      type="button"
                      className={isCurrent(id) ? 'sidenav-item sidenav-item-current' : 'sidenav-item'}
                      aria-current={isCurrent(id) ? 'page' : undefined}
                      onClick={() => go(navTarget(id, desk))}
                    >
                      <Icon size={20} aria-hidden="true" />
                      <span className="sidenav-item-label">{t(`nav.${id}`)}</span>
                      {id === 'outbox' && queued > 0 && (
                        <span className="sidenav-count">{queued}</span>
                      )}
                    </button>
                  )
                })}
              </div>
            ))}
          </nav>
        </aside>
      )}

      <div className="frame">
        <header className="topbar">
          <div className="topbar-main">
            {!desk && (
              <div className="topbar-brand">
                <span className="brand-mark" aria-hidden="true">
                  {logo === null ? <SnowflakeMark /> : <img className="brand-logo" src={logo} alt="" />}
                </span>
                <span className="brand-name">{t('app.name')}</span>
              </div>
            )}
            {desk && (
              <div className="topbar-search">
                <Search
                  onPick={(hit) => {
                    if ('permitNo' in hit) {
                      openRecord('permits', hit.id)
                    } else if ('categoryName' in hit) {
                      // An item hit opens the item, not the edit form: a search is
                      // how a storekeeper looks a product up, not how he changes it.
                      openRecord('item', hit.id)
                    } else {
                      setBatchFocus({ itemId: hit.itemId, expiryDate: hit.expiryDate })
                      go('batches')
                    }
                  }}
                />
              </div>
            )}
            <div className="topbar-actions">
              {!desk && (
                <button
                  type="button"
                  className="iconbtn"
                  aria-label={t('search.placeholder')}
                  aria-expanded={phoneSearchOpen}
                  onClick={() => setPhoneSearchOpen((was) => !was)}
                >
                  <SearchIcon size={22} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                className="iconbtn"
                aria-label={t('scan.title')}
                title={t('scan.short')}
                onClick={() => setScanOpen(true)}
              >
                <ScanLine size={22} aria-hidden="true" />
              </button>
              <BellPanel
                onGo={(notice) => {
                  // The server says which screen a notice belongs to; the shell
                  // follows it and falls back to the older rule if the link is
                  // missing or names a screen this role cannot open.
                  const linked = new URLSearchParams((notice.href ?? '').split('?')[1] ?? '').get('tab')
                  const fallback: Tab =
                    notice.source === 'expiring' || notice.source === 'negative_balance' ? 'batches' : 'items'
                  const target = (linked !== null ? linked : fallback) as Tab
                  go(reachable.has(target) ? target : activeTab)
                }}
              />
              <div className="usermenu" ref={userMenuRef}>
                <button
                  type="button"
                  className={userMenuOpen ? 'usermenu-btn usermenu-btn-open' : 'usermenu-btn'}
                  aria-haspopup="menu"
                  aria-expanded={userMenuOpen}
                  aria-label={session.user.fullName}
                  onClick={() => setUserMenuOpen((was) => !was)}
                >
                  <span className="usermenu-avatar" aria-hidden="true">
                    {session.user.fullName.trim().charAt(0)}
                  </span>
                  <span className="usermenu-name">
                    <span className="usermenu-full">{session.user.fullName}</span>
                    <span className="usermenu-role">{t(`shell.role.${session.role}`, { defaultValue: session.role })}</span>
                  </span>
                </button>
                {userMenuOpen && (
                  <div className="usermenu-panel" role="menu">
                    <div className="usermenu-head">
                      <div className="usermenu-full">{session.user.fullName}</div>
                      <div className="muted">{t(`shell.role.${session.role}`, { defaultValue: session.role })}</div>
                      {session.role === 'storekeeper' && (
                        <div className="muted">
                          {session.warehouses.length === 0
                            ? t('shell.noChamber')
                            : t('shell.chamber', {
                                names: session.warehouses.map((chamber) => chamber.nameAr).join('، '),
                              })}
                        </div>
                      )}
                      {sheetProblem !== null && <div className="muted">{sheetProblem}</div>}
                    </div>
                    {session.role === 'storekeeper' &&
                      session.warehouses.map((chamber) => (
                        <button
                          key={chamber.id}
                          type="button"
                          role="menuitem"
                          className="usermenu-item"
                          onClick={() => void printCountSheet(chamber.id)}
                        >
                          <Printer size={18} aria-hidden="true" />
                          {t('shell.printCountSheet', { chamber: chamber.nameAr })}
                        </button>
                      ))}
                    <button type="button" role="menuitem" className="usermenu-item" onClick={toggleSkin}>
                      {skin === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
                      {switchSkinLabel}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="usermenu-item"
                      onClick={() => switchLanguage(i18n)}
                    >
                      <Languages size={18} aria-hidden="true" />
                      {document.documentElement.dir === 'rtl' ? 'English' : 'عربي'}
                    </button>
                    <button type="button" role="menuitem" className="usermenu-item" onClick={() => go('account')}>
                      <KeyRound size={18} aria-hidden="true" />
                      {t('account.link')}
                    </button>
                    <div className="usermenu-rule" />
                    <button
                      type="button"
                      role="menuitem"
                      className="usermenu-item usermenu-item-danger"
                      onClick={() => {
                        void logout().then(() => setSession(null))
                      }}
                    >
                      <LogOut size={18} aria-hidden="true" />
                      {t('shell.logout')}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
          {!desk && phoneSearchOpen && (
            <div className="topbar-search topbar-search-phone">
              <Search
                onPick={(hit) => {
                  if ('permitNo' in hit) {
                    openRecord('permits', hit.id)
                  } else if ('categoryName' in hit) {
                    openRecord('item', hit.id)
                  } else {
                    setBatchFocus({ itemId: hit.itemId, expiryDate: hit.expiryDate })
                    go('batches')
                  }
                }}
              />
              <button
                type="button"
                className="iconbtn"
                aria-label={t('common.close')}
                onClick={() => setPhoneSearchOpen(false)}
              >
                <X size={22} aria-hidden="true" />
              </button>
            </div>
          )}
        </header>

        {/* The connection and unsent-queue facts are a slim strip of their own
            under the top bar, at every width: inside the actions row they pushed
            the bell and the user menu off a 360px phone. */}
        <div className={fetching ? 'updating-bar is-on' : 'updating-bar'} aria-hidden="true" />
        <div className="statusbar-strip">
          <StatusBar online={online} queued={queued} failed={failed} onOpenOutbox={() => go('outbox')} />
          {isMock() && <span className="demo-pill">{t('shell.demo')}</span>}
        </div>

        {/* Offline, the queue is the whole story: how many dispatches are waiting
            and how old the last sync is. The strip above says the connection is
            gone; this says what that costs right now. */}
        {!online && (
          <div className="offline-banner" role="status">
            <AlertTriangle size={18} aria-hidden="true" />
            <span>
              {queued === 0
                ? t('offline.nothingWaiting')
                : t('offline.waiting', { count: queued })}
            </span>
            <span className="offline-since">
              {outbox.lastSync === null
                ? t('offline.neverSynced')
                : t('offline.lastSync', { time: formatDateTime(outbox.lastSync) })}
            </span>
            {queued > 0 && (
              <Button variant="ghost" size="sm" type="button" onClick={() => go('outbox')}>
                {t('offline.openOutbox')}
              </Button>
            )}
          </div>
        )}

        {scanOpen && (
          <Scan
            onClose={() => setScanOpen(false)}
            onDispatch={(item) => {
              // A scan that ends in a movement: the dispatch screen opens with the
              // صنف already chosen, so the next thing typed is the quantity.
              setScannedItemId(item.id)
              setScanOpen(false)
              go('dispatch')
            }}
            onOpenItem={(item) => {
              setEditItemId(item.id)
              setScanOpen(false)
              go('items')
            }}
          />
        )}

        <main className="content" id="main">
          {!allowed ? (
            <ErrorState title={t('nav.forbiddenTitle')} body={t('nav.forbiddenBody')} />
          ) : conflict ? (
            <ConflictScreen
              item={conflict}
              onReduce={(qty) => void reduceTo(qty)}
              onCancel={() => void outbox.drop(conflict.clientUuid)}
              onReturn={() => {
                // The number is already used: the queued item can never succeed,
                // so it is dropped and the form comes back with nothing lost.
                void outbox.drop(conflict.clientUuid)
                go('dispatch')
              }}
            />
          ) : activeTab === 'home' ? (
            <Home
              session={session}
              queued={queued}
              online={online}
              onNewDispatch={() => go('dispatch')}
              onOpenOutbox={() => go('outbox')}
              onOpenTab={(target) => go(target)}
            />
          ) : activeTab === 'dispatch' ? (
            <DispatchScreen
              onSubmit={outbox.submit}
              onOpenOutbox={() => go('outbox')}
              cartonThreshold={session.cartonThreshold ?? 25}
              initialItemId={scannedItemId}
              onInitialConsumed={() => setScannedItemId(null)}
            />
          ) : activeTab === 'outbox' ? (
            <OutboxScreen
              items={outbox.items.length > 0 || !query.has('demo') ? outbox.items : demoOutbox}
              online={online}
              onFlush={outbox.flush}
              onDrop={outbox.drop}
            />
          ) : activeTab === 'approvals' ? (
            <ApprovalsScreen />
          ) : activeTab === 'overview' ? (
            <Overview canApprove={session.capabilities.includes('approval.decide')} />
          ) : activeTab === 'queue' ? (
            <AdminQueue />
          ) : activeTab === 'reports' ? (
            <AdminReports
              capabilities={session.capabilities}
              onOpenBatch={(target) => {
                setBatchFocus(target)
                go('batches')
              }}
              onOpenPermit={(id) => openRecord('permits', id)}
            />
          ) : activeTab === 'audit' ? (
            <AdminAudit />
          ) : activeTab === 'chambers' ? (
            <Chambers
              canManage={session.capabilities.includes('masterdata.manage')}
              canReceive={session.capabilities.includes('batch.create')}
              canAdjust={session.capabilities.includes('adjustment.post')}
              canReverse={session.capabilities.includes('movement.reverse')}
              onEditItem={(itemId) => {
                setEditItemId(itemId)
                go('items')
              }}
            />
          ) : activeTab === 'items' ? (
            <Items
              canManage={session.capabilities.includes('masterdata.manage')}
              focusItemId={editItemId}
              onFocusConsumed={() => setEditItemId(null)}
              onOpenItem={(itemId) => openRecord('item', itemId)}
            />
          ) : activeTab === 'item' ? (
            <ItemDetail
              itemId={route.tab === 'item' ? route.id ?? '' : ''}
              onBack={() => closeRecord('item')}
              onOpenPermit={(id) => openRecord('permits', id)}
            />
          ) : activeTab === 'permits' ? (
            <Permits
              canWrite={session.capabilities.includes('submission.create')}
              canDecide={session.capabilities.includes('approval.decide')}
              canReverse={session.capabilities.includes('movement.reverse')}
              focusPermitId={route.tab === 'permits' ? route.id : null}
              onOpened={(id) => openRecord('permits', id)}
              onClosed={() => closeRecord('permits')}
            />
          ) : activeTab === 'batches' ? (
            <Batches
              focus={batchFocus}
              onFocusConsumed={() => setBatchFocus(null)}
              canCorrect={session.capabilities.includes('masterdata.manage')}
              onOpenPermit={(id) => openRecord('permits', id)}
            />
          ) : activeTab === 'import' ? (
            <Import canRun={session.capabilities.includes('import.run')} />
          ) : activeTab === 'movements' ? (
            <Movements
              canCreate={session.capabilities.includes('movement.create')}
              canPrint={session.capabilities.includes('movement.create')}
              canAdjust={session.capabilities.includes('adjustment.post')}
              canReverse={session.capabilities.includes('movement.reverse')}
              canCount={session.capabilities.includes('count.post')}
            />
          ) : activeTab === 'counts' ? (
            <Counts canCount={session.capabilities.includes('count.post')} />
          ) : activeTab === 'backups' ? (
            <Backups />
          ) : activeTab === 'users' ? (
            <Users />
          ) : activeTab === 'settings' ? (
            <Settings onOpenAccount={() => go('account')} />
          ) : activeTab === 'destinations' ? (
            <Destinations />
          ) : activeTab === 'gallery' ? (
            <Gallery />
          ) : activeTab === 'account' ? (
            <AccountPassword />
          ) : (
            <Viewer
              onOpenItem={(itemId) => openRecord('item', itemId)}
            />
          )}
        </main>

        {!desk && (
          <nav className="bottomnav" aria-label={t('app.name')}>
            {bottomTabs.map((id) => {
              const entry = navEntry(id)
              if (entry === undefined) return null
              const Icon = entry.icon
              const current = isCurrent(id)
              return (
                <button
                  key={id}
                  type="button"
                  className={current ? 'bottomnav-item bottomnav-item-current' : 'bottomnav-item'}
                  aria-current={current ? 'page' : undefined}
                  onClick={() => go(navTarget(id, desk))}
                >
                  <span className="bottomnav-icon">
                    <Icon size={24} aria-hidden="true" />
                    {id === 'outbox' && queued > 0 && <span className="bottomnav-count">{queued}</span>}
                  </span>
                  <span className="bottomnav-label">{t(`nav.${id}`)}</span>
                </button>
              )
            })}
            {moreNeeded && (
              <button
                type="button"
                className={moreOpen ? 'bottomnav-item bottomnav-item-current' : 'bottomnav-item'}
                aria-haspopup="dialog"
                aria-expanded={moreOpen}
                onClick={() => setMoreOpen(true)}
              >
                <span className="bottomnav-icon">
                  <LayoutGrid size={24} aria-hidden="true" />
                </span>
                <span className="bottomnav-label">{t('shell.more')}</span>
              </button>
            )}
          </nav>
        )}

        {!desk && moreOpen && (
          <div className="moresheet-backdrop" ref={moreRef}>
            <div className="moresheet" role="dialog" aria-modal="true" aria-label={t('shell.more')}>
              <div className="moresheet-head">
                <div className="moresheet-title">{t('shell.more')}</div>
                <button
                  type="button"
                  className="iconbtn"
                  aria-label={t('common.close')}
                  onClick={() => setMoreOpen(false)}
                >
                  <X size={22} aria-hidden="true" />
                </button>
              </div>
              <div className="moresheet-body">
                {sheetGroupsDrawn.map((group) => (
                  <div key={group.id} className="moresheet-group">
                    <div className="moresheet-group-title" aria-hidden="true">
                      {t(group.label)}
                    </div>
                    {group.tabs.map((id) => {
                      const entry = navEntry(id)
                      if (entry === undefined) return null
                      const Icon = entry.icon
                      return (
                        <button
                          key={id}
                          type="button"
                          className={isCurrent(id) ? 'moresheet-item moresheet-item-current' : 'moresheet-item'}
                          aria-current={isCurrent(id) ? 'page' : undefined}
                          onClick={() => go(navTarget(id, desk))}
                        >
                          <Icon size={22} aria-hidden="true" />
                          <span>{t(`nav.${id}`)}</span>
                          {id === 'outbox' && queued > 0 && <span className="sidenav-count">{queued}</span>}
                        </button>
                      )
                    })}
                  </div>
                ))}
                {sheetHasAccount && (
                  <div className="moresheet-group">
                    <div className="moresheet-group-title" aria-hidden="true">
                      {t('shell.userHead')}
                    </div>
                    <button
                      type="button"
                      className={activeTab === 'account' ? 'moresheet-item moresheet-item-current' : 'moresheet-item'}
                      aria-current={activeTab === 'account' ? 'page' : undefined}
                      onClick={() => go('account')}
                    >
                      <KeyRound size={22} aria-hidden="true" />
                      <span>{t('account.link')}</span>
                    </button>
                    <button
                      type="button"
                      className="moresheet-item moresheet-item-danger"
                      onClick={() => {
                        void logout().then(() => setSession(null))
                      }}
                    >
                      <LogOut size={22} aria-hidden="true" />
                      <span>{t('shell.logout')}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <IdleLock
        minutes={session.idleLockMinutes ?? 30}
        onSignOut={() => {
          void logout().then(() => setSession(null))
        }}
      />
    </div>
  )
}

/** The app's own mark: a snowflake, drawn as a stroke so it reads on light and
 *  dark alike and carries no colour of its own. */
function SnowflakeMark() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" focusable="false">
      <path d="M12 2v20M4.5 6.5l15 11M19.5 6.5l-15 11" />
      <path d="M12 6.5 9.5 4M12 6.5 14.5 4M12 17.5 9.5 20M12 17.5l2.5 2.5" />
    </svg>
  )
}
