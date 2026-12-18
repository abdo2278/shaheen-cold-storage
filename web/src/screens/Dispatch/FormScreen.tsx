/**
 * The form itself: the line being written, the batch it comes from, the lines
 * already written, the quantity, the paper's fields and the send button.
 */
import { useTranslation } from 'react-i18next'
import { StepBar } from './StepBar'
import { formatQty } from './helpers'
import { ActionBar } from './ActionBar'
import { BatchCard } from './BatchCard'
import { HeaderFields } from './HeaderFields'
import { ItemField } from './ItemField'
import { LinesCard } from './LinesCard'
import { QtyCard } from './QtyCard'
import type { DispatchState } from './types'

export function FormScreen({ s }: { s: DispatchState }) {
  const { t } = useTranslation()
  const { entry, arabic } = s

  return (
    <div className="screen screen-dispatch" onKeyDown={s.keys.onKeyDown}>
      <h1>{t('dispatch.title')}</h1>
      <StepBar step={4} />

      {/* A line started and not finished is named here, in the words of the
          thing that is missing, instead of being saved or quietly dropped. */}
      {entry.incomplete !== '' && (
        <div className="pill pill-off dispatch-incomplete" role="alert">
          {entry.incomplete}
        </div>
      )}

      {/* What is already chosen, kept in front of him while he writes the rest:
          a paper that says which item, from which chamber, how much. */}
      {entry.lines.length > 0 && (
        <div className="card dispatch-summary">
          <span className="label">{t('dispatch.chosen')}</span>
          <ul className="dispatch-summary-list">
            {entry.lines.map((line) => (
              <li key={line.batchId}>
                <span className="dispatch-summary-item">
                  {arabic ? (line.itemName ?? '') : (line.itemNameEn ?? line.itemName ?? '')}
                </span>
                <span className="dispatch-summary-meta">
                  {arabic ? line.chamberName : line.chamberNameEn || line.chamberName}
                </span>
                <span className="dispatch-summary-qty num">
                  {formatQty(line.qty)} <span className="inline-note">{t('dispatch.cartons')}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="card dispatch-entry">
        <label className="label" htmlFor="dispatch-item-field">
          {t('dispatch.nextLine')}
        </label>
        <ItemField s={s} showAll={false} />
      </div>

      <BatchCard s={s} />
      <LinesCard s={s} />
      <QtyCard s={s} />

      <button type="button" className="tap tap-secondary" disabled={!entry.canAddLine} onClick={entry.addLine}>
        {t('dispatch.addLine')}
      </button>

      {entry.lines.length > 0 && (
        <div className="card">
          <div className="row-between">
            <span className="label">{t('dispatch.total')}</span>
            <span className="value-lg">{formatQty(entry.dispatchTotal)}</span>
          </div>
        </div>
      )}

      <HeaderFields s={s} />
      <ActionBar s={s} />
    </div>
  )
}
