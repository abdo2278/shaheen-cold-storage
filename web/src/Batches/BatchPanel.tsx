/**
 * One batch, opened: what it is, the correction an admin may make to it, and
 * the movements that changed its balance.
 *
 * The state stays in the page. This panel is handed the batch it shows and the
 * handlers it calls, so the list's reload after a correction is still the
 * page's business.
 */
import { useTranslation } from 'react-i18next'
import type { BatchMovement, BatchRecord, Chamber } from '../api'
import { bandTone } from '../bands'
import { Button, DataTable, DateField, EmptyState, Pill, Qty, formatDate, formatQty, roleName } from '../ui'

export function BatchPanel({
  batch,
  canCorrect,
  chambers,
  movements,
  movementCursor,
  movementLoading,
  movementProblem,
  onMoreMovements,
  onOpenPermit,
  correcting,
  correctDate,
  correctChamberId,
  correctReason,
  correctBusy,
  correctProblem,
  correctNotice,
  onStartCorrect,
  onCancelCorrect,
  onCorrectDate,
  onCorrectChamber,
  onCorrectReason,
  onSaveCorrect,
}: {
  /** The batch the list has open, or null when nothing is picked. */
  batch: BatchRecord | null
  canCorrect: boolean
  /** The chambers a correction may move the batch into. */
  chambers: Chamber[]
  movements: BatchMovement[]
  movementCursor: string | null
  movementLoading: boolean
  movementProblem: string | null
  onMoreMovements: () => void
  onOpenPermit?: (permitId: string) => void
  correcting: boolean
  correctDate: string
  correctChamberId: string
  correctReason: string
  correctBusy: boolean
  correctProblem: string | null
  correctNotice: string | null
  onStartCorrect: () => void
  onCancelCorrect: () => void
  onCorrectDate: (value: string) => void
  onCorrectChamber: (value: string) => void
  onCorrectReason: (value: string) => void
  onSaveCorrect: () => void
}) {
  const { t } = useTranslation()

  return (
      <aside className="panel split-aside">
        {batch === null && (
          <div className="panel-body">
            <EmptyState title={t('batches.pick')} />
          </div>
        )}

        {batch !== null && (
          <>
            <div className="panel-head">
              <span className="panel-title" dir="ltr">
                {batch.itemCode}
              </span>
              <Pill tone={bandTone(batch.band)}>{t(`bandValue.${batch.band}`, { defaultValue: batch.band })}</Pill>
            </div>
            <div className="panel-body">
              <dl className="kv">
                <div>
                  <dt>{t('batches.col.item')}</dt>
                  <dd>{batch.itemNameAr}</dd>
                </div>
                <div>
                  <dt>{t('batches.col.chamber')}</dt>
                  <dd dir="ltr">{batch.warehouseCode}</dd>
                </div>
                <div>
                  <dt>{t('batches.col.produced')}</dt>
                  <dd dir="ltr">{formatDate(batch.productionDate)}</dd>
                </div>
                <div>
                  <dt>{t('batches.col.expires')}</dt>
                  <dd dir="ltr">{formatDate(batch.expiryDate)}</dd>
                </div>
                <div>
                  <dt>{t('batches.col.qty')}</dt>
                  <dd dir="ltr"><Qty value={batch.qtyOnHand} /></dd>
                </div>
                <div>
                  <dt>{t('batches.shelfLife')}</dt>
                  <dd>{t('items.months', { count: batch.shelfLifeMonths })}</dd>
                </div>
              </dl>

              {canCorrect && !correcting && (
                <div className="row-actions">
                  <Button variant="ghost" size="sm" type="button" onClick={onStartCorrect}>
                    {t('batches.correct.batch')}
                  </Button>
                </div>
              )}

              {canCorrect && correcting && (
                <div className="batch-correct">
                  <h4 className="sub-title">{t('batches.correct.title')}</h4>
                  <span className="inline-note">{t('batches.correct.hint')}</span>
                  <label className="field">
                    <span>{t('batches.col.produced')}</span>
                    <DateField value={correctDate} onChange={onCorrectDate} />
                  </label>
                  <label className="field">
                    <span>{t('batches.col.chamber')}</span>
                    <select
                      value={correctChamberId}
                      onChange={(event) => onCorrectChamber(event.target.value)}
                    >
                      {chambers.map((chamber) => (
                        <option key={chamber.id} value={chamber.id}>
                          {chamber.nameAr}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>{t('batches.correct.reason')}</span>
                    <input
                      className="batch-correct-reason"
                      value={correctReason}
                      onChange={(event) => onCorrectReason(event.target.value)}
                      placeholder={t('batches.correct.reasonHint')}
                    />
                  </label>
                  <span className="inline-note">{t('batches.correct.expiryNote')}</span>
                  {correctProblem !== null && <p className="form-error">{correctProblem}</p>}
                  <div className="row-actions">
                    <Button variant="primary" type="button"
                      disabled={correctBusy}
                      onClick={onSaveCorrect}>
                      {t('batches.correct.save')}
                    </Button>
                    <Button variant="ghost" type="button"
                      disabled={correctBusy}
                      onClick={onCancelCorrect}>
                      {t('common.cancel')}
                    </Button>
                  </div>
                </div>
              )}

              {correctNotice !== null && <div className="notice notice-ok">{correctNotice}</div>}

              <h4 className="sub-title">{t('batches.movements')}</h4>
              {movementProblem !== null && <p className="form-error">{movementProblem}</p>}
              {movementProblem === null && movements.length === 0 && (
                <p className="muted">{t('batches.movementsEmpty')}</p>
              )}
              {movements.length > 0 && (
                <DataTable
                  caption={t('batches.movements')}
                  rows={movements}
                  rowKey={(movement: BatchMovement) => movement.id}
                  columns={[
                    {
                      key: 'type',
                      label: t('batches.movType'),
                      priority: 'primary',
                      render: (movement: BatchMovement) => (
                        <>
                          <div>{t(`permits.direction.${movement.type}`, { defaultValue: movement.type })}</div>
                          {movement.storekeeperName !== null && (
                            <div className="inline-note">{roleName(t, movement.storekeeperName)}</div>
                          )}
                        </>
                      ),
                    },
                    {
                      key: 'qty',
                      label: t('batches.col.qty'),
                      priority: 'secondary',
                      numeric: true,
                      render: (movement: BatchMovement) => <span dir="ltr">{formatQty(movement.qty)}</span>,
                    },
                    {
                      key: 'date',
                      label: t('batches.movDate'),
                      priority: 'secondary',
                      render: (movement: BatchMovement) => <span dir="ltr">{formatDate(movement.movementDate)}</span>,
                    },
                    {
                      key: 'permit',
                      label: t('batches.movPermit'),
                      priority: 'secondary',
                      render: (movement: BatchMovement) =>
                        movement.permitId ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => onOpenPermit?.(movement.permitId as string)}
                          >
                            {movement.permitNo ?? t('batches.movPermit')}
                          </Button>
                        ) : (
                          <span className="inline-note">{t('batches.movNoPermit')}</span>
                        ),
                    },
                  ]}
                />
              )}
              {movementCursor !== null && (
                <Button variant="ghost" size="sm" type="button"
                  onClick={onMoreMovements}
                  disabled={movementLoading}>
                  {movementLoading ? t('batches.loadingMore') : t('batches.movementsMore')}
                </Button>
              )}
            </div>
          </>
        )}
      </aside>
  )
}
