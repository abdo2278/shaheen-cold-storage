/**
 * The tab in the address, drawn as a screen.
 *
 * One switch, in one place, so the list of screens exists once: the shell draws
 * the navigation, the route decides which of these is on screen, and the
 * capability the session carries decides the props each one gets. A screen the
 * role may not open is refused here rather than silently replaced by Home.
 */
import { useTranslation } from 'react-i18next'
import type { Me } from '../api'
import type { OutboxItem } from '../outbox'
import type { Route } from '../route'
import type { Tab } from '../nav'
import { ErrorState } from '../ui'
import { AdminAudit, AdminQueue } from '../Admin'
import { AccountPassword } from '../AccountPassword'
import { Backups } from '../Backups'
import { Batches } from '../Batches'
import { Chambers } from '../Chambers'
import { Counts } from '../Counts'
import { Destinations } from '../Destinations'
import { Gallery } from '../Gallery'
import { Import } from '../Import'
import { ItemDetail } from '../ItemDetail'
import { Items } from '../Items'
import { Movements } from '../Movements'
import { Overview } from '../Overview'
import { Permits } from '../Permits'
import { AdminReports } from '../Reports'
import { Settings } from '../Settings'
import { Users } from '../Users'
import { Viewer } from '../Viewer'
import { demoOutbox } from '../demo'
import { ApprovalsScreen } from '../screens/Approvals'
import { ConflictScreen, OutboxScreen } from '../screens/Outbox'
import { DispatchScreen } from '../screens/Dispatch'
import { Home } from '../screens/Home'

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
    drop: (clientUuid: string) => Promise<void>
  }
  online: boolean
  queued: number
  scannedItemId: string | null
  onScannedConsumed: () => void
  editItemId: string | null
  onEditItemConsumed: () => void
  batchFocus: { itemId: string; expiryDate: string } | null
  onBatchFocus: (focus: { itemId: string; expiryDate: string } | null) => void
  onReduce: (qty: number) => void
  onGo: (tab: Tab) => void
  onOpenRecord: (tab: Tab, id: string) => void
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
  editItemId,
  onEditItemConsumed,
  batchFocus,
  onBatchFocus,
  onReduce,
  onGo,
  onOpenRecord,
  onCloseRecord,
}: ScreenProps) {
  const { t } = useTranslation()
  const query = new URLSearchParams(window.location.search)
  return (
    <>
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
            onBatchFocus(target)
            onGo('batches')
          }}
          onOpenPermit={(id) => onOpenRecord('permits', id)}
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
            onEditItemConsumed()
            onGo('items')
          }}
        />
      ) : activeTab === 'items' ? (
        <Items
          canManage={session.capabilities.includes('masterdata.manage')}
          focusItemId={editItemId}
          onFocusConsumed={onEditItemConsumed}
          onOpenItem={(itemId) => onOpenRecord('item', itemId)}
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
        <Viewer
          onOpenItem={(itemId) => onOpenRecord('item', itemId)}
        />
      )}
    </>
  )
}
