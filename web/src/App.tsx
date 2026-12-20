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
 *
 * This file is only the wiring now: who is signed in (app/session), where they
 * are (app/navigation), the offline queue (app/useOutbox), which screens the
 * role may open (app/routes), the frame around them (app/Shell) and the screen
 * itself (app/Screen). Anything about how a screen looks belongs in one of
 * those, not here.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { demoConflict } from './demo'
import { MOCKS_ENABLED, isMock, logout, type Me } from './api'
import { useCompanyLogo } from './use-logo'
import { useIsFetching, useRefetchOnFocus } from './query'
import { useIsDesk, useOnline } from './app/useViewport'
import { useOutbox } from './app/useOutbox'
import { useNavigation } from './app/navigation'
import { useSession, useSkin } from './app/session'
import { NAV_GROUPS, SCREEN_ENTRIES, bottomEntries, canOpen, landing, menuEntry } from './app/routes'
import { Shell, SnowflakeMark } from './app/Shell'
import { Screen } from './app/Screen'
import { Login } from './Login'
import { ChangePassword } from './ChangePassword'
import { IdleLock } from './IdleLock'
import { Button, ConfirmDialog } from './ui'
import type { Tab } from './nav'

export default function App() {
  const { t } = useTranslation()
  const online = useOnline()
  // A phone that slept comes back with hours-old numbers: refresh what is on screen.
  useRefetchOnFocus()
  // One quiet line for every refresh in flight, instead of a skeleton per screen.
  const fetching = useIsFetching()
  const outbox = useOutbox()
  const desk = useIsDesk()

  // Who is signed in, and the skin: both live in app/session.ts.
  const { session, setSession, booting, forced, setForced } = useSession()
  const [skin, toggleSkin] = useSkin()
  const sessionRef = useRef<Me | null>(session)
  sessionRef.current = session

  // Where the app is, kept in step with the address bar: app/navigation.ts.
  const { route, go, openRecord, closeRecord, pendingConfirm, acceptConfirm, cancelConfirm } = useNavigation(
    desk,
    () => sessionRef.current !== null,
  )

  // The company's own mark in the header. It waits for the session: the first
  // fetch at mount happens before anyone is signed in, and a 401 there used to
  // leave the header with the app's tile for the whole visit (2026-12-12).
  const logo = useCompanyLogo(session !== null)
  const [notice, setNotice] = useState('')

  // Set when the chamber detail asks for one item to open on the items screen.
  const [editItemId, setEditItemId] = useState<string | null>(null)
  // A scanned code, waiting for the dispatch screen to take it.
  const [scannedItemId, setScannedItemId] = useState<string | null>(null)
  /** Bumped when a screen asks the shell to open the scanner. */
  const [scanRequest, setScanRequest] = useState(0)
  /** The batch an expiry row asked to open, handed to the stock screen. */
  const [batchFocus, setBatchFocus] = useState<{ itemId: string; expiryDate: string } | null>(null)
  /** True when a newer PWA shell version finished installing in the background. */
  const [updateReady, setUpdateReady] = useState(false)
  useEffect(() => {
    const onUpdate = () => setUpdateReady(true)
    window.addEventListener('shaheen:sw-update', onUpdate)
    return () => window.removeEventListener('shaheen:sw-update', onUpdate)
  }, [])

  const query = new URLSearchParams(window.location.search)
  const conflict = useMemo(
    // ?screen=conflict renders the fixture for screenshots only; the real
    // conflict comes from a 409 the server answered.
    () =>
      outbox.items.find((item) => item.status === 'conflict') ??
      // The fixture is a screenshot aid. MOCKS_ENABLED is a build-time constant,
      // so in a production build this branch folds away and the fixtures with it.
      (MOCKS_ENABLED && query.has('screen') ? demoConflict : null),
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

  function signOut() {
    void logout().then(() => setSession(null))
  }

  if (booting) {
    return (
      <div className="boot">
        <div className="boot-card">
          <span className="boot-mark" aria-hidden="true">
            <SnowflakeMark />
          </span>
          <p className="muted flush">{t('common.loading')}</p>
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
  const reachable = new Set<Tab>(SCREEN_ENTRIES.filter((entry) => canOpen(session, entry.id)).map((entry) => entry.id))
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
  if (MOCKS_ENABLED && isMock() && session.capabilities.includes('settings.read')) reachable.add('gallery')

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
    entries: group.entries
      .map((id) => menuEntry(id))
      .filter((entry): entry is NonNullable<typeof entry> => entry !== undefined)
      .filter((entry) => landing(entry, reachable) !== null),
  })).filter((group) => group.entries.length > 0)

  const bottomTabs = bottomEntries(session).filter((slot) => reachable.has(slot.id))
  const bottomSet = new Set<Tab>(bottomTabs.map((slot) => slot.id))
  const sheetGroups = groups
    .map((group) => ({
      ...group,
      entries: group.entries.filter((entry) => !entry.tabs.some((tab) => bottomSet.has(tab))),
    }))
    .filter((group) => group.entries.length > 0)
  const sheetHasAccount = !bottomSet.has('account')
  const moreNeeded = sheetGroups.length > 0 || sheetHasAccount

  return (
    <>
      <Shell
        session={session}
        desk={desk}
        skin={skin}
        onToggleSkin={toggleSkin}
        logo={logo}
        online={online}
        queued={queued}
        failed={failed}
        lastSync={outbox.lastSync}
        fetching={fetching}
        activeTab={activeTab}
        groups={groups}
        sheetGroups={sheetGroups}
        sheetHasAccount={sheetHasAccount}
        moreNeeded={moreNeeded}
        bottomTabs={bottomTabs}
        reachable={reachable}
        onGo={go}
        onOpenRecord={openRecord}
        onOpenBatch={(focus) => {
          setBatchFocus(focus)
          go('batches')
        }}
        scanSignal={scanRequest}
        onScanDispatch={(itemId) => {
          setScannedItemId(itemId)
          go('dispatch')
        }}
        onScanOpenItem={(itemId) => {
          setEditItemId(itemId)
          go('items')
        }}
        onSignOut={signOut}
      >
        <Screen
          session={session}
          route={route}
          activeTab={activeTab}
          allowed={allowed}
          conflict={conflict}
          outbox={outbox}
          online={online}
          queued={queued}
          scannedItemId={scannedItemId}
          onScannedConsumed={() => setScannedItemId(null)}
          onDispatchItem={(itemId) => {
            setScannedItemId(itemId)
            go('dispatch')
          }}
          editItemId={editItemId}
          onEditItemConsumed={() => setEditItemId(null)}
          batchFocus={batchFocus}
          onBatchFocus={setBatchFocus}
          onReduce={(qty) => void reduceTo(qty)}
          onGo={go}
          onOpenRecord={openRecord}
          onScan={() => setScanRequest((current) => current + 1)}
          onCloseRecord={closeRecord}
        />
      </Shell>

      {updateReady && (
        <div className="pwa-update-bar" role="status" aria-live="polite">
          <span>{t('shell.updateReady')}</span>
          <div className="row-actions">
            <Button variant="primary" size="sm" type="button" onClick={() => window.location.reload()}>
              {t('shell.updateNow')}
            </Button>
            <Button variant="ghost" size="sm" type="button" onClick={() => setUpdateReady(false)}>
              {t('common.close')}
            </Button>
          </div>
        </div>
      )}

      <IdleLock minutes={session.idleLockMinutes ?? 30} onSignOut={signOut} />
      <ConfirmDialog
        open={pendingConfirm !== null}
        title={t('nav.confirmLeaveTitle')}
        body={pendingConfirm?.message}
        confirmLabel={t('nav.leaveAction')}
        danger
        onConfirm={acceptConfirm}
        onCancel={cancelConfirm}
      />
    </>
  )
}
