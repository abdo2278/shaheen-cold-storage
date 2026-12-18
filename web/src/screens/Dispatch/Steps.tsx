/**
 * The two list steps between the item and the form: which chamber he is walking
 * to, and which batch inside it.
 *
 * Both are lists of big buttons, because the clerk may never touch the item field
 * with a mouse: the arrow keys walk them and Enter answers.
 */
import { useTranslation } from 'react-i18next'
import { bandPill, formatDate, formatQty, leftLabel } from './helpers'
import { StepBar } from './StepBar'
import type { DispatchState } from './types'

/** The chamber step: one item, and every chamber that holds it. */
export function ChamberStep({ s }: { s: DispatchState }) {
  const { t } = useTranslation()
  const { stock, entry, refs, arabic } = s
  const { item, chambers, setChamberId, setBatch, autoBatchFor } = stock
  const { stepCursor } = entry

  return (
    <div className="screen screen-dispatch" ref={refs.stepScreen} tabIndex={-1} onKeyDown={s.keys.onKeyDown}>
      <h1>{t('dispatch.title')}</h1>
      <StepBar step={2} />
      <div className="row-between batch-head">
        <div className="value-lg">{item === null ? '' : arabic ? item.itemName : item.itemNameEn}</div>
        <button type="button" className="tap tap-secondary tap-small" onClick={entry.backToItems}>
          {t('dispatch.changeItem')}
        </button>
      </div>
      {chambers.length === 0 ? (
        <div className="empty">
          <div className="empty-title">{t('dispatch.none')}</div>
          <p>{t('dispatch.noneHint')}</p>
        </div>
      ) : (
        <>
          <p className="muted">{t('dispatch.chooseChamber')}</p>
          <ul className="list">
            {chambers.map((option, index) => (
              <li key={option.warehouseId}>
                <button
                  type="button"
                  ref={(element) => {
                    refs.steps.current![index] = element
                  }}
                  className={
                    index === stepCursor
                      ? 'tap tap-secondary batch-row dispatch-match is-current'
                      : 'tap tap-secondary batch-row dispatch-match'
                  }
                  onClick={() => {
                    setChamberId(option.warehouseId)
                    setBatch(null)
                    // A chamber he chose himself may auto-advance once more.
                    autoBatchFor.current = null
                  }}
                >
                  <span className="batch-name">
                    {t('dispatch.chamber')} <span dir="ltr">{option.warehouseCode}</span>
                  </span>
                  <span className="batch-meta">
                    {t('dispatch.batchesCount', { count: option.batches })}
                    {option.nearest === null ? null : (
                      <>
                        {' · '}
                        {t('dispatch.expires')} <span className="stamp">{formatDate(option.nearest)}</span>
                      </>
                    )}
                  </span>
                  <span className="batch-qty">
                    {formatQty(option.qty)} {t('dispatch.cartons')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

/** The batch step: the chamber he chose, and the batches inside it. */
export function BatchStep({ s }: { s: DispatchState }) {
  const { t } = useTranslation()
  const { stock, entry, refs } = s
  const { chamber, chamberBatches, pickBatch, backToChambers } = stock
  const { stepCursor } = entry

  return (
    <div className="screen screen-dispatch" ref={refs.stepScreen} tabIndex={-1} onKeyDown={s.keys.onKeyDown}>
      <h1>{t('dispatch.title')}</h1>
      <StepBar step={3} />
      <div className="row-between batch-head">
        <div className="value-lg">
          {t('dispatch.chamber')} <span dir="ltr">{chamber?.warehouseCode ?? ''}</span>
        </div>
        <button type="button" className="tap tap-secondary tap-small" onClick={backToChambers}>
          {t('dispatch.changeChamber')}
        </button>
      </div>
      <p className="muted">{t('dispatch.chooseBatch')}</p>
      <ul className="list">
        {chamberBatches.map((option, index) => (
          <li key={option.batchId}>
            <button
              type="button"
              ref={(element) => {
                refs.steps.current![index] = element
              }}
              className={
                index === stepCursor
                  ? 'tap tap-secondary batch-row dispatch-match is-current'
                  : 'tap tap-secondary batch-row dispatch-match'
              }
              onClick={() => pickBatch(option)}
            >
              <span className="batch-name">
                {t('dispatch.produced')} <span className="stamp">{formatDate(option.productionDate)}</span>
              </span>
              <span className="batch-meta">
                {t('dispatch.expires')} <span className="stamp">{formatDate(option.expiryDate)}</span>{' '}
                <span className="nowrap">{leftLabel(t, option.expiryDate)}</span>
              </span>
              <span className={bandPill(option.band ?? 'ok')}>
                {t(`bandValue.${option.band ?? 'ok'}`, { defaultValue: option.band ?? 'ok' })}
              </span>
              <span className="batch-qty">
                {formatQty(option.availableQty)} {t('dispatch.cartons')}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
