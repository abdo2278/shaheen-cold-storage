/**
 * The approvals list the office works through: every dispatch a storekeeper
 * recorded that is waiting for a decision.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { decide, fetchPendingApprovals, isMock, type PendingApproval } from '../api'
import { asShot } from './shared'
import { hoursSince } from '../ui'

export function ApprovalsScreen() {
  const { t } = useTranslation()
  const [rows, setRows] = useState<PendingApproval[]>([])
  const [load, setLoad] = useState<'loading' | 'ready' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)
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
  async function act(kind: 'permit' | 'submission', id: string, action: 'approve' | 'reject') {
    await decide(kind, id, action)
    setRows((current) => current.filter((row) => row.id !== id))
    setDone(action === 'approve' ? 'approvals.approved' : 'approvals.rejected')
  }
  return (
    <div className="screen">
      <h1>{t('approvals.title')}</h1>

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
      <ul className="list">
        {rows.map((row) => (
          <li key={row.id} className="card">
            <div className="row-between">
              <span className="value-lg" dir="ltr">
                {row.kind === 'permit' ? row.permitNo : row.batchCode}
              </span>
              <span className="value-lg">{row.qty}</span>
            </div>
            <div className="muted">
              {row.kind === 'permit' ? `${t('approvals.lines', { count: row.lines })} · ` : ''}
              {row.requestedBy} · {t('approvals.waiting', { hours: hoursSince(row.createdAt) })}
            </div>
            <div className="row-actions">
              <button type="button" className="tap tap-primary" onClick={() => void act(row.kind, row.id, 'approve')}>
                {t('approvals.approve')}
              </button>
              <button type="button" className="tap tap-danger" onClick={() => void act(row.kind, row.id, 'reject')}>
                {t('approvals.reject')}
              </button>
            </div>
          </li>
        ))}
      </ul>

    </div>
  )
}

