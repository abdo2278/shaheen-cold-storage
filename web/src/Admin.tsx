/**
 * The admin's screens (plan sections 8.2.1, 7.13, 7.17 and 7.21): the approval
 * queue with bulk approve and reject, the reports, and the audit list.
 *
 * The queue is built so one screen is enough to decide: every row carries the
 * batch, what was asked for, what is actually there now, the permit, the
 * storekeeper and when it was recorded. The admin selects rows, sees the count
 * and the carton total, confirms once, and then sees exactly which items failed
 * and why, with the failures still selected.
 *
 * Nothing here orders by age: the queue is newest first, and age appears only in
 * the aging count at the top, which is a measure of the backlog and never a way
 * of choosing a batch.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  bulkApprove,
  bulkReject,
  fetchAging,
  fetchAudit,
  fetchExpiry,
  fetchKpis,
  fetchReconciliation,
  fetchPermitGaps,
  fetchQueue,
  Forbidden,
  type AgingBucket,
  type AuditRow,
  type BulkApproveResult,
  type Kpis,
  type ExpiryRow,
  type PermitGaps,
  type QueueRow,
  type Reconciliation,
} from './api'

/** DD-MM-YYYY, explicit, for the same reason the phone formats dates by hand. */
function formatDate(iso: string | undefined): string {
  if (!iso) return ''
  const [year, month, day] = iso.slice(0, 10).split('-')
  if (!year || !month || !day) return iso
  // Same isolate as the phone: in an Arabic line the hyphens are neutral, so
  // without this the date comes back as 2026-11-01 instead of 01-11-2026.
  return `\u2066${day}-${month}-${year}\u2069`
}

function formatTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return `${formatDate(date.toISOString())} ${date.toTimeString().slice(0, 5)}`
}

function hoursSince(iso: string): number {
  const then = Date.parse(iso)
  if (Number.isNaN(then)) return 0
  return Math.max(0, Math.round((Date.now() - then) / 3_600_000))
}

function useForbiddenAware<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null)
  const [forbidden, setForbidden] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const reload = useCallback(() => {
    setLoading(true)
    load()
      .then((value) => {
        setData(value)
        setError(null)
      })
      .catch((problem: unknown) => {
        if (problem instanceof Forbidden) setForbidden(true)
        else setError(problem instanceof Error ? problem.message : String(problem))
      })
      .finally(() => setLoading(false))
    // The loader is created by the caller; it is stable enough for a screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    reload()
  }, [reload])

  return { data, forbidden, error, loading, reload }
}

function ForbiddenNotice() {
  const { t } = useTranslation()
  return <p className="muted">{t('admin.forbidden')}</p>
}

