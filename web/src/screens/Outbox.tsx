/**
 * The outbox: everything recorded on this phone that has not been confirmed by
 * the server, plus the conflict screen a refused offline dispatch lands on.
 */
import { useTranslation } from 'react-i18next'
import type { OutboxItem } from '../outbox'
import { formatStamp, payloadTotals, refusalText } from './shared'

export function ConflictScreen({ item, onReduce, onCancel }: { item: OutboxItem; onReduce: (qty: number) => void; onCancel: () => void }) {
  const { t } = useTranslation()
  const detail = item.conflictDetail ?? {}
  /* The dispatch endpoint answers with `requested` and `available` beside the
     batch it is about (src/modules/submissions/service.ts). This screen read
     `requestedQty` and `currentQty`, the shape the older single-batch submission
     used, so every dispatch conflict showed المطلوب 0 and الحالي 0 — a storekeeper
     told the stock had changed to nothing, about a batch that had hundreds of
     cartons (owner, 2026-12-12). Both spellings are read now, and when neither
     number is in the answer the screen says the balance could not be read instead
     of printing a zero it does not know. */
  const known = (value: unknown): number | null => {
    const number = Number(value)
    return value === undefined || value === null || Number.isNaN(number) ? null : number
  }
  const requested = known(detail.requestedQty) ?? known(detail.requested) ?? payloadTotals(item.payload).qty
  const current = known(detail.currentQty) ?? known(detail.available)
  const reasonKey = String(detail.reason ?? detail.code ?? 'BATCH_CHANGED')

  return (
    <div className="screen">
      <h1 className="danger">{t('conflict.title')}</h1>
      <p className="muted">{t('conflict.body')}</p>

      <div className="card">
        <div className="row-between">
          <span className="label">{t('conflict.requested')}</span>
          <span className="value-lg">{requested}</span>
        </div>
        <div className="row-between">
          <span className="label">{t('conflict.current')}</span>
          <span className="value-lg">{current ?? t('conflict.unknown')}</span>
        </div>
        <div className="row-between">
          <span className="label">{t('conflict.reason')}</span>
          <span>{t(`conflict.reasons.${reasonKey}`)}</span>
        </div>
      </div>

      <button
        type="button"
        className="tap tap-primary"
        disabled={current === null || current <= 0}
        onClick={() => onReduce(current ?? 0)}
      >
        {t('conflict.reduce')}
      </button>
      <button type="button" className="tap tap-secondary" onClick={() => onReduce(requested)}>
        {t('conflict.refresh')}
      </button>
      <button type="button" className="tap tap-danger" onClick={onCancel}>
        {t('conflict.cancel')}
      </button>
    </div>
  )
}

export function OutboxScreen({
  items,
  online,
  onFlush,
  onDrop,
}: {
  items: OutboxItem[]
  online: boolean
  onFlush: () => Promise<void>
  onDrop: (id: string) => Promise<void>
}) {
  const { t } = useTranslation()
  const stuck = items.filter((item) => item.status === 'failed' || item.status === 'conflict').length
  return (
    <div className="screen">
      <h1>{t('nav.outbox')}</h1>

      {items.length === 0 && (
        <div className="empty">
          <div className="empty-title">{t('outbox.empty')}</div>
          <p>{t('outbox.emptyHint')}</p>
        </div>
      )}

      {items.length > 0 && <p className="muted">{t('outbox.help')}</p>}
      {stuck > 0 && <p className="pill pill-off">{t('outbox.stuck', { count: stuck })}</p>}

      {items.length > 0 && (
        <button type="button" className="tap tap-primary" disabled={!online} onClick={() => void onFlush()}>
          {t('outbox.sendAll')} ({items.length})
        </button>
      )}

      <ul className="list">
        {items.map((item) => {
          const totals = payloadTotals(item.payload)
          const stuckHere = item.status === 'failed' || item.status === 'conflict'
          return (
            <li key={item.clientUuid} className="card">
              <div className="row-between">
                <span className="value-lg" dir="ltr">
                  {String(item.payload.permitNo)}
                </span>
                <span className="value-lg">{totals.qty}</span>
              </div>
              <div className="row-between">
                <span className="muted">{t('outbox.lines', { count: totals.lines })}</span>
                <span className={`pill pill-${stuckHere ? 'off' : item.status === 'queued' ? 'queued' : 'ok'}`}>
                  {t(`outbox.status.${item.status}`)}
                </span>
              </div>
              <div className="muted">{formatStamp(item.createdAt)}</div>
              {item.status === 'failed' && (
                <>
                  <p className="muted">{refusalText(item, t)}</p>
                  <p className="muted">{t('outbox.failedHint')}</p>
                </>
              )}
              <div className="row-actions">
                {item.status !== 'conflict' && (
                  <button
                    type="button"
                    className="tap tap-primary"
                    disabled={!online}
                    onClick={() => void onFlush()}
                  >
                    {t('outbox.retry')}
                  </button>
                )}
                <button type="button" className="tap tap-danger" onClick={() => void onDrop(item.clientUuid)}>
                  {t('outbox.delete')}
                </button>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

