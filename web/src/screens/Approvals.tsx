/**
 * The approvals list the office works through: every dispatch a storekeeper
 * recorded that is waiting for a decision.
 *
 * On a phone this is the whole job, so a card has to be enough to decide from:
 * the permit and its cartons, the item, the chamber it leaves, where it is going,
 * who asked, and how long it has waited. The decision itself is asked for once
 * more, with the document's lines and their expiry dates in front of him, and a
 * refusal can carry a reason.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MOCKS_ENABLED, decide, fetchPendingApprovals, fetchPermit, isMock, type PermitLine, type PendingApproval } from '../api'
import { asShot } from './shared'
import { formatDate, formatQty, hoursSince } from '../ui'
import { errorTextFor } from '../error-messages'

/** The decision asked for a second time, with the document in front of him. */
function DecisionSheet({
  row,
  action,
  onCancel,
  onConfirm,
  busy,
  failure,
}: {
  row: PendingApproval
  action: 'approve' | 'reject'
  onCancel: () => void
  onConfirm: (reason: string) => void
  busy: boolean
  failure: string | null
}) {
  const { t } = useTranslation()
  const [reason, setReason] = useState('')
  // The lines, with the expiry of each batch: the queue row names the items and
  // the chambers, but the dates live on the permit itself, so they are read when
  // the sheet opens rather than for every card on the list.
  const [lines, setLines] = useState<PermitLine[] | null>(null)
  useEffect(() => {
    let live = true
    if (row.kind !== 'permit') return
    fetchPermit(row.id)
      .then((answer) => {
        if (live) setLines(answer.lines)
      })
      .catch(() => {
        if (live) setLines([])
      })
    return () => {
      live = false
    }
  }, [row.id, row.kind])

  return (
    <div className="card approve-sheet">
      <div className="row-between">
        <span className="value-lg">{t(action === 'approve' ? 'approvals.confirmApprove' : 'approvals.confirmReject')}</span>
        <button type="button" className="tap tap-secondary tap-small" onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
      <p className="muted">{t('approvals.confirmBody', { permit: row.permitNo, qty: formatQty(row.qty) })}</p>

      {lines !== null && lines.length > 0 && (
        <ul className="approve-lines">
          {lines.map((line) => (
            <li key={line.id}>
              <span className="approve-line-item">{line.itemNameAr}</span>
              <span className="approve-line-meta" dir="ltr">
                {line.chamberCode}
              </span>
              <span className="approve-line-qty num">
                {formatQty(line.qty)} <span className="inline-note">{t('approvals.cartons')}</span>
              </span>
              <span className="approve-line-expiry">
                {t('approvals.expiry')}{' '}
                <span dir="ltr">{line.expiryDate === null ? '—' : formatDate(line.expiryDate)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}

      <label className="field">
        <span>
          {t(action === 'reject' ? 'approvals.reasonReject' : 'approvals.reasonApprove')}
        </span>
        <input value={reason} onChange={(event) => setReason(event.target.value)} placeholder={t('approvals.reasonHint')} />
      </label>

      {failure !== null && <p className="form-error">{failure}</p>}

      <div className="row-actions">
        <button
          type="button"
          className={action === 'approve' ? 'tap tap-primary' : 'tap tap-danger'}
          disabled={busy}
          onClick={() => onConfirm(reason.trim())}
        >
          {t(action === 'approve' ? 'approvals.approveNow' : 'approvals.rejectNow')}
        </button>
        <button type="button" className="tap tap-secondary" onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </div>
  )
}

export function ApprovalsScreen() {
  const { t } = useTranslation()
  const [rows, setRows] = useState<PendingApproval[]>([])
  const [load, setLoad] = useState<'loading' | 'ready' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)
  /** Why the last decision did not land, in the screen's own words. */
  const [failure, setFailure] = useState<string | null>(null)
  /** The decision being asked about a second time, and which way it goes. */
  const [asking, setAsking] = useState<{ row: PendingApproval; action: 'approve' | 'reject' } | null>(null)
  const [busy, setBusy] = useState(false)
  // ?done=approve / ?done=reject hold the confirmation for a screenshot.
  const [done, setDone] = useState<string | null>(() => {
    const asked = new URLSearchParams(window.location.search).get('done')
    return asked === 'approve' || asked === 'reject' ? (asked === 'approve' ? 'approvals.approved' : 'approvals.rejected') : null
  })
  useEffect(() => {
    let live = true
    setLoad('loading')
    fetchPendingApprovals()
      .then(asShot)
      .then((next) => {
        if (!live) return
        setRows(next)
        setLoad('ready')
      })
      .catch(() => {
        if (live) setLoad('error')
      })
    return () => {
      live = false
    }
  }, [attempt])
  useEffect(() => {
    if (!done || new URLSearchParams(window.location.search).has('done')) return
    const timer = window.setTimeout(() => setDone(null), 2800)
    return () => window.clearTimeout(timer)
  }, [done])
  /**
   * A decision that the server refuses used to reject into nothing: the row
   * stayed and no word was said, so the person pressed again and again. It now
   * says why, in the same slot the confirmation uses, and leaves the row alone.
   */
  async function act(kind: 'permit' | 'submission', id: string, action: 'approve' | 'reject', reason?: string) {
    setFailure(null)
    setBusy(true)
    try {
      await decide(kind, id, action, reason)
    } catch (error) {
      setFailure(t('approvals.failed', { reason: errorTextFor(error) }))
      setBusy(false)
      return
    }
    setRows((current) => current.filter((row) => row.id !== id))
    setDone(action === 'approve' ? 'approvals.approved' : 'approvals.rejected')
    setAsking(null)
    setBusy(false)
  }
  return (
    <div className="screen">
      <h1>{t('approvals.title')}</h1>
      <p className="muted">{t('approvals.lead')}</p>

      {load === 'loading' && (
        <>
          <p className="muted">{t('approvals.loading')}</p>
          <div className="list" aria-hidden="true">
            <div className="skeleton" />
            <div className="skeleton" />
          </div>
        </>
      )}

      {load === 'error' && (
        <div className="error-state">
          <div className="error-title">{t('approvals.errorTitle')}</div>
          <p>{t('approvals.errorBody')}</p>
          <button type="button" className="tap tap-secondary" onClick={() => setAttempt((n) => n + 1)}>
            {t('approvals.retry')}
          </button>
        </div>
      )}

      {/* One line, in the same slot the summary uses, so the confirmation never
          covers a card and nothing on the screen jumps when it appears. */}
      {load === 'ready' && done && <p className="done-line">{`\u2713 ${t(done)}`}</p>}
      {failure !== null && (
        <p className="form-error" role="alert">
          {failure}
        </p>
      )}
      {load === 'ready' && !done && rows.length > 0 && (
        <p className="muted">
          {t('approvals.summary', {
            count: rows.length,
            hours: Math.max(...rows.map((row) => hoursSince(row.createdAt))),
          })}
        </p>
      )}

      {load === 'ready' && rows.length === 0 && (
        <div className="empty">
          <div className="empty-title">{t('approvals.empty')}</div>
          <p>{t('approvals.emptyHint')}</p>
        </div>
      )}

      {asking !== null ? (
        <DecisionSheet
          row={asking.row}
          action={asking.action}
          busy={busy}
          failure={failure}
          onCancel={() => {
            setAsking(null)
            setFailure(null)
          }}
          onConfirm={(reason) => void act(asking.row.kind, asking.row.id, asking.action, reason)}
        />
      ) : (
        <ul className="list">
          {rows.map((row) => (
            <li key={row.id} className="card approve-card">
              <div className="row-between">
                <span className="value-lg" dir="ltr">
                  {row.kind === 'permit' ? row.permitNo : row.batchCode}
                </span>
                <span className="value-lg">
                  {formatQty(row.qty)} <span className="inline-note">{t('approvals.cartons')}</span>
                </span>
              </div>
              <dl className="approve-facts">
                <div>
                  <dt>{t('approvals.item')}</dt>
                  <dd>{row.items.length === 0 ? '—' : row.items.join('، ')}</dd>
                </div>
                <div>
                  <dt>{t('approvals.chamber')}</dt>
                  <dd dir="ltr">{row.chambers.length === 0 ? '—' : row.chambers.join('، ')}</dd>
                </div>
                <div>
                  <dt>{t('approvals.destination')}</dt>
                  <dd>{row.destination === null || row.destination === '' ? t('approvals.noDestination') : row.destination}</dd>
                </div>
                <div>
                  <dt>{t('approvals.requester')}</dt>
                  <dd>{row.requestedBy === '' ? '—' : row.requestedBy}</dd>
                </div>
              </dl>
              <div className="muted">
                {row.kind === 'permit' ? `${t('approvals.lines', { count: row.lines })} · ` : ''}
                {t('approvals.waiting', { hours: hoursSince(row.createdAt) })}
              </div>
              <div className="row-actions">
                <button
                  type="button"
                  className="tap tap-primary"
                  onClick={() => {
                    setFailure(null)
                    setAsking({ row, action: 'approve' })
                  }}
                >
                  {t('approvals.approve')}
                </button>
                <button
                  type="button"
                  className="tap tap-danger"
                  onClick={() => {
                    setFailure(null)
                    setAsking({ row, action: 'reject' })
                  }}
                >
                  {t('approvals.reject')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