export function AdminQueue() {
  const { t, i18n } = useTranslation()
  const arabic = i18n.language === 'ar'
  const { data, forbidden, error, loading, reload } = useForbiddenAware(fetchQueue)
  const rows = data ?? []

  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [note, setNote] = useState('')
  const [reason, setReason] = useState('')
  const [confirming, setConfirming] = useState<'approve' | 'reject' | null>(null)
  const [result, setResult] = useState<BulkApproveResult | { rejected: number; failed: BulkApproveResult['failed'] } | null>(null)
  const [busy, setBusy] = useState(false)

  const byChamber = useMemo(() => {
    const groups = new Map<string, QueueRow[]>()
    for (const row of rows) {
      const list = groups.get(row.warehouseCode) ?? []
      list.push(row)
      groups.set(row.warehouseCode, list)
    }
    return [...groups.entries()]
  }, [rows])

  const chosen = rows.filter((row) => selected.has(row.id))
  const cartons = chosen.reduce((sum, row) => sum + row.qtyRequested, 0)
  const oldest = rows.reduce((max, row) => Math.max(max, hoursSince(row.receivedAt)), 0)

  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const toggleChamber = (chamber: string, on: boolean) =>
    setSelected((current) => {
      const next = new Set(current)
      for (const row of rows.filter((r) => r.warehouseCode === chamber)) {
        if (on) next.add(row.id)
        else next.delete(row.id)
      }
      return next
    })

  async function decide(kind: 'approve' | 'reject') {
    setBusy(true)
    try {
      const ids = chosen.map((row) => row.id)
      const outcome =
        kind === 'approve' ? await bulkApprove(ids, note || undefined) : await bulkReject(ids, reason)
      setResult(outcome)
      // Failures stay selected so the admin can deal with them one by one.
      const failedIds = new Set(outcome.failed.map((failure) => failure.id))
      setSelected(failedIds)
      setNote('')
      setReason('')
      setConfirming(null)
      reload()
    } catch (problem) {
      setResult(null)
      setConfirming(null)
      alert(problem instanceof Error ? problem.message : String(problem))
    } finally {
      setBusy(false)
    }
  }

  if (forbidden) return <ForbiddenNotice />

  return (
    <section className="admin">
      <h1>{t('admin.queue.title')}</h1>

      <p className="muted" data-testid="queue-summary">
        {t('admin.queue.waiting', { count: rows.length, hours: oldest })}
      </p>
      {oldest >= 48 && <p className="banner-red">{t('admin.queue.late', { hours: oldest })}</p>}
      {error && <p className="banner-red">{error}</p>}
      {loading && <p className="muted">{t('admin.loading')}</p>}
      {!loading && rows.length === 0 && <p className="muted">{t('admin.queue.empty')}</p>}

      {byChamber.map(([chamber, list]) => (
        <div key={chamber} className="chamber-group">
          <div className="chamber-head">
            <h2>
              {t('admin.queue.chamber')} {chamber}
            </h2>
            <button
              type="button"
              className="ghost"
              onClick={() => toggleChamber(chamber, !list.every((row) => selected.has(row.id)))}
            >
              {list.every((row) => selected.has(row.id)) ? t('admin.queue.clearChamber') : t('admin.queue.selectChamber')}
            </button>
          </div>

          <ul className="queue-list">
            {list.map((row) => (
              <li key={row.id} className={selected.has(row.id) ? 'queue-row selected' : 'queue-row'}>
                <label className="queue-check">
                  <input type="checkbox" checked={selected.has(row.id)} onChange={() => toggle(row.id)} />
                </label>
                <div className="queue-body">
                  <div className="queue-line">
                    <strong>{arabic ? row.itemNameAr : row.itemCode}</strong>
                    {arabic && <span className="muted">{row.itemCode}</span>}
                    {row.conflictDetail?.code && (
                      <span className="pill pill-queued">
                        {t(`conflict.reasons.${row.conflictDetail.code}`, { defaultValue: row.conflictDetail.code })}
                      </span>
                    )}
                  </div>
                  <div className="queue-line">
                    <span>
                      {t('admin.queue.produced')} <span className="nowrap">{formatDate(row.productionDate)}</span> ·{' '}
                      {t('admin.queue.expires')} <span className="nowrap">{formatDate(row.expiryDate)}</span>
                    </span>
                  </div>
                  <div className="queue-line">
                    <span>
                      {t('admin.queue.asked')} <strong>{row.qtyRequested}</strong> · {t('admin.queue.available')}{' '}
                      <strong>{row.availableQty}</strong>
                    </span>
                  </div>
                  <div className="queue-line muted">
                    <span>
                      {t('admin.queue.permit')} {row.permitNo} · {row.storekeeperUsername} ·{' '}
                      {formatTime(row.receivedAt)} · {hoursSince(row.receivedAt)}h
                    </span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}

      {selected.size > 0 && (
        <div className="sticky-bar">
          <span>
            {t('admin.queue.selected', { count: selected.size, cartons })}
          </span>
          <button type="button" className="primary" onClick={() => setConfirming('approve')}>
            {t('admin.queue.approve')}
          </button>
          <button type="button" className="ghost" onClick={() => setConfirming('reject')}>
            {t('admin.queue.reject')}
          </button>
        </div>
      )}

      {confirming && (
        <div className="dialog" role="dialog" aria-modal="true">
          <h2>{confirming === 'approve' ? t('admin.queue.confirmApprove') : t('admin.queue.confirmReject')}</h2>
          <p>{t('admin.queue.selected', { count: selected.size, cartons })}</p>
          {confirming === 'approve' ? (
            <label className="field">
              <span>{t('admin.queue.note')}</span>
              <input value={note} onChange={(event) => setNote(event.target.value)} />
            </label>
          ) : (
            <label className="field">
              <span>{t('admin.queue.reason')}</span>
              <input value={reason} onChange={(event) => setReason(event.target.value)} />
            </label>
          )}
          <div className="dialog-actions">
            <button type="button" className="ghost" onClick={() => setConfirming(null)} disabled={busy}>
              {t('admin.cancel')}
            </button>
            <button
              type="button"
              className="primary"
              disabled={busy || (confirming === 'reject' && reason.trim().length < 3)}
              onClick={() => decide(confirming)}
            >
              {t('admin.confirm')}
            </button>
          </div>
        </div>
      )}

      {result && (
        <div className="result-panel">
          <h2>{t('admin.queue.result')}</h2>
          <p>
            {'approved' in result
              ? t('admin.queue.approved', { count: result.approved, cartons: result.totalQty })
              : t('admin.queue.rejected', { count: result.rejected })}
          </p>
          {result.failed.length > 0 && (
            <ul>
              {result.failed.map((failure) => (
                <li key={failure.id}>
                  <strong>{failure.code}</strong> {failure.message}
                  {failure.available !== undefined && ` (${failure.available}/${failure.requested})`}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

export function AdminReports() {
  const { t } = useTranslation()
  const today = new Date().toISOString().slice(0, 10)
  const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10)
  const kpis = useForbiddenAware(() => fetchKpis(monthAgo, today))
  const aging = useForbiddenAware(() => fetchAging(24))
  const [warehouseId, setWarehouseId] = useState('')
  const [year, setYear] = useState(new Date().getFullYear())
  const [gaps, setGaps] = useState<PermitGaps | null>(null)
  const expiry = useForbiddenAware(() => fetchExpiry(today))
  const reconciliation = useForbiddenAware(() => fetchReconciliation(today))

  if (kpis.forbidden) return <ForbiddenNotice />

  const numbers = kpis.data as Kpis | null

  return (
    <section className="admin">
      <h1>{t('admin.reports.title')}</h1>

      {numbers && (
        <div className="cards">
          <div className="card">
            <div className="label">{t('admin.reports.turnover')}</div>
            <div className="big">{numbers.turnover ?? '—'}</div>
          </div>
          <div className="card">
            <div className="label">{t('admin.reports.age')}</div>
            <div className="big">{numbers.avgAgeDays ?? '—'}</div>
          </div>
          <div className="card">
            <div className="label">{t('admin.reports.expired')}</div>
            <div className="big">{numbers.expiredValueCartons}</div>
          </div>
          <div className="card">
            <div className="label">{t('admin.reports.perDay')}</div>
            <div className="big">{numbers.dispatchPerDay}</div>
          </div>
        </div>
      )}

      <h2>{t('admin.reports.aging')}</h2>
      <table className="table">
        <thead>
          <tr>
            <th>{t('admin.reports.chamber')}</th>
            <th>{t('admin.reports.count')}</th>
            <th>{t('admin.reports.oldest')}</th>
          </tr>
        </thead>
        <tbody>
          {((aging.data as AgingBucket[] | null) ?? []).map((bucket) => (
            <tr key={bucket.warehouse ?? bucket.storekeeper ?? 'all'}>
              <td>{bucket.warehouse ?? bucket.storekeeper}</td>
              <td>{bucket.count}</td>
              <td>{bucket.oldestHours}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>{t('admin.reports.expiry')}</h2>
      <div className="table-scroll">
      <table className="table">
        <thead>
          <tr>
            <th>{t('admin.reports.produced')}</th>
            <th>{t('admin.reports.expires')}</th>
            <th>{t('admin.reports.daysLeft')}</th>
            <th>{t('admin.reports.band')}</th>
            <th>{t('admin.reports.cartons')}</th>
          </tr>
        </thead>
        <tbody>
          {((expiry.data as ExpiryRow[] | null) ?? []).map((row) => (
            <tr key={row.batchId}>
              <td>{formatDate(row.productionDate)}</td>
              <td>{formatDate(row.expiryDate)}</td>
              <td>{row.daysRemaining}</td>
              <td>{t('bandValue.' + row.band, { defaultValue: row.band })}</td>
              <td>{row.qty}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>

      <h2>{t('admin.reports.reconciliation')}</h2>
      {(() => {
        const sheet = reconciliation.data as Reconciliation | null
        if (!sheet) return null
        return (
          <>
            <p className="muted">{t('admin.reports.reconciliationNote')}</p>
            <table className="table">
              <thead>
                <tr>
                  <th>{t('admin.reports.line')}</th>
                  <th>{t('admin.reports.cartons')}</th>
                </tr>
              </thead>
              <tbody>
                <tr><td>{t('admin.reports.opening')}</td><td>{sheet.totals.opening}</td></tr>
                <tr><td>{t('admin.reports.inflow')}</td><td>{sheet.totals.inflow}</td></tr>
                <tr><td>{t('admin.reports.outflow')}</td><td>{sheet.totals.outflow}</td></tr>
                <tr><td>{t('admin.reports.adjustment')}</td><td>{sheet.totals.adjustment}</td></tr>
                <tr><td>{t('admin.reports.reversal')}</td><td>{sheet.totals.reversal}</td></tr>
                <tr><td><strong>{t('admin.reports.closing')}</strong></td><td><strong>{sheet.totals.closing}</strong></td></tr>
              </tbody>
            </table>
          </>
        )
      })()}

      <h2>{t('admin.reports.permitGaps')}</h2>
      <div className="inline-form">
        <label className="field">
          <span>{t('admin.reports.chamberId')}</span>
          <input value={warehouseId} onChange={(event) => setWarehouseId(event.target.value)} placeholder="uuid" />
        </label>
        <label className="field">
          <span>{t('admin.reports.year')}</span>
          <input
            type="number"
            value={year}
            onChange={(event) => setYear(Number(event.target.value))}
            style={{ width: '7rem' }}
          />
        </label>
        <button
          type="button"
          className="primary"
          disabled={warehouseId.length < 10}
          onClick={() => fetchPermitGaps(warehouseId, year).then(setGaps).catch(() => setGaps(null))}
        >
          {t('admin.reports.check')}
        </button>
      </div>
      {gaps && (
        <p className="muted">
          {t('admin.reports.gapResult', {
            start: gaps.sequenceStart ?? '—',
            end: gaps.sequenceEnd ?? '—',
            used: gaps.used,
            missing: gaps.missing.length,
          })}
          {gaps.missing.length > 0 && `: ${gaps.missing.join(', ')}`}
        </p>
      )}
    </section>
  )
}

export function AdminAudit() {
  const { t } = useTranslation()
  const today = new Date().toISOString().slice(0, 10)
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10)
  const [from, setFrom] = useState(weekAgo)
  const [to, setTo] = useState(today)
  const audit = useForbiddenAware(() => fetchAudit({ from, to, limit: 100 }))
  const rows = (audit.data?.data as AuditRow[] | undefined) ?? []

  if (audit.forbidden) return <ForbiddenNotice />

  return (
    <section className="admin">
      <h1>{t('admin.audit.title')}</h1>
      <div className="inline-form">
        <label className="field">
          <span>{t('admin.audit.from')}</span>
          <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </label>
        <label className="field">
          <span>{t('admin.audit.to')}</span>
          <input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </label>
        <button type="button" className="primary" onClick={audit.reload}>
          {t('admin.audit.refresh')}
        </button>
      </div>
      <p className="muted">{t('admin.audit.count', { count: audit.data?.page.total ?? rows.length })}</p>
      <table className="table">
        <thead>
          <tr>
            <th>{t('admin.audit.when')}</th>
            <th>{t('admin.audit.who')}</th>
            <th>{t('admin.audit.action')}</th>
            <th>{t('admin.audit.entity')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>{formatTime(row.occurredAt)}</td>
              <td>
                {row.actorName ?? '—'} <span className="muted">({row.roleAtTime})</span>
              </td>
              <td>{row.action}</td>
              <td>
                {row.entity} <span className="muted">{row.entityId?.slice(0, 8)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
