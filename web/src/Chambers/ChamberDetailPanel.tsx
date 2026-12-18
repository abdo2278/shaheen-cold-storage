/**
 * What one chamber holds: three totals, its items with the band each quantity falls
 * in, and the movements that touched it.
 *
 * One list at every width. The panel this sits in is 312px on a phone and 480px at
 * its widest, which is narrower than the six columns a table needed: the facts stack
 * under their own headings instead, so nothing is hidden and nothing scrolls
 * sideways.
 */
import { useTranslation } from 'react-i18next'
import { Button, ErrorState, Pill, Qty, Skeleton, formatDate } from '../ui'
import { bandTone, worstBand } from '../bands'
import type { ChamberItem, ChamberMovement } from '../api'
import { cartons, movementTypeLabel } from './helpers'
import type { ChambersState } from './types'

export function ChamberDetailPanel({ s }: { s: ChambersState }) {
  const { t, i18n } = useTranslation()
  const { list, adjust, canManage, canReceive, canReverse, onEditItem } = s
  const { detail, open, startRename, setMode } = list
  const { openAddItem } = s.addItem
  const { startAdjust, startReverse } = adjust

  if (detail.loading) return <Skeleton rows={3} />
  if (detail.error) return <ErrorState title={t('chambers.error')} body={detail.error} onRetry={detail.reload} />
  if (!detail.data) return null

  return (
    <>
      {/* Three figures, three columns: as a two-column grid the third one dropped
          to its own row under a 41px label, which read as a broken table. */}
      <dl className="kv chamber-totals">
        <div>
          <dt>{t('chambers.col.cartons')}</dt>
          <dd className="num">{cartons(detail.data[0]?.totals.cartons)}</dd>
        </div>
        <div>
          <dt>{t('chambers.col.items')}</dt>
          <dd className="num">{detail.data[0]?.totals.items ?? 0}</dd>
        </div>
        <div>
          <dt>{t('chambers.col.batches')}</dt>
          <dd className="num">{detail.data[0]?.totals.batches ?? 0}</dd>
        </div>
      </dl>

      {(canManage || canReceive) && open !== null && (
        <div className="row-actions row-actions-spaced">
          <Button variant="primary" type="button" onClick={openAddItem}>
            {canManage ? t('chambers.addItem.open') : t('chambers.receive.open')}
          </Button>
          {canManage && (
            <>
              <Button variant="ghost" type="button" onClick={() => startRename(open)}>
                {t('chambers.rename')}
              </Button>
              <button
                type="button"
                className={`btn ${open.isActive ? 'btn-ghost btn-danger-text' : 'btn-ghost'}`}
                onClick={() => setMode('stop')}
              >
                {open.isActive ? t('chambers.stop.action') : t('chambers.start.action')}
              </button>
            </>
          )}
        </div>
      )}

      {(detail.data[0]?.items.length ?? 0) === 0 ? (
        <div className="notice notice-spaced">{t('chambers.empty.body')}</div>
      ) : (
        <div className="chamber-items-scroll">
          <ul className="list-plain chamber-items">
            {detail.data[0]?.items.map((item: ChamberItem) => {
              const band = worstBand(item.bands)
              return (
                <li key={item.itemId}>
                  <div className="ci-head">
                    <span className="ci-name">{item.itemNameAr}</span>
                    <span className="ci-code inline-note" dir="ltr">
                      {item.itemCode}
                    </span>
                  </div>
                  <dl className="ci-facts">
                    <div>
                      <dt>{t('chambers.col.cartons')}</dt>
                      <dd className="num">
                        <Qty value={item.cartons} />
                      </dd>
                    </div>
                    <div>
                      <dt>{t('chambers.col.batches')}</dt>
                      <dd className="num">{item.batches}</dd>
                    </div>
                    <div>
                      <dt>{t('chambers.col.freshness')}</dt>
                      <dd>
                        <Pill tone={bandTone(band)}>{t(`bandValue.${band}`, { defaultValue: band ?? '' })}</Pill>
                      </dd>
                    </div>
                    <div>
                      <dt>{t('chambers.col.nearest')}</dt>
                      <dd className="num" dir="ltr">
                        {item.nearestExpiry ? formatDate(item.nearestExpiry) : '—'}
                      </dd>
                    </div>
                  </dl>
                  {canManage && (
                    <div className="row-actions no-print">
                      <Button variant="ghost" size="sm" type="button" onClick={() => void startAdjust(item)}>
                        {t('chambers.adjust.action')}
                      </Button>
                      {onEditItem !== undefined && (
                        <Button variant="ghost" size="sm" type="button" onClick={() => onEditItem(item.itemId)}>
                          {t('chambers.itemEdit.action')}
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <h4 className="sub-title">{t('chambers.movements')}</h4>
      {(detail.data[1]?.length ?? 0) === 0 ? (
        <p className="muted">{t('chambers.movementsEmpty')}</p>
      ) : (
        <ul className="list-plain">
          {detail.data[1]?.map((movement: ChamberMovement) => (
            <li key={movement.id} className={canReverse ? 'list-with-action' : undefined}>
              <span className="num" dir="ltr">
                {formatDate(movement.movementDate)}
              </span>
              <span>{movement.itemNameAr}</span>
              <span className="num" dir="ltr">
                {cartons(movement.qtyDelta)}
              </span>
              <span className="inline-note">
                {movement.permitNo
                  ? t('chambers.permit', { no: movement.permitNo })
                  : /* An opening balance and a count settlement both arrive with no
                       permit on them, and "no permit" alone read as a mistake
                       somebody had to fix. Say what it was. */
                    `${movementTypeLabel(t, i18n, movement.type)} · ${t('chambers.noPermit')}`}
              </span>
              {canReverse && <Button variant="ghost" size="sm" type="button" onClick={() => startReverse(movement)}>
                {t('chambers.reverseAction')}
              </Button>}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
