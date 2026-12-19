/**
 * The frame every screen is drawn inside: the side navigation on a desk, the top
 * bar on both, the status strip, the offline banner, and the layers that open
 * over a screen (the user menu, the phone's search, the scan screen, the More
 * sheet).
 *
 * It owns the chrome's own state — which layer is open — and nothing else: the
 * session, the route and the data all arrive as props, so this file can be read
 * as a drawing of the shell rather than as the application.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AlertTriangle,
  KeyRound,
  Languages,
  LogOut,
  Moon,
  Printer,
  ScanLine,
  Search as SearchIcon,
  Sun,
  X,
} from 'lucide-react'
import { MOCKS_ENABLED, fetchCountSheetPdf, isMock, type Me, type NotificationView, type SearchHit } from '../api'
import { useHistoryLayer } from '../history-guards'
import { switchLanguage } from '../lang'
import { CommandPalette } from '../CommandPalette'
import { Shortcuts } from '../Shortcuts'
import { readRecentScreens, rememberRecord, rememberScreen, subscribeRecent } from '../recent'
import type { Tab } from '../nav'
import { useCompanyLogo } from '../use-logo'
import { errorTextFor } from '../error-messages'
import { Button, formatDateTime } from '../ui'
import { Bell as BellPanel } from '../Bell'
import { Scan } from '../Scan'
import { Search } from '../Search'
import { landing, menuFor, navTarget, screenEntry, type BottomEntry, type MenuEntry } from './routes'
import { BottomNav } from './BottomNav'
import { MoreSheet } from './MoreSheet'
import type { Skin } from './session'

/** The app's own mark: a snowflake, drawn as a stroke so it reads on light and
 *  dark alike and carries no colour of its own. */
export function SnowflakeMark() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" focusable="false">
      <path d="M12 2v20M4.5 6.5l15 11M19.5 6.5l-15 11" />
      <path d="M12 6.5 9.5 4M12 6.5 14.5 4M12 17.5 9.5 20M12 17.5l2.5 2.5" />
    </svg>
  )
}

/** Closes a menu when a click lands outside it. */
function useMenuClose(open: boolean, close: () => void) {
  const element = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!open) return
    function away(event: MouseEvent) {
      if (element.current !== null && !element.current.contains(event.target as Node)) close()
    }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open, close])
  return element
}

export interface ShellProps {
  session: Me
  desk: boolean
  skin: Skin
  onToggleSkin: () => void
  logo: string | null
  online: boolean
  queued: number
  failed: number
  lastSync: string | null
  /** A refresh is in flight somewhere: one thin line, never a skeleton. */
  fetching: boolean
  activeTab: Tab
  groups: Array<{ id: string; label: string; entries: MenuEntry[] }>
  sheetGroups: Array<{ id: string; label: string; entries: MenuEntry[] }>
  sheetHasAccount: boolean
  moreNeeded: boolean
  bottomTabs: BottomEntry[]
  reachable: Set<Tab>
  onGo: (tab: Tab) => void
  onOpenRecord: (tab: Tab, id: string) => void
  onOpenBatch: (focus: { itemId: string; expiryDate: string }) => void
  /** Counts requests to open the scan layer, so a screen can ask for it. */
  scanSignal?: number
  onScanDispatch: (itemId: string) => void
  onScanOpenItem: (itemId: string) => void
  onSignOut: () => void
  children: ReactNode
}

