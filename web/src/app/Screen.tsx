/**
 * The tab in the address, drawn as a screen.
 *
 * One switch, in one place, so the list of screens exists once: the shell draws
 * the navigation, the route decides which of these is on screen, and the
 * capability the session carries decides the props each one gets. A screen the
 * role may not open is refused here rather than silently replaced by Home.
 */
import { Suspense, lazy, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { MOCKS_ENABLED, type Me } from '../api'
import type { OutboxItem } from '../outbox'
import type { Route } from '../route'
import type { Tab } from '../nav'
import { ErrorState, Skeleton } from '../ui'
import { demoOutbox } from '../demo'
import { isSwitching, subscribeSwitching } from '../lang'
import { canOpen, menuFor } from './routes'
import { GroupTabs } from './GroupTabs'
import { Home } from '../screens/Home'

/*
 * Home is the tab the app opens on, so it ships in the first download. Every
 * other screen is fetched the first time it is opened: the browser was
 * downloading every table and every form before it could draw the first screen.
 * Each screen lands in its own chunk, so a storekeeper downloads the screens he
 * visits and nothing else.
 */
const AdminAudit = lazy(() => import('../Admin').then((module) => ({ default: module.AdminAudit })))
const AdminQueue = lazy(() => import('../Admin').then((module) => ({ default: module.AdminQueue })))
const AccountPassword = lazy(() => import('../AccountPassword').then((module) => ({ default: module.AccountPassword })))
const Backups = lazy(() => import('../Backups').then((module) => ({ default: module.Backups })))
const Batches = lazy(() => import('../Batches').then((module) => ({ default: module.Batches })))
const Chambers = lazy(() => import('../Chambers').then((module) => ({ default: module.Chambers })))
const Counts = lazy(() => import('../Counts').then((module) => ({ default: module.Counts })))
const Destinations = lazy(() => import('../Destinations').then((module) => ({ default: module.Destinations })))
/*
 * The component gallery is a development screen: it exists so the library's
 * states can be looked at and screenshotted. `import.meta.env.DEV` is replaced by
 * `false` in a build, so the bundler drops this branch and the gallery's chunk is
 * never written into the production download.
 */
function GalleryNotBuilt() {
  const { t } = useTranslation()
  return <ErrorState title={t('nav.forbiddenTitle')} body={t('nav.forbiddenBody')} />
}

const Gallery = import.meta.env.DEV
  ? lazy(() => import('../Gallery').then((module) => ({ default: module.Gallery })))
  : lazy(() => Promise.resolve({ default: GalleryNotBuilt }))
const Import = lazy(() => import('../Import').then((module) => ({ default: module.Import })))
const ItemDetail = lazy(() => import('../ItemDetail').then((module) => ({ default: module.ItemDetail })))
const Items = lazy(() => import('../Items').then((module) => ({ default: module.Items })))
const Movements = lazy(() => import('../Movements').then((module) => ({ default: module.Movements })))
const Permits = lazy(() => import('../Permits').then((module) => ({ default: module.Permits })))
const AdminReports = lazy(() => import('../Reports').then((module) => ({ default: module.AdminReports })))
const Settings = lazy(() => import('../Settings').then((module) => ({ default: module.Settings })))
const Users = lazy(() => import('../Users').then((module) => ({ default: module.Users })))
const Viewer = lazy(() => import('../Viewer').then((module) => ({ default: module.Viewer })))
const ApprovalsScreen = lazy(() => import('../screens/Approvals').then((module) => ({ default: module.ApprovalsScreen })))
const ConflictScreen = lazy(() => import('../screens/Outbox').then((module) => ({ default: module.ConflictScreen })))
const OutboxScreen = lazy(() => import('../screens/Outbox').then((module) => ({ default: module.OutboxScreen })))
const DispatchScreen = lazy(() => import('../screens/Dispatch').then((module) => ({ default: module.DispatchScreen })))

export interface ScreenProps {
  session: Me
  route: Route
  activeTab: Tab
  /** False when the role's matrix does not reach this screen. */
  allowed: boolean
  /** The queued dispatch the server refused, when there is one. */
  conflict: OutboxItem | null
  outbox: {
    items: OutboxItem[]
    submit: (payload: Record<string, unknown>) => Promise<{ status: 'sent' | 'queued' | 'failed' | 'conflict'; item: OutboxItem | null }>
    flush: () => Promise<void>
    /** Re-queue the items the server refused for good, and send them now. */
    retryFailed: (clientUuid?: string) => Promise<void>
    drop: (clientUuid: string) => Promise<void>
  }
  online: boolean
  queued: number
  scannedItemId: string | null
  onScannedConsumed: () => void
  /** Hand an item to the dispatch screen, already chosen. */
  onDispatchItem: (itemId: string) => void
  editItemId: string | null
  onEditItemConsumed: () => void
  batchFocus: { itemId: string; expiryDate: string } | null
  onBatchFocus: (focus: { itemId: string; expiryDate: string } | null) => void
  onReduce: (qty: number) => void
  onGo: (tab: Tab) => void
  /** False when the shell refused the move (an edited form said no). */
  onOpenRecord: (tab: Tab, id: string) => boolean
  /** Ask the shell to open the scanner. */
  onScan: () => void
  onCloseRecord: (tab: Tab) => void
}

export function Screen({
  session,
  route,
  activeTab,
  allowed,
  conflict,
  outbox,
  online,
  queued,
  scannedItemId,
  onScannedConsumed,
  onDispatchItem,
  editItemId,
  onEditItemConsumed,
  batchFocus,
  onBatchFocus,
  onReduce,
  onGo,
  onOpenRecord,
  onCloseRecord,
  onScan,
}: ScreenProps) {
  const { t } = useTranslation()
  const query = new URLSearchParams(window.location.search)
  // A language switch waits for the other language's text; until it lands the
  // screen shows the skeleton it already shows while a list loads.
  const waitingForWords = useSyncExternalStore(subscribeSwitching, isSwitching, () => false)
  if (waitingForWords) return <Skeleton rows={4} />
  // A place in the menu that holds several screens draws the strip above them.
  const group = menuFor(activeTab)
  return (
    <Suspense fallback={<Skeleton rows={4} />}>
      <>
        {allowed && group !== undefined && group.tabs.length > 1 && (
          <GroupTabs entry={group} active={activeTab} session={session} onGo={onGo} />
        )}
        {!allowed ? (
          <ErrorState title={t('nav.forbiddenTitle')} body={t('nav.forbiddenBody')} />
        ) : conflict ? (
          <ConflictScreen
            item={conflict}
            onReduce={(qty) => void onReduce(qty)}
            onCancel={() => void outbox.drop(conflict.clientUuid)}
            onReturn={() => {
              // The number is already used: the queued item can never succeed,
              // so it is dropped and the form comes back with nothing lost.
              void outbox.drop(conflict.clientUuid)
              onGo('dispatch')
            }}
          />
        ) : activeTab === 'home' ? (
          <Home
            session={session}
            queued={queued}
            online={online}
            onNewDispatch={() => onGo('dispatch')}
            onOpenOutbox={() => onGo('outbox')}
            onOpenTab={(target) => onGo(target)}
            onScan={onScan}
          />
        ) : activeTab === 'dispatch' ? (
          <DispatchScreen
            onSubmit={outbox.submit}
            onOpenOutbox={() => onGo('outbox')}
            cartonThreshold={session.cartonThreshold ?? 25}
            initialItemId={scannedItemId}
            onInitialConsumed={() => onScannedConsumed()}
          />
        ) : activeTab === 'outbox' ? (
          <OutboxScreen
            // ?demo=1 is a screenshot aid, gated on the build-time dev flag so the
            // fixtures are not in a production bundle at all.
            items={
              outbox.items.length > 0 || !(MOCKS_ENABLED && query.has('demo')) ? outbox.items : demoOutbox
            }
            online={online}
            onFlush={outbox.flush}
            onRetry={outbox.retryFailed}
            onDrop={outbox.drop}
          />
        ) : activeTab === 'approvals' ? (
          <ApprovalsScreen />
        ) : activeTab === 'queue' ? (
          <AdminQueue />
        ) : activeTab === 'reports' ? (
          <AdminReports
            capabilities={session.capabilities}
            onOpenBatch={(target) => {
              onBatchFocus(target)
              onGo('batches')
            }}
            onOpenPermit={(id) => onOpenRecord('permits', id)}
          />
        ) : activeTab === 'audit' ? (
          <AdminAudit />
        ) : activeTab === 'chambers' ? (
          <Chambers
            session={session}
            canManage={session.capabilities.includes('masterdata.manage')}
            canReceive={session.capabilities.includes('batch.create')}
            canAdjust={session.capabilities.includes('adjustment.post')}
            canReverse={session.capabilities.includes('movement.reverse')}
            onEditItem={(itemId) => {
              onEditItemConsumed()
              onGo('items')
            }}
            onGo={onGo}
          />
        ) : activeTab === 'items' ? (
          <Items
            canManage={session.capabilities.includes('masterdata.manage')}
            focusItemId={editItemId}
            onFocusConsumed={onEditItemConsumed}
            onOpenItem={(itemId) => onOpenRecord('item', itemId)}
            onGo={onGo}
            onDispatchItem={onDispatchItem}
          />
        ) : activeTab === 'item' ? (
          <ItemDetail
            itemId={route.tab === 'item' ? route.id ?? '' : ''}
            onBack={() => onCloseRecord('item')}
            onOpenPermit={(id) => onOpenRecord('permits', id)}
          />
        ) : activeTab === 'permits' ? (
          <Permits
            canWrite={session.capabilities.includes('submission.create')}
            canDecide={session.capabilities.includes('approval.decide')}
            canReverse={session.capabilities.includes('movement.reverse')}
            focusPermitId={route.tab === 'permits' ? route.id : null}
            onOpened={(id) => onOpenRecord('permits', id)}
            onClosed={() => onCloseRecord('permits')}
          />
        ) : activeTab === 'batches' ? (
          <Batches
            focus={batchFocus}
            onFocusConsumed={() => onBatchFocus(null)}
            canCorrect={session.capabilities.includes('masterdata.manage')}
            onOpenPermit={(id) => onOpenRecord('permits', id)}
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
          <Settings onOpenAccount={() => onGo('account')} />
        ) : activeTab === 'destinations' ? (
          <Destinations />
        ) : activeTab === 'gallery' ? (
          <Gallery />
        ) : activeTab === 'account' ? (
          <AccountPassword />
        ) : (
          <Viewer onOpenItem={(itemId) => onOpenRecord('item', itemId)} />
        )}
      </>
    </Suspense>
  )
}
