/**
 * How many cartons leave this batch: one field, two big steps under it, and the
 * sentence that says what will happen to this line when it is recorded.
 *
 * A glove is not a fingertip, so the stepper is the way in; the field is there for
 * a clerk who types.
 */
import { useTranslation } from 'react-i18next'
import { formatQty, sanitiseQtyInput, STEP } from './helpers'
import type { DispatchState } from './types'

export function QtyCard({ s }: { s: DispatchState }) {
  const { t } = useTranslation()
  const { stock, entry, refs } = s
  const { batch, chamber } = stock
  const { qtyText, setQtyText, qty, batchRoom, overBatch, overChamber, canAddLine, addLine, setQuantity, setIncomplete, overBalance } =
    entry
  if (batch === null) return null

  // The threshold is on what leaves the warehouse, so it reads the permit's total,
  // not the line in front of him.
  const needsApproval = entry.dispatchTotal > s.cartonThreshold

  return (
    <div className="card">
      {/* One quantity, one place to put it: the figure in the middle of the
          stepper is the field. The quick steps sit under it, and the sentence
          under them says what will happen to this line when it is recorded. */}
      <div className="qty-head">
        <span className="label">{t('dispatch.cartons')}</span>
        <span className="inline-note">{t('dispatch.ofBatch', { qty: formatQty(batchRoom) })}</span>
      </div>
      {overChamber && chamber !== null && (
        <div className="pill pill-off">{t('dispatch.overChamber', { qty: formatQty(chamber.qty) })}</div>
      )}
      {overBatch && !overChamber && <div className="pill pill-off">{t('dispatch.over')}</div>}
      <div className="qty-row">
        <div className="stepper">
          <button
            type="button"
            className="tap tap-stepper"
            aria-label={t('dispatch.less')}
            onClick={() => setQuantity(qty - STEP)}
          >
            −
          </button>
          <input
            ref={refs.qty}
            className="qty qty-input"
            type="text"
            dir="ltr"
            inputMode="decimal"
            autoComplete="off"
            value={qtyText}
            placeholder="0"
            aria-label={t('dispatch.cartons')}
            onChange={(event) => setQtyText(sanitiseQtyInput(event.target.value))}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return
              event.preventDefault()
              if (canAddLine) addLine()
              else setIncomplete(overBalance && qty > 0 ? t('dispatch.incompleteOver') : t('dispatch.incompleteQty'))
            }}
          />
          <button
            type="button"
            className="tap tap-stepper"
            aria-label={t('dispatch.more')}
            onClick={() => setQuantity(qty + STEP)}
          >
            +
          </button>
        </div>
        <div className="chips qty-chips">
          <button type="button" className="tap tap-chip" onClick={() => setQuantity(qty + 1)}>
            +1
          </button>
          <button type="button" className="tap tap-chip" onClick={() => setQuantity(qty + 10)}>
            +10
          </button>
          <button type="button" className="tap tap-chip" onClick={() => setQuantity(qty + 0.5)}>
            {t('dispatch.half')}
          </button>
        </div>
      </div>
      <p className={needsApproval ? 'qty-note qty-note-warn' : 'qty-note'}>
        {needsApproval
          ? t('dispatch.approval', { qty: formatQty(entry.dispatchTotal), limit: formatQty(s.cartonThreshold) })
          : t('dispatch.auto', { qty: formatQty(entry.dispatchTotal), limit: formatQty(s.cartonThreshold) })}
      </p>
    </div>
  )
}
