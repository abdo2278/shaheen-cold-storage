/**
 * The outbox: everything recorded on this phone that has not been confirmed by
 * the server, plus the conflict screen a refused offline dispatch lands on.
 */
import { useTranslation } from 'react-i18next'
import type { OutboxItem } from '../outbox'
import { formatStamp, payloadTotals, refusalText } from './shared'

/** The three reasons the quantity card is about. Anything else is not a balance
 *  problem and must not be offered «إنقاص إلى المتاح». */
const QUANTITY_REASONS = new Set(['BATCH_CHANGED', 'INSUFFICIENT_STOCK', 'BATCH_EXPIRED'])

export function ConflictScreen({
  item,
  onReduce,
  onCancel,
  onReturn,
}: {
  item: OutboxItem
  onReduce: (qty: number) => void
  onCancel: () => void
  /** A refusal that can never succeed: drop it and go back to the form. */
  onReturn: () => void
}) {
  const { t } = useTranslation()
  /* The outbox stores the whole answer body. The API answers a 409 as
     `{ error: { code, message, details } }`, and older paths answered flat, so
     both are read: reading only the flat one left every card without a reason,
     a number or a code (owner, 2026-12-14). */
  const stored = (item.conflictDetail ?? {}) as Record<string, unknown>
  const envelope = (stored.error ?? stored) as Record<string, unknown>
  const facts = (envelope.details ?? {}) as Record<string, unknown>
  const code = String(envelope.code ?? stored.code ?? facts.code ?? 'BATCH_CHANGED')
  const known = (value: unknown): number | null => {
    const number = Number(value)
    return value === undefined || value === null || Number.isNaN(number) ? null : number
  }
  const requested =
    known(facts.requestedQty) ??
    known(facts.requested) ??
    known(envelope.requested) ??
    known(stored.requested) ??
    payloadTotals(item.payload).qty
  const current =
    known(facts.currentQty) ?? known(facts.available) ?? known(envelope.available) ?? known(stored.available)
  const permitNo = String((item.payload as { permitNo?: unknown }).permitNo ?? '')

  // A permit number that is already recorded will never be accepted, so the
  // quantity card is the wrong screen: it offers to reduce a quantity that is
  // not the problem, and a retry that fails again.
  if (!QUANTITY_REASONS.has(code)) {
    return (
      <div className="screen">
        <h1 className="danger">{t('conflict.duplicate.title')}</h1>
        <p className="muted">{t('err.PERMIT_DUPLICATE', { defaultValue: t('conflict.duplicate.body') })}</p>
        {permitNo !== '' && (
          <div className="card">
            <div className="row-between">
              <span className="label">{t('dispatch.permit')}</span>
              <span className="value-lg" dir="ltr">
                {permitNo}
              </span>
            </div>
          </div>
        )}
        <button type="button" className="tap tap-primary" onClick={onReturn}>
          {t('conflict.duplicate.back')}
        </button>
      </div>
    )
  }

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
          <span>{t(`conflict.reasons.${code}`, { defaultValue: code })}</span>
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
  onRetry,
  onDrop,
}: {
  items: OutboxItem[]
  online: boolean
  onFlush: () => Promise<void>
  onRetry?: (id?: string) => Promise<void>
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
                    onClick={() => void (item.status === 'failed' && onRetry ? onRetry(item.clientUuid) : onFlush())}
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

