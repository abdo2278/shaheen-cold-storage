/**
 * What one chamber holds, as the room itself: a big title with its totals, the
 * three things a person does in it, then "اللي جوه العنبر" as rows ordered by
 * what expires first, each one opening into its batches, and آخر حركات under it.
 *
 * The rows are not a table: at 360 the panel is the screen, and a name, a
 * quantity, a batch count, an expiry badge and a bar do not fit across it. Each
 * item is a row a thumb can open, and the batches it holds are the detail.
 */
import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchBatchesFor, type BatchView, type ChamberItem, type ChamberMovement } from '../api'
import { bandTone, worstBand } from '../bands'
import { useQuery } from '../query'
import { Button, ErrorState, Pill, Qty, Skeleton, formatDate, formatQty } from '../ui'
import type { Tab } from '../nav'
import { cartons, movementTypeLabel } from './helpers'
import type { ChambersState } from './types'

/** Days from today to an expiry date, in the local calendar. */
function daysLeft(expiry: string | null): number | null {
  if (expiry === null || expiry === '') return null
  const then = Date.parse(`${expiry}T00:00:00`)
  if (Number.isNaN(then)) return null
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  return Math.round((then - today) / 86_400_000)
}

/** One item in the chamber, with its batches behind a tap. */
function ChamberItemRow({
  item,
  chamberId,
  canManage,
  onAdjust,
  onEditItem,
}: {
  item: ChamberItem
  chamberId: string
  canManage: boolean
  onAdjust: () => void
  onEditItem?: (itemId: string) => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const band = worstBand(item.bands)
  const days = daysLeft(item.nearestExpiry)

  return (
    <li className={open ? 'inside-row is-open' : 'inside-row'}>
      <button type="button" className="inside-main" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        <span className="inside-head">
          <span className="inside-name">{item.itemNameAr}</span>
          <span className="inside-code" dir="ltr">
            {item.itemCode}
          </span>
        </span>
        <span className="inside-figures">
          <span className="inside-qty">
            <Qty value={item.cartons} />
            <span className="inside-qty-unit">{t('chambers.door.cartons')}</span>
          </span>
          <span className="inside-batches">{t('chambers.inside.batches', { count: item.batches })}</span>
        </span>
        <span className="inside-expiry">
          {band !== null && <Pill tone={bandTone(band)}>{t(`bandValue.${band}`)}</Pill>}
          <span className="inside-date" dir="ltr">
            {item.nearestExpiry === null ? '—' : formatDate(item.nearestExpiry)}
          </span>
          {days !== null && (
            <span className="inside-days">
              {days < 0
                ? t('chambers.inside.expiredDays', { days: Math.abs(days) })
                : t('chambers.inside.daysLeft', { days })}
            </span>
          )}
        </span>
        <span className={`inside-bar inside-bar-${bandTone(band)}`} aria-hidden="true" />
      </button>

      {open && (
        <div className="inside-batches-list">
          <BatchRows chamberId={chamberId} itemId={item.itemId} />
          {canManage && (
            <div className="row-actions">
              <Button variant="ghost" size="sm" type="button" onClick={onAdjust}>
                {t('chambers.adjust.action')}
              </Button>
              {onEditItem !== undefined && (
                <Button variant="ghost" size="sm" type="button" onClick={() => onEditItem(item.itemId)}>
                  {t('chambers.itemEdit.action')}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  )
}

/**
 * The batches of one item in one chamber.
 *
 * Its own component, mounted only while the row is open: the read is keyed by the
 * item and the chamber, so a closed row that had cached an empty answer would
 * show "no batches" forever after the first look.
 */
function BatchRows({ chamberId, itemId }: { chamberId: string; itemId: string }) {
  const { t } = useTranslation()
  const batches = useQuery<BatchView[]>(
    `chamber:batches:${chamberId}:${itemId}`,
    useCallback(() => fetchBatchesFor(itemId, chamberId), [itemId, chamberId]),
  )
  if (batches.loading) return <Skeleton rows={2} />
  const rows = batches.data ?? []
  if (rows.length === 0) return <p className="inline-note">{t('chambers.inside.noBatches')}</p>
  return (
    <>
      {rows.map((batch) => (
        <div key={batch.batchId} className="inside-batch">
          <span className="inside-batch-dates">
            <span>
              {t('chambers.inside.produced')} <span dir="ltr">{formatDate(batch.productionDate)}</span>
            </span>
            <span>
              {t('chambers.inside.expires')} <span dir="ltr">{formatDate(batch.expiryDate)}</span>
            </span>
          </span>
          <span className="inside-batch-qty num">
            {formatQty(batch.availableQty)} <span className="inside-qty-unit">{t('chambers.door.cartons')}</span>
          </span>
        </div>
      ))}
    </>
  )
}

export function ChamberDetailPanel({ s, onGo }: { s: ChambersState; onGo?: (tab: Tab) => void }) {
  const { t, i18n } = useTranslation()
  const { list, adjust, canManage, canReceive, canReverse, onEditItem } = s
  const { detail, open, startRename, setMode } = list
  const { openAddItem } = s.addItem
  const { startAdjust, startReverse } = adjust

  /* The rows read by what expires first: the question in a cold room is "what do
     I move before it goes off", not "what is in alphabetical order". */
  const items = useMemo(() => {
    const rows = [...(detail.data?.[0]?.items ?? [])]
    return rows.sort((left, right) => {
      const a = left.nearestExpiry ?? '9999-12-31'
      const b = right.nearestExpiry ?? '9999-12-31'
      return a.localeCompare(b)
    })
  }, [detail.data])

  if (detail.loading) return <Skeleton rows={3} />
  if (detail.error) return <ErrorState title={t('chambers.error')} body={detail.error} onRetry={detail.reload} />
  if (!detail.data) return null

  const totals = detail.data[0]?.totals

  return (
    <>
      {/* The room, as a number and three figures. */}
      <div className="chamber-hero">
        <div className="chamber-hero-figures">
          <div className="chamber-figure">
            <span className="chamber-figure-value num">{cartons(totals?.cartons)}</span>
            <span className="chamber-figure-label">{t('chambers.col.cartons')}</span>
          </div>
          <div className="chamber-figure">
            <span className="chamber-figure-value num">{totals?.items ?? 0}</span>
            <span className="chamber-figure-label">{t('chambers.col.items')}</span>
          </div>
          <div className="chamber-figure">
            <span className="chamber-figure-value num">{totals?.batches ?? 0}</span>
            <span className="chamber-figure-label">{t('chambers.col.batches')}</span>
          </div>
        </div>
      </div>

      {(canManage || canReceive) && open !== null && (
        <div className="chamber-actions">
          {canReceive && (
            <button type="button" className="tap tap-primary" onClick={openAddItem}>
              {canManage ? t('chambers.addItem.open') : t('chambers.receive.open')}
            </button>
          )}
          {onGo !== undefined && (
            <button type="button" className="tap tap-secondary" onClick={() => onGo('dispatch')}>
              {t('chambers.actions.dispatch')}
            </button>
          )}
          {onGo !== undefined && (
            <button type="button" className="tap tap-secondary" onClick={() => onGo('counts')}>
              {t('chambers.actions.count')}
            </button>
          )}
        </div>
      )}

      <h4 className="sub-title">{t('chambers.inside.title')}</h4>
      {items.length === 0 ? (
        <div className="notice">{t('chambers.empty.body')}</div>
      ) : (
        <ul className="inside-list">
          {items.map((item) => (
            <ChamberItemRow
              key={item.itemId}
              item={item}
              chamberId={open?.id ?? ''}
              canManage={canManage}
              onAdjust={() => void startAdjust(item)}
              onEditItem={onEditItem}
            />
          ))}
        </ul>
      )}

      {canManage && open !== null && (
        <div className="row-actions row-actions-spaced">
          <Button variant="ghost" size="sm" type="button" onClick={() => startRename(open)}>
            {t('chambers.rename')}
          </Button>
          <Button variant="ghost" size="sm" type="button" onClick={() => setMode('stop')}>
            {open.isActive ? t('chambers.stop.action') : t('chambers.start.action')}
          </Button>
        </div>
      )}

      <h4 className="sub-title">{t('chambers.movements')}</h4>
      {(detail.data[1]?.length ?? 0) === 0 ? (
        <p className="muted">{t('chambers.movementsEmpty')}</p>
      ) : (
        <ul className="move-list">
          {detail.data[1]?.map((movement: ChamberMovement) => (
            <li key={movement.id} className="move-row">
              <span className="move-when num" dir="ltr">
                {formatDate(movement.movementDate)}
              </span>
              <span className="move-what">
                <span className="move-item">{movement.itemNameAr}</span>
                <span className="move-kind">{movementTypeLabel(t, i18n, movement.type)}</span>
              </span>
              <span className="move-qty num" dir="ltr">
                {cartons(movement.qtyDelta)}
              </span>
              <span className="move-permit">
                {movement.permitNo === null ? t('chambers.noPermit') : t('chambers.permit', { no: movement.permitNo })}
              </span>
              {canReverse && (
                <Button variant="ghost" size="sm" type="button" onClick={() => startReverse(movement)}>
                  {t('chambers.reverseAction')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
