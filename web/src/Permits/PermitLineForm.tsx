/**
 * A line onto a draft: the item, then the chamber that holds it, then how much.
 *
 * The item comes first because that is the question the storekeeper is asked on
 * the paper. A storekeeper who had to guess a quantity blind is the complaint
 * this answers: the chambers that hold the item, each with its own balance and
 * its own dates, are the choice. A line larger than the balance is allowed and
 * the balance goes negative, which the stock screens show as a problem: that is
 * the owner's rule (2026-12-10), not an oversight.
 */
import { useTranslation } from 'react-i18next'
import type { PermitDirection } from '../api'
import { Button, NumberInput, Qty, ScrollBox, formatDate, formatQty } from '../ui'
import { DIRECTIONS } from './helpers'
import type { PermitDetail } from './usePermitDetail'

export function PermitLineForm({
  permit,
  canWrite,
  batchesError,
}: {
  permit: PermitDetail
  canWrite: boolean
  /** The batch list itself did not load, which is not the same as an empty one. */
  batchesError: boolean
}) {
  const { t } = useTranslation()
  const {
    detail,
    inbound,
    stockBatches,
    stockTotal,
    itemTotal,
    itemsComplete,
    stockComplete,
    itemChoices,
    itemId,
    setItemId,
    batchId,
    setBatchId,
    qty,
    setQty,
    itemBatches,
    itemChambersFailed,
    remainingOnBatch,
    pickedBatch,
    lineDirection,
    setLineDirection,
    committedOnBatch,
    problem,
    busy,
    submitLine,
  } = permit

  if (detail === null || !canWrite || detail.permit.status !== 'draft') return null

  return (
    <>
      <h4 className="sub-title">{t('permits.addLine')}</h4>
      {!stockComplete && (
        <p className="inline-note" role="status">
          {t('permits.showingOf', { shown: stockBatches.length, total: stockTotal })}
        </p>
      )}
      {/* The item picker sweeps the catalogue now; when even the sweep could not
          reach the end, say how many it is showing rather than let an item vanish. */}
      {inbound && !itemsComplete && (
        <p className="inline-note" role="status">
          {t('permits.showingItems', { shown: itemChoices.length, total: itemTotal })}
        </p>
      )}
      {inbound || stockBatches.length > 0 ? (
        <>
          {/* The item first, then where it sits. */}
          <label className="field">
            <span>{t('permits.pickItem')}</span>
            <select
              value={itemId}
              onChange={(event) => {
                setItemId(event.target.value)
                setBatchId('')
                setQty('')
              }}
            >
              <option value="">{t(inbound ? 'permits.pickItemHintIn' : 'permits.pickItemHint')}</option>
              {itemChoices.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name} — {option.code}
                </option>
              ))}
            </select>
          </label>

          {itemId !== '' && inbound && itemBatches.length === 0 && (
            /* A chamber that never held the item has no batch, so it cannot be
               chosen here: the line needs a batch to post against. Say that
               instead of an empty table. */
            <p className="inline-note" role="status">
              {itemChambersFailed ? t('permits.batchesFailed') : t('permits.noChambersForItem')}
            </p>
          )}
          {itemId !== '' && itemBatches.length > 0 && (
            <ScrollBox>
              <table className="data-table permits-lines pick-batches table-spaced">
                <thead>
                  <tr>
                    <th>{t('permits.col.chamber')}</th>
                    <th className="col-production">{t('permits.col.production')}</th>
                    <th>{t('permits.col.expiry')}</th>
                    <th className="num">{t('permits.available')}</th>
                  </tr>
                </thead>
                <tbody>
                  {itemBatches.map((batch) => (
                    <tr
                      key={batch.batchId}
                      className={batch.batchId === batchId ? 'is-picked row-pointer' : 'row-pointer'}
                      onClick={() => {
                        setBatchId(batch.batchId)
                        setQty('')
                      }}
                    >
                      <td>
                        <label className="pick-cell">
                          <input
                            type="radio"
                            name="permit-batch"
                            checked={batch.batchId === batchId}
                            onChange={() => {
                              setBatchId(batch.batchId)
                              setQty('')
                            }}
                          />
                          <span dir="ltr">{batch.chamberName}</span>
                        </label>
                      </td>
                      <td className="col-production" dir="ltr">
                        {batch.productionDate === '' ? '—' : formatDate(batch.productionDate)}
                      </td>
                      <td dir="ltr">{batch.expiryDate === '' ? '—' : formatDate(batch.expiryDate)}</td>
                      <td className="num" dir="ltr">
                        <Qty value={remainingOnBatch(batch)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollBox>
          )}
        </>
      ) : (
        /* An empty dropdown says nothing. The batch list only carries batches
           whose balance is not zero (in stock, or short), so a chamber whose
           stock has not been imported yet looks the same as a broken screen: say
           which it is. */
        <p className="inline-note" role="status">
          {batchesError ? t('permits.batchesFailed') : t('permits.noBatches')}
        </p>
      )}
      <div className="field-row">
        <label className="field">
          <span>{t('permits.col.qty')}</span>
          <NumberInput dir="ltr" min={0} value={qty} onChange={setQty} />
        </label>
        <div className="field">
          <span>{t('permits.available')}</span>
          <strong dir="ltr">{pickedBatch === undefined ? '—' : <Qty value={remainingOnBatch(pickedBatch)} />}</strong>
        </div>
        <div className="field">
          <span>{t('permits.col.date')}</span>
          <strong dir="ltr">
            {detail.permit.permitDate === null ? '—' : formatDate(detail.permit.permitDate)}
          </strong>
        </div>
        <label className="field">
          <span>{t('permits.col.direction')}</span>
          <select
            value={lineDirection}
            onChange={(event) => setLineDirection(event.target.value as PermitDirection)}
          >
            {DIRECTIONS.map((value) => (
              <option key={value} value={value}>
                {t(`permits.direction.${value}`)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {lineDirection === 'outflow' && pickedBatch !== undefined && committedOnBatch(pickedBatch.batchId) > 0 && (
        <p className="inline-note">
          {t('permits.committedOnLine', {
            committed: formatQty(committedOnBatch(pickedBatch.batchId)),
          })}
        </p>
      )}
      {problem !== null && <p className="form-error">{problem}</p>}
      <div className="row-actions">
        <Button variant="primary" type="button" disabled={busy} onClick={() => void submitLine()}>
          {t('permits.form.addLine')}
        </Button>
      </div>
    </>
  )
}
