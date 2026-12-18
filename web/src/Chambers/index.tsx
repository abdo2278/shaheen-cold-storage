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
import { Button, EmptyState, ForbiddenNotice, PageHeader } from '../ui'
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
  canManage,
  canReceive = false,
  canAdjust = false,
  canReverse = false,
  onEditItem,
}: {
  canManage: boolean
  canReceive?: boolean
  canAdjust?: boolean
  canReverse?: boolean
  onEditItem?: (itemId: string) => void
}) {
  const { t } = useTranslation()
  const list = useChamberList()
  const addItem = useChamberAddItem({ list, canManage })
  const adjust = useChamberAdjust({ list })

  const s: ChambersState = { list, addItem, adjust, canManage, canReceive, canReverse, onEditItem }

  if (list.list.forbidden) return <ForbiddenNotice />

  const holding = list.rows.filter((row) => Number(row.totals?.cartons ?? 0) > 0).length

  return (
    <div className="page">
      <PageHeader title={t('chambers.title')} sub={t('chambers.sub', { count: list.rows.length, holding })}>
        {canManage && (
          <Button variant="primary" type="button" onClick={list.startAdd}>
            {t('chambers.add')}
          </Button>
        )}
      </PageHeader>

      {!list.list.loading && !list.list.error && list.rows.length === 0 && (
        <div className="split split-chambers">
          <ChambersListPanel s={s} />
          <aside className="panel split-aside">
            {list.mode === 'add' ? (
              <AddChamberForm s={s} />
            ) : (
              <div className="panel-body">
                <EmptyState title={t('chambers.pick')} />
              </div>
            )}
          </aside>
        </div>
      )}

      {!list.list.loading && list.rows.length > 0 && (
        <div className="split split-chambers">
          <ChambersListPanel s={s} />

          <aside className="panel split-aside">
            {list.mode === 'add' && <AddChamberForm s={s} />}

            {list.mode !== 'add' && list.open === null && (
              <div className="panel-body">
                <EmptyState title={t('chambers.pick')} />
              </div>
            )}

            {list.mode !== 'add' && list.open !== null && (
              <>
                <div className="panel-head">
                  <span className="panel-title" dir="ltr">
                    {list.open.code}
                  </span>
                  <span className="inline-note">{list.open.nameAr}</span>
                </div>
                <div className="panel-body">
                  {list.mode === 'rename' && <RenameForm s={s} />}
                  {list.mode === 'stop' && <StopForm s={s} />}
                  {list.mode === 'addItem' && <AddItemForm s={s} />}
                  {list.mode === 'adjust' && <AdjustForm s={s} />}
                  {list.mode === 'reverse' && <ReverseForm s={s} />}
                  {list.mode === 'detail' && <ChamberDetailPanel s={s} />}
                </div>
              </>
            )}
          </aside>
        </div>
      )}
    </div>
  )
}
