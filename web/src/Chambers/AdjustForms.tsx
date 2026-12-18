/**
 * Correcting stock: an adjustment against one batch with a reason, and the
 * reversal of a movement that should not have happened.
 *
 * Both ask for a reason before they post, because the ledger keeps them forever.
 */
import { useTranslation } from 'react-i18next'
import { Button, NumberInput, Qty, formatDate } from '../ui'
import { cartons } from './helpers'
import type { ChambersState } from './types'

export function AdjustForm({ s }: { s: ChambersState }) {
  const { t } = useTranslation()
  const { list, adjust } = s
  const { setMode } = list
  const {
    adjustItem,
    adjustBatches,
    adjustBatchId,
    setAdjustBatchId,
    adjustDelta,
    setAdjustDelta,
    adjustReason,
    setAdjustReason,
    busy,
    problem,
    submitAdjust,
  } = adjust

  return (
    <>
      <p className="muted">{t('chambers.adjust.help')}</p>
      <p className="sub-title">{adjustItem?.itemNameAr}</p>
      {adjustBatches.length === 0 ? (
        <div className="notice">{t('chambers.adjust.noBatch')}</div>
      ) : (
        <label className="field">
          <span>{t('chambers.adjust.batch')}</span>
          <select value={adjustBatchId} onChange={(event) => setAdjustBatchId(event.target.value)}>
            <option value="">—</option>
            {adjustBatches.map((batch) => (
              <option key={batch.batchId} value={batch.batchId}>
                {formatDate(batch.productionDate)} · {formatDate(batch.expiryDate)} · <Qty value={batch.availableQty} />
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="field">
        <span>{t('chambers.adjust.delta')}</span>
        <NumberInput inputMode="decimal" dir="ltr" value={adjustDelta} onChange={setAdjustDelta} />
      </label>
      <label className="field">
        <span>{t('chambers.adjust.reason')}</span>
        <input value={adjustReason} onChange={(event) => setAdjustReason(event.target.value)} />
      </label>
      {problem && <p className="form-error">{problem}</p>}
      <div className="row-actions">
        <Button variant="primary" type="button" disabled={busy} onClick={() => void submitAdjust()}>
          {t('chambers.adjust.submit')}
        </Button>
        <Button variant="ghost" type="button" onClick={() => setMode('detail')}>
          {t('common.cancel')}
        </Button>
      </div>
    </>
  )
}

export function ReverseForm({ s }: { s: ChambersState }) {
  const { t } = useTranslation()
  const { list, adjust } = s
  const { setMode } = list
  const { reverseTarget, reverseReason, setReverseReason, busy, problem, submitReverse } = adjust

  return (
    <>
      <p className="muted">{t('chambers.reverseHelp')}</p>
      {reverseTarget && (
        <dl className="kv">
          <div>
            <dt>{t('chambers.col.nearest')}</dt>
            <dd dir="ltr">{formatDate(reverseTarget.movementDate)}</dd>
          </div>
          <div>
            <dt>{t('chambers.col.cartons')}</dt>
            <dd className="num">{cartons(reverseTarget.qtyDelta)}</dd>
          </div>
          <div>
            <dt>{t('chambers.col.item')}</dt>
            <dd>{reverseTarget.itemNameAr}</dd>
          </div>
        </dl>
      )}
      <label className="field">
        <span>{t('chambers.reverseReason')}</span>
        <input value={reverseReason} onChange={(event) => setReverseReason(event.target.value)} />
      </label>
      {problem && <p className="form-error">{problem}</p>}
      <div className="row-actions">
        <Button variant="primary" type="button" disabled={busy} onClick={() => void submitReverse()}>
          {t('chambers.reverseSubmit')}
        </Button>
        <Button variant="ghost" type="button" onClick={() => setMode('detail')}>
          {t('common.cancel')}
        </Button>
      </div>
    </>
  )
}
