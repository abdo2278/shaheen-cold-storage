/**
 * The four things an admin records by hand, one at a time.
 *
 * A reversal does not delete anything: it records the opposite movement and points
 * at the one it answers, so the history stays true.
 */
import { useTranslation } from 'react-i18next'
import { Button, DateField, NumberInput, formatDate } from '../ui'
import { num } from './helpers'
import type { MovementsState } from './useMovements'

export function ActionForms({ s }: { s: MovementsState }) {
  const { t } = useTranslation()
  const {
    action,
    problem,
    busy,
    batchById,
    batchOptions,
    batchChoicesComplete,
    batchChoicesTotal,
    chamberOptions,
    itemOptions,
    openingChamber,
    setOpeningChamber,
    openingItem,
    setOpeningItem,
    openingProduction,
    setOpeningProduction,
    openingCartons,
    setOpeningCartons,
    openingBy,
    setOpeningBy,
    openingNote,
    setOpeningNote,
    returnBatch,
    setReturnBatch,
    returnQty,
    setReturnQty,
    returnDate,
    setReturnDate,
    returnNote,
    setReturnNote,
    adjustBatch,
    setAdjustBatch,
    adjustDelta,
    setAdjustDelta,
    adjustReason,
    setAdjustReason,
    adjustDate,
    setAdjustDate,
    reverseTarget,
    reverseReason,
    setReverseReason,
    submitOpening,
    submitReturn,
    submitAdjustment,
    submitReverse,
  } = s

  return (
    <>
            {action === 'opening' && (
              <>
                <p className="muted">{t('manual.opening.help')}</p>
                <label className="field">
                  <span>{t('manual.opening.chamber')}</span>
                  <select value={openingChamber} onChange={(event) => setOpeningChamber(event.target.value)}>
                    <option value="">—</option>
                    {chamberOptions.map((chamber) => (
                      <option key={chamber.id} value={chamber.id}>
                        {chamber.code} · {chamber.nameAr}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>{t('manual.opening.item')}</span>
                  <select value={openingItem} onChange={(event) => setOpeningItem(event.target.value)}>
                    <option value="">—</option>
                    {itemOptions.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.nameAr} · {item.code}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="field-row">
                  <label className="field">
                    <span>{t('manual.opening.production')}</span>
                    <DateField value={openingProduction} onChange={setOpeningProduction} />
                  </label>
                  <label className="field">
                    <span>{t('manual.opening.cartons')}</span>
                    <NumberInput
                      inputMode="decimal"
                      min="0"
                      dir="ltr"
                      value={openingCartons}
                      onChange={setOpeningCartons}
                    />
                  </label>
                </div>
                <label className="field">
                  <span>{t('manual.opening.countedBy')}</span>
                  <input value={openingBy} onChange={(event) => setOpeningBy(event.target.value)} />
                </label>
                <label className="field">
                  <span>{t('manual.opening.note')}</span>
                  <input value={openingNote} onChange={(event) => setOpeningNote(event.target.value)} />
                </label>
                {problem && <p className="form-error">{problem}</p>}
                <div className="row-actions">
                  <Button variant="primary" type="button" disabled={busy} onClick={() => void submitOpening()}>
                    {t('manual.opening.submit')}
                  </Button>
                </div>
              </>
            )}

            {action === 'return' && (
              <>
                <p className="muted">{t('manual.returnForm.help')}</p>
                {!batchChoicesComplete && (
                  <p className="inline-note" role="status">
                    {t('manual.showingOf', { shown: batchOptions.length, total: batchChoicesTotal })}
                  </p>
                )}
                {batchOptions.length === 0 ? (
                  <div className="notice">{t('manual.needBatch')}</div>
                ) : (
                  <label className="field">
                    <span>{t('manual.returnForm.batch')}</span>
                    <select value={returnBatch} onChange={(event) => setReturnBatch(event.target.value)}>
                      <option value="">—</option>
                      {batchOptions.map((batch) => (
                        <option key={batch.batchId} value={batch.batchId}>
                          {batch.itemName} · {batch.chamberName} · {formatDate(batch.expiryDate)} · {num(batch.availableQty)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="field-row">
                  <label className="field">
                    <span>{t('manual.returnForm.qty')}</span>
                    <NumberInput
                      inputMode="decimal"
                      min="0.001"
                      dir="ltr"
                      value={returnQty}
                      onChange={setReturnQty}
                    />
                  </label>
                  <label className="field">
                    <span>{t('manual.returnForm.date')}</span>
                    <DateField value={returnDate} onChange={setReturnDate} />
                  </label>
                </div>
                <label className="field">
                  <span>{t('manual.returnForm.note')}</span>
                  <input value={returnNote} onChange={(event) => setReturnNote(event.target.value)} />
                </label>
                {problem && <p className="form-error">{problem}</p>}
                <div className="row-actions">
                  <Button variant="primary" type="button" disabled={busy} onClick={() => void submitReturn()}>
                    {t('manual.returnForm.submit')}
                  </Button>
                </div>
              </>
            )}

            {action === 'adjustment' && (
              <>
                <p className="muted">{t('manual.adjustmentForm.help')}</p>
                {batchOptions.length === 0 ? (
                  <div className="notice">{t('manual.needBatch')}</div>
                ) : (
                  <label className="field">
                    <span>{t('manual.adjustmentForm.batch')}</span>
                    <select value={adjustBatch} onChange={(event) => setAdjustBatch(event.target.value)}>
                      <option value="">—</option>
                      {batchOptions.map((batch) => (
                        <option key={batch.batchId} value={batch.batchId}>
                          {batch.itemName} · {batch.chamberName} · {formatDate(batch.expiryDate)} · {num(batch.availableQty)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="field-row">
                  <label className="field">
                    <span>{t('manual.adjustmentForm.delta')}</span>
                    <NumberInput
                      inputMode="decimal"
                      dir="ltr"
                      value={adjustDelta}
                      onChange={setAdjustDelta}
                    />
                  </label>
                  <label className="field">
                    <span>{t('manual.adjustmentForm.date')}</span>
                    <DateField value={adjustDate} onChange={setAdjustDate} />
                  </label>
                </div>
                <label className="field">
                  <span>{t('manual.adjustmentForm.reason')}</span>
                  <input value={adjustReason} onChange={(event) => setAdjustReason(event.target.value)} />
                </label>
                {problem && <p className="form-error">{problem}</p>}
                <div className="row-actions">
                  <Button variant="primary" type="button" disabled={busy} onClick={() => void submitAdjustment()}>
                    {t('manual.adjustmentForm.submit')}
                  </Button>
                </div>
              </>
            )}

            {action === 'reverse' && (
              <>
                <p className="muted">{t('manual.reverseForm.help')}</p>
                {reverseTarget === null ? (
                  <div className="notice">{t('manual.reverseForm.pick')}</div>
                ) : (
                  <>
                    <dl className="kv">
                      <div>
                        <dt>{t('manual.col.date')}</dt>
                        <dd dir="ltr">{formatDate(reverseTarget.movementDate)}</dd>
                      </div>
                      <div>
                        <dt>{t('manual.col.type')}</dt>
                        <dd>{t(`manual.type.${reverseTarget.type}`)}</dd>
                      </div>
                      <div>
                        <dt>{t('manual.col.cartons')}</dt>
                        <dd className="num">{num(reverseTarget.type === 'adjustment' ? reverseTarget.qtyDelta : reverseTarget.qty)}</dd>
                      </div>
                      <div>
                        <dt>{t('manual.col.item')}</dt>
                        <dd>{batchById.get(reverseTarget.batchId)?.itemName ?? '—'}</dd>
                      </div>
                    </dl>
                    <label className="field">
                      <span>{t('manual.reverseForm.reason')}</span>
                      <input value={reverseReason} onChange={(event) => setReverseReason(event.target.value)} />
                    </label>
                  </>
                )}
                {problem && <p className="form-error">{problem}</p>}
                <div className="row-actions">
                  <Button variant="primary" type="button"
                    disabled={busy || reverseTarget === null}
                    onClick={() => void submitReverse()}>
                    {t('manual.reverseForm.submit')}
                  </Button>
                </div>
              </>
            )}
    </>
  )
}
