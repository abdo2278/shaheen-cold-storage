/**
 * The lines written so far, and what they add up to.
 *
 * The row under the cursor is the one F2 edits and Delete removes, so the keyboard
 * and the mouse act on the same row.
 */
import { useTranslation } from 'react-i18next'
import { formatDate, formatQty } from './helpers'
import type { DispatchState } from './types'

export function LinesCard({ s }: { s: DispatchState }) {
  const { t } = useTranslation()
  const { entry, arabic } = s
  const { lines, lineCursor, setLineCursor, lineTotal, removeLine } = entry
  if (lines.length === 0) return null

  return (
    <div className="card">
      <div className="row-between">
        <span className="label">{t('dispatch.lines')}</span>
        <span className="value-lg">{formatQty(lineTotal)}</span>
      </div>
      <div className="lines-grid" role="table" aria-label={t('dispatch.lines')}>
        <div className="lines-row lines-head" role="row">
          <span role="columnheader">{t('dispatch.colLine')}</span>
          <span role="columnheader">{t('dispatch.colCode')}</span>
          <span role="columnheader">{t('dispatch.colItem')}</span>
          <span role="columnheader">{t('dispatch.chamber')}</span>
          <span role="columnheader">{t('dispatch.colExpiry')}</span>
          <span role="columnheader">{t('dispatch.cartons')}</span>
          <span role="columnheader" aria-label={t('dispatch.remove')} />
        </div>
        {lines.map((line, index) => (
          <div
            key={`${line.batchId}-${index}`}
            role="row"
            tabIndex={-1}
            aria-current={index === lineCursor ? 'true' : undefined}
            className={index === lineCursor ? 'lines-row is-current' : 'lines-row'}
            onClick={() => setLineCursor(index)}
          >
            <span className="line-num" role="cell">
              <span dir="ltr">{index + 1}</span>
            </span>
            <span className="line-code" role="cell" dir="ltr">
              {line.itemCode ?? ''}
            </span>
            <span className="line-item" role="cell">
              {arabic ? line.itemName ?? '' : line.itemNameEn ?? ''}
            </span>
            <span role="cell">{arabic ? line.chamberName : line.chamberNameEn}</span>
            <span className="stamp" role="cell">
              {line.expiryDate === undefined ? '' : formatDate(line.expiryDate)}
            </span>
            <span className="line-qty" role="cell">
              {formatQty(line.qty)}
            </span>
            <button
              type="button"
              className="tap tap-secondary tap-small"
              aria-label={t('dispatch.remove')}
              onClick={(event) => {
                event.stopPropagation()
                removeLine(index)
                setLineCursor((current) => (current >= index ? Math.max(0, current - 1) : current))
              }}
            >
              {t('dispatch.remove')}
            </button>
          </div>
        ))}
      </div>
      <p className="muted">{t('dispatch.lineHint')}</p>
    </div>
  )
}
