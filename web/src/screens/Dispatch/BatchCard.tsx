/**
 * The batch the line is about: the item, where it is, its two dates, what is left
 * and how long that has.
 *
 * One compact block: three separate rows here pushed the quantity block under the
 * footer on a 640-tall phone, which is a real Android size.
 */
import { useTranslation } from 'react-i18next'
import { bandPill, formatDate, formatQty, leftLabel } from './helpers'
import type { DispatchState } from './types'

export function BatchCard({ s }: { s: DispatchState }) {
  const { t } = useTranslation()
  const { stock, entry, arabic } = s
  const { batch, setBatch, chamber } = stock
  if (batch === null) return null

  return (
    <div className="card">
      <div className="batch-head">
        <div className="batch-head-main">
          <div className="value-lg">{arabic ? batch.itemName : batch.itemNameEn}</div>
        </div>
        {/* The two things he can do to this line, beside the name they act on. */}
        <div className="batch-head-actions">
          <button type="button" className="tap tap-secondary tap-small" onClick={() => setBatch(null)}>
            {t('dispatch.changeBatch')}
          </button>
          <button type="button" className="tap tap-secondary tap-small" onClick={entry.clearEntry}>
            {t('dispatch.remove')}
          </button>
        </div>
      </div>
      <div className="meta-line muted">
        <span>
          {t('dispatch.chamber')} {arabic ? batch.chamberName : batch.chamberNameEn}
        </span>
        <span>
          {t('dispatch.produced')} <span className="stamp">{formatDate(batch.productionDate)}</span>
        </span>
        <span>
          {t('dispatch.expires')} <span className="stamp">{formatDate(batch.expiryDate)}</span>{' '}
          <span className="nowrap">{leftLabel(t, batch.expiryDate)}</span>
        </span>
        {/* The chamber total is a fact about the chamber, so it belongs on this
            line and not as a second big figure over the quantity box: two
            figures read as one limit, and the bigger one was the chamber's. */}
        {chamber !== null && <span>{t('dispatch.chamberTotal', { qty: formatQty(chamber.qty) })}</span>}
        <span className={bandPill(batch.band ?? 'ok')}>
          {t(`bandValue.${batch.band ?? 'ok'}`, { defaultValue: batch.band ?? 'ok' })}
        </span>
      </div>
      <div className="row-between">
        <span className="label">{t('dispatch.available')}</span>
        <span className="value-lg">{formatQty(batch.availableQty)}</span>
      </div>
    </div>
  )
}