export function Shell({
  session,
  desk,
  skin,
  onToggleSkin,
  logo,
  online,
  queued,
  failed,
  lastSync,
  fetching,
  activeTab,
  groups,
  sheetGroups,
  sheetHasAccount,
  moreNeeded,
  bottomTabs,
  reachable,
  onGo,
  onOpenRecord,
  onOpenBatch,
  scanSignal = 0,
  onScanDispatch,
  onScanOpenItem,
  onSignOut,
  children,
}: ShellProps) {
  const { t, i18n } = useTranslation()
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [phoneSearchOpen, setPhoneSearchOpen] = useState(false)
  const [scanOpen, setScanOpen] = useState(false)
  /* A screen asked for the scanner (the home screen's "scan a permit" button).
     The layer lives here, so the request is a signal the shell watches rather
     than a second copy of the scanner on the screen. */
  useEffect(() => {
    if (scanSignal > 0) setScanOpen(true)
  }, [scanSignal])
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  /** The screens used lately, for the top of the side navigation. */
  const [recentScreens, setRecentScreens] = useState<Tab[]>(() => readRecentScreens())
  /** Why the blind sheet did not open, if it did not. */
  const [sheetProblem, setSheetProblem] = useState<string | null>(null)
  const userMenuRef = useMenuClose(userMenuOpen, () => setUserMenuOpen(false))
  const moreRef = useMenuClose(moreOpen, () => setMoreOpen(false))

  /* Each open layer owns a history entry, so the phone's back gesture closes the
     topmost one before it changes screen, and Forward reopens it. */
  useHistoryLayer(moreOpen, 'more', () => setMoreOpen(false))
  useHistoryLayer(userMenuOpen, 'user-menu', () => setUserMenuOpen(false))
  useHistoryLayer(phoneSearchOpen, 'search', () => setPhoneSearchOpen(false))
  useHistoryLayer(scanOpen, 'scan', () => setScanOpen(false))
  useHistoryLayer(paletteOpen, 'palette', () => setPaletteOpen(false))
  useHistoryLayer(shortcutsOpen, 'shortcuts', () => setShortcutsOpen(false))

  const isCurrent = (id: Tab) => {
    const target = navTarget(id, desk)
    return target === activeTab || (activeTab === 'item' && target === 'items')
  }

  /* A bar slot that holds several screens lights while any of them is open:
     standing in الأصناف is standing in المخزون. */
  const bottomCurrent = (id: Tab) => isCurrent(id) || menuFor(activeTab)?.id === id

  /**
   * The blind sheet for one of his own chambers, printed from the server's A4 page.
   *
   * The keeper carries this paper into his own chamber, and count.post is his, but
   * the only button that printed it lived on the admin count screen his nav never
   * offers. This is that one action and nothing else.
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

  // The navigation shows what was used lately, so it redraws when it changes.
  useEffect(() => subscribeRecent(() => setRecentScreens(readRecentScreens())), [])

  /*
   * Ctrl+K (Cmd+K on a Mac) opens the palette from anywhere, and `?` opens the
   * list of keys. A question mark typed into a field is a question mark, so the
   * target is checked first.
   */
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      const typing =
        target !== null &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen((was) => !was)
        return
      }
      if (event.key === '?' && !typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault()
        setShortcutsOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  /** Every way of opening a screen records it, so "lately" means what it says. */
  const go = useCallback(
    (tab: Tab) => {
      rememberScreen(tab)
      onGo(tab)
    },
    [onGo],
  )

  /** A search hit: a permit, an item, or a batch, each on its own screen. */
  const pickHit = (hit: SearchHit) => {
    if ('itemId' in hit) {
      onOpenBatch({ itemId: hit.itemId, expiryDate: hit.expiryDate })
      return
    }
    if ('permitNo' in hit) {
      rememberRecord({ tab: 'permits', id: hit.id, label: hit.permitNo })
      onOpenRecord('permits', hit.id)
      return
    }
    // An item hit opens the item, not the edit form: a search is how a
    // storekeeper looks a product up, not how he changes it.
    rememberRecord({ tab: 'item', id: hit.id, label: `${hit.code} · ${hit.nameAr}` })
    onOpenRecord('item', hit.id)
  }

  return (
    <div className={desk ? 'app app-desk' : 'app app-phone'}>
      {/* The first Tab lands here, not in the side menu: nineteen links stand
          between a keyboard user and the page on a desk. */}
      <a className="skip-link" href="#main">
        {t('shell.skipToContent')}
      </a>
      {desk && (
        <aside className="sidenav" aria-label={t('app.name')}>
          <div className="sidenav-brand">
            {logo === null ? (
              <span className="brand-mark" aria-hidden="true">
                <SnowflakeMark />
              </span>
            ) : (
              <img className="brand-mark brand-logo" src={logo} alt="" decoding="async" />
            )}
            <div className="brand-text">
              <div className="brand-name">{t('app.name')}</div>
              <div className="brand-sub">{t('app.subtitle')}</div>
            </div>
          </div>
          <nav className="sidenav-groups">
            {recentScreens.length > 0 && (
              <div className="sidenav-group">
                <div className="sidenav-group-title" aria-hidden="true">
                  {t('palette.recent')}
                </div>
                {recentScreens.map((id) => {
                  const entry = screenEntry(id)
                  if (entry === undefined || !reachable.has(id)) return null
                  const Icon = entry.icon
                  return (
                    <button
                      key={`recent-${id}`}
                      type="button"
                      className={isCurrent(id) ? 'sidenav-item sidenav-item-current' : 'sidenav-item'}
                      aria-current={isCurrent(id) ? 'page' : undefined}
                      onClick={() => go(navTarget(id, desk))}
                    >
                      <Icon size={20} aria-hidden="true" />
                      <span className="sidenav-item-label">{t(`nav.${id}`)}</span>
                    </button>
                  )
                })}
              </div>
            )}
            {groups.map((group) => (
              <div key={group.id} className="sidenav-group">
                <div className="sidenav-group-title" aria-hidden="true">
                  {t(group.label)}
                </div>
                {group.entries.map((entry) => {
                  const Icon = entry.icon
                  const here = entry.tabs.some((tab) => isCurrent(tab))
                  const target = landing(entry, reachable)
                  if (target === null) return null
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      className={here ? 'sidenav-item sidenav-item-current' : 'sidenav-item'}
                      aria-current={here ? 'page' : undefined}
                      onClick={() => go(navTarget(target, desk))}
                    >
                      <Icon size={20} aria-hidden="true" />
                      <span className="sidenav-item-label">{t(entry.labelKey)}</span>
                      {entry.tabs.includes('outbox') && queued > 0 && <span className="sidenav-count">{queued}</span>}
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
                  {logo === null ? <SnowflakeMark /> : <img className="brand-logo" src={logo} alt="" decoding="async" />}
                </span>
                <span className="brand-name">{t('app.name')}</span>
              </div>
            )}
            {desk && (
              <div className="topbar-search">
                <Search onPick={pickHit} />
              </div>
            )}
            {/* The palette is a keyboard shortcut, so it belongs on the desk. On a
                phone it was a second magnifier beside the search button, with its
                label hidden, and the phone has its own search sheet. */}
            {desk && (
              <button
                type="button"
                className="btn btn-ghost btn-sm topbar-palette"
                onClick={() => setPaletteOpen(true)}
                aria-keyshortcuts="Control+K Meta+K"
                title={t('palette.open')}
              >
                <SearchIcon size={18} aria-hidden="true" />
                <span className="topbar-palette-label">{t('palette.open')}</span>
                <kbd className="kbd">Ctrl K</kbd>
              </button>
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
                onGo={(notice: NotificationView) => {
                  // The server says which screen a notice belongs to; the shell
                  // follows it and falls back to the older rule if the link is
                  // missing or names a screen this role cannot open.
                  const linked = new URLSearchParams((notice.href ?? '').split('?')[1] ?? '').get('tab')
                  const fallback: Tab =
                    notice.source === 'expiring' || notice.source === 'negative_balance' ? 'batches' : 'items'
                  const target = (linked !== null ? linked : fallback) as Tab
                  onGo(reachable.has(target) ? target : activeTab)
                }}
              />
              <div className="usermenu" ref={userMenuRef}>
                <button
                  type="button"
                  className={userMenuOpen ? 'usermenu-btn usermenu-btn-open' : 'usermenu-btn'}
                  aria-haspopup="menu"
                  /* On a phone the name and role are hidden and only the initial
                     shows, so the button needs its name from here; on a desk the
                     words on it are the name, and a second one would be read
                     twice. */
                  aria-label={desk ? undefined : session.user.fullName}
                  aria-expanded={userMenuOpen}
                  onClick={() => setUserMenuOpen((was) => !was)}
                >
                  <span className="usermenu-avatar" aria-hidden="true">
                    {session.user.fullName.trim().charAt(0)}
                  </span>
                  <span className="usermenu-name">
                    <span className="usermenu-full">{session.user.fullName}</span>
                    <span className="usermenu-role">
                      {t(`shell.role.${session.role}`, { defaultValue: session.role })}
                    </span>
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
                          onClick={() => {
                            setUserMenuOpen(false)
                            void printCountSheet(chamber.id)
                          }}
                        >
                          <Printer size={18} aria-hidden="true" />
                          {t('shell.printCountSheet', { chamber: chamber.nameAr })}
                        </button>
                      ))}
                    <button
                      type="button"
                      role="menuitem"
                      className="usermenu-item"
                      onClick={() => {
                        setUserMenuOpen(false)
                        onToggleSkin()
                      }}
                    >
                      {skin === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
                      {t('shell.skin.switch')}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="usermenu-item"
                      onClick={() => {
                        setUserMenuOpen(false)
                        void switchLanguage(i18n)
                      }}
                    >
                      <Languages size={18} aria-hidden="true" />
                      {document.documentElement.dir === 'rtl' ? 'English' : 'عربي'}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="usermenu-item"
                      onClick={() => {
                        setUserMenuOpen(false)
                        go('account')
                      }}
                    >
                      <KeyRound size={18} aria-hidden="true" />
                      {t('account.link')}
                    </button>
                    <div className="usermenu-rule" />
                    <button
                      type="button"
                      role="menuitem"
                      className="usermenu-item usermenu-item-danger"
                      onClick={() => {
                        setUserMenuOpen(false)
                        onSignOut()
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
              <Search onPick={pickHit} />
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
        {(!online || queued > 0 || failed > 0 || (MOCKS_ENABLED && isMock())) && (
          <div className="statusbar-strip">
            <StatusBar online={online} queued={queued} failed={failed} onOpenOutbox={() => go('outbox')} />
            {MOCKS_ENABLED && isMock() && <span className="demo-pill">{t('shell.demo')}</span>}
          </div>
        )}

        {/* Offline, the queue is the whole story: how many dispatches are waiting
            and how old the last sync is. */}
        {!online && (
          <div className="offline-banner" role="status">
            <AlertTriangle size={18} aria-hidden="true" />
            <span>{queued === 0 ? t('offline.nothingWaiting') : t('offline.waiting', { count: queued })}</span>
            <span className="offline-since">
              {lastSync === null ? t('offline.neverSynced') : t('offline.lastSync', { time: formatDateTime(lastSync) })}
            </span>
            {queued > 0 && (
              <Button variant="ghost" size="sm" type="button" onClick={() => onGo('outbox')}>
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
              onScanDispatch(item.id)
              setScanOpen(false)
            }}
            onOpenItem={(item) => {
              onScanOpenItem(item.id)
              setScanOpen(false)
            }}
          />
        )}

        <main className="content" id="main" tabIndex={-1}>
          {children}
        </main>

        {!desk && (
          <BottomNav
            tabs={bottomTabs}
            current={bottomCurrent}
            onGo={go}
            queued={queued}
            moreNeeded={moreNeeded}
            moreOpen={moreOpen}
            onMore={() => setMoreOpen(true)}
          />
        )}

        {!desk && moreOpen && (
          <MoreSheet
            groups={sheetGroups}
            reachable={reachable}
            current={isCurrent}
            onGo={go}
            queued={queued}
            hasAccount={sheetHasAccount}
            onClose={() => setMoreOpen(false)}
            onLogout={onSignOut}
            backdropRef={moreRef}
          />
        )}
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        session={session}
        onGo={(tab) => {
          rememberScreen(tab)
          onGo(tab)
        }}
        onPickHit={pickHit}
        onOpenRecord={(tab, id, label) => {
          rememberRecord({ tab, id, label })
          onOpenRecord(tab, id)
        }}
      />
      <Shortcuts open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  )
}

/** The connection and the unsent queue: two chips, one line. */
function StatusBar({
  online,
  queued,
  failed,
  onOpenOutbox,
}: {
  online: boolean
  queued: number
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
          {failed > 0 ? t('status.failed', { count: failed }) : t('status.queued', { count: queued })}
        </button>
      )}
    </div>
  )
}
