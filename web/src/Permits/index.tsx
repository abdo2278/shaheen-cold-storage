/**
 * الأذون: the permit as the paper document it is.
 *
 * A permit number is one document, whatever chambers it touches, and it holds
 * lines. The header never invents one value for a document that has several: it
 * reads the range when the lines span days, says both directions when they
 * disagree, and names the storekeeper most of the lines came from with the
 * others beside it. The lines are printed underneath and stay the truth.
 *
 * Two rules are answered where the mistake is made, not at approval: a line
 * carries the header's direction, and a line is never dated before the header.
 *
 * The screen is four pieces and this file is the seam between them: the register
 * (`usePermitList`), the permit on screen (`usePermitDetail`), the header being
 * written (`usePermitCreate`), and the panels that draw them.
 */
import { useCallback, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchBatches, fetchDestinations } from '../api'
import { markWork } from '../idle-lock'
import { useUnsavedGuard } from '../history-guards'
import { Button, EmptyState, ErrorState, PageHeader, Skeleton } from '../ui'
import { useQuery } from '../query'
import { LOOKUP } from '../query-keys'
import { PermitCreatePanel } from './PermitCreatePanel'
import { PermitDetailPanel } from './PermitDetailPanel'
import { PermitFilters } from './PermitFilters'
import { PermitListPanel } from './PermitListPanel'
import { usePermitCreate } from './usePermitCreate'
import { usePermitDetail } from './usePermitDetail'
import { usePermitList } from './usePermitList'

export function Permits({
  canWrite = false,
  canDecide = false,
  canReverse = false,
  focusPermitId = null,
  onFocusConsumed,
  onOpened,
  onClosed,
}: {
  canWrite?: boolean
  /** The approver's right to refuse a waiting permit on its own page. */
  canDecide?: boolean
  /** The admin's right to undo a whole approved permit in one action. */
  canReverse?: boolean
  /** A permit the search box asked to open, by id. */
  focusPermitId?: string | null
  onFocusConsumed?: () => void
  /** The permit now on screen, so the shell can put its id in the address. */
  onOpened?: (id: string) => void
  /** Back to the list: the record leaves the address with the screen. */
  onClosed?: () => void
}) {
  const { t } = useTranslation()

  const list = usePermitList()
  const reload = list.list.reload

  /* الوجهة: the list the permit header picks from. It is the same list the
     dispatch screen offers, so a permit and a phone dispatch name the same row
     and the movement report can group by it. */
  const batches = useQuery(LOOKUP.batches, useCallback(() => fetchBatches(), []))
  const destinations = useQuery(LOOKUP.destinations, useCallback(() => fetchDestinations(true), []))

  /* Opening a permit puts the create form away, and starting a permit puts the
     open one away: each hook needs the other's move, and one of the two is
     always defined after the other, so they meet through this holder. */
  const links = useRef<{
    openPermit?: (id: string) => Promise<boolean>
    closePermit?: () => void
    closeCreate?: () => void
  }>({})

  const create = usePermitCreate({
    reload,
    open: (id) => void links.current.openPermit?.(id),
    resetDetail: () => links.current.closePermit?.(),
  })
  const permit = usePermitDetail({
    reload,
    batches,
    focusPermitId,
    onFocusConsumed,
    onOpened,
    onClosed,
    closeCreate: () => links.current.closeCreate?.(),
  })
  links.current = {
    openPermit: permit.open,
    closePermit: permit.close,
    closeCreate: create.close,
  }

  // Unsaved typing on this screen is work the idle lock must wait for.
  useEffect(() => {
    markWork('permits', create.creating || permit.unsaved)
    return () => markWork('permits', false)
  }, [create.creating, permit.unsaved])

  /* A note or a corrected header that has not been saved is work, and opening
     another permit must ask before it goes. The guard belongs to the open
     document, not to the create form: the create form's guard unregistered the
     moment a permit was opened, which is why the question was never asked. */
  useUnsavedGuard(permit.unsaved)

  return (
    <div className="page">
      <PageHeader title={t('permits.title')} sub={t('permits.lead')}>
        {canWrite && (
          <Button variant="primary" type="button" onClick={create.startCreate}>
            {t('permits.add')}
          </Button>
        )}
      </PageHeader>

      {/* The search sits in a rail beside the list, the way the reports screen
          keeps its choices on the side instead of a band across the top. On a
          phone the rail stacks above the list and reads as before. */}
      <div className="work">
        <PermitFilters list={list} />

        <div className="work-main">
          {!list.list.loading && !list.list.error && list.rows.length === 0 && !create.creating && (
            <EmptyState
              title={list.filtersActive ? t('permits.noMatch.title') : t('permits.empty.title')}
              body={list.filtersActive ? t('permits.noMatch.body') : t('permits.empty.body')}
              action={
                list.filtersActive ? (
                  <Button type="button" onClick={list.clearFilters}>
                    {t('permits.noMatch.clear')}
                  </Button>
                ) : canWrite ? (
                  <Button variant="primary" type="button" onClick={create.startCreate}>
                    {t('permits.add')}
                  </Button>
                ) : undefined
              }
            />
          )}

          {!list.list.loading && !list.list.error && (list.rows.length > 0 || create.creating) && (
            <div
              className={
                create.creating || permit.detailLoading || permit.detail !== null
                  ? 'split split-items'
                  : 'split split-items is-empty'
              }
            >
              <PermitListPanel
                list={list}
                selectedId={permit.openId}
                onOpen={(id) => void permit.open(id)}
              />

              <aside className="panel split-aside">
                {create.creating && (
                  <PermitCreatePanel create={create} destinations={destinations.data ?? []} />
                )}

                {!create.creating && permit.detailLoading && (
                  <div className="panel-body">
                    <Skeleton rows={4} />
                  </div>
                )}

                {!create.creating && !permit.detailLoading && permit.detail === null && permit.detailProblem === null && (
                  <div className="panel-body">
                    <EmptyState title={t('permits.pick')} />
                  </div>
                )}

                {!create.creating && !permit.detailLoading && permit.detailProblem !== null && (
                  <div className="panel-body">
                    <ErrorState
                      title={t('permits.error')}
                      body={permit.detailProblem}
                      onRetry={() => void permit.open(permit.openId ?? '')}
                    />
                  </div>
                )}

                {!create.creating && !permit.detailLoading && permit.detail !== null && (
                  <PermitDetailPanel
                    permit={permit}
                    canWrite={canWrite}
                    canDecide={canDecide}
                    canReverse={canReverse}
                    destinations={destinations.data ?? []}
                    batchesError={batches.error !== null}
                  />
                )}
              </aside>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
