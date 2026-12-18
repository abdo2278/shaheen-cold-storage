/**
 * العنابر: every chamber, and what one chamber holds.
 *
 * The list is the list of chambers, not the list of chambers that happen to hold
 * stock: an empty chamber is a row with zeros and its detail says plainly that
 * there is nothing in it. That is the whole point of the screen, because the
 * stock table answers "what is where", and this one answers "what is in there".
 *
 * The drill-down is one chamber: its items with cartons, batch count and the
 * expiry band each quantity falls in, then the movements that touched it.
 *
 * The screen is the list, the chamber panel and six short forms behind the panel's
 * mode; this file holds the three hooks and the seam between them.
 */
import { useTranslation } from 'react-i18next'
import type { Me } from '../api'
import type { Tab } from '../nav'
import { Button, EmptyState, ForbiddenNotice, PageHeader } from '../ui'
import { useIsDesk } from '../app/useViewport'
import { ChamberStats, DoorCard } from './ChamberDoors'
import { AddItemForm } from './AddItemForm'
import { AdjustForm, ReverseForm } from './AdjustForms'
import { ChamberDetailPanel } from './ChamberDetailPanel'
import { AddChamberForm, RenameForm, StopForm } from './ChamberForms'
import { ChambersListPanel } from './ChambersListPanel'
import type { ChambersState } from './types'
import { useChamberAddItem } from './useChamberAddItem'
import { useChamberAdjust } from './useChamberAdjust'
import { useChamberList } from './useChamberList'

export function Chambers({
  session,
  canManage,
  canReceive = false,
  canAdjust = false,
  canReverse = false,
  onEditItem,
  onGo,
}: {
  session: Me
  canManage: boolean
  canReceive?: boolean
  canAdjust?: boolean
  canReverse?: boolean
  onEditItem?: (itemId: string) => void
  /** Another screen, for the chamber's own dispatch and count actions. */
  onGo?: (tab: Tab) => void
}) {
  const { t } = useTranslation()
  const list = useChamberList()
  const addItem = useChamberAddItem({ list, canManage })
  const adjust = useChamberAdjust({ list })

  const s: ChambersState = { list, addItem, adjust, canManage, canReceive, canReverse, onEditItem }
  const desk = useIsDesk()
  /* The signed-in storekeeper's own chamber: the wall marks it with a ring and
     "عنبرك". */
  const mineChamberId = session.warehouses[0]?.id ?? ''



  if (list.list.forbidden) return <ForbiddenNotice />

  const holding = list.rows.filter((row) => Number(row.totals?.cartons ?? 0) > 0).length

  return (
    <div className="page">
      <PageHeader title={t('chambers.title')} sub={t('chambers.lead')}>
        {canManage && (
          <Button variant="primary" type="button" onClick={list.startAdd}>
            {t('chambers.add')}
          </Button>
        )}
      </PageHeader>

      {!list.list.loading && !list.list.error && list.rows.length > 0 && <ChamberStats rows={list.rows} />}

      {/* The wall of doors, and the open chamber beside it on a desk or under it
          on a phone. A phone shows one thing at a time: with a chamber open the
          wall steps aside, and the door's close button returns to it. */}
      {!list.list.loading && !list.list.error && list.rows.length === 0 && (
        <div className="split split-chambers">
          <section className="panel">
            <div className="panel-body">
              <EmptyState
                title={t('chambers.empty.title')}
                body={t('chambers.empty.body')}
                action={
                  canManage ? (
                    <Button variant="primary" type="button" onClick={list.startAdd}>
                      {t('chambers.add')}
                    </Button>
                  ) : undefined
                }
              />
            </div>
          </section>
          {list.mode === 'add' && (
            <aside className="panel split-aside">
              <AddChamberForm s={s} />
            </aside>
          )}
        </div>
      )}

      {!list.list.loading && !list.list.error && list.rows.length > 0 && (
        <div
          className={
            desk && (list.open !== null || list.mode === 'add')
              ? 'split split-chambers'
              : 'split split-chambers is-single'
          }
        >
          <section className="chamber-wall-panel" aria-label={t('chambers.title')}>
            {desk || list.open === null ? (
              <div className="chamber-wall">
                {list.rows.map((row) => (
                  <DoorCard
                    key={row.id}
                    row={row}
                    mine={row.id === mineChamberId}
                    onOpen={() => list.openChamber(row.id)}
                  />
                ))}
              </div>
            ) : null}
          </section>

          <aside className="panel split-aside chamber-aside">
            {list.mode === 'add' && <AddChamberForm s={s} />}

            {list.mode !== 'add' && list.open === null && (
              <div className="panel-body">
                <EmptyState title={t('chambers.pick')} />
              </div>
            )}

            {list.mode !== 'add' && list.open !== null && (
              <>
                <div className="panel-head">
                  <span className="panel-title">{list.open.nameAr}</span>
                  <span className="inline-note" dir="ltr">
                    {list.open.code}
                  </span>
                  <Button variant="ghost" size="sm" type="button" onClick={list.close}>
                    {t('chambers.detail.close')}
                  </Button>
                </div>
                <div className="panel-body">
                  {list.mode === 'rename' && <RenameForm s={s} />}
                  {list.mode === 'stop' && <StopForm s={s} />}
                  {list.mode === 'addItem' && <AddItemForm s={s} />}
                  {list.mode === 'adjust' && <AdjustForm s={s} />}
                  {list.mode === 'reverse' && <ReverseForm s={s} />}
                  {list.mode === 'detail' && <ChamberDetailPanel s={s} onGo={onGo} />}
                </div>
              </>
            )}
          </aside>
        </div>
      )}
    </div>
  )
}
