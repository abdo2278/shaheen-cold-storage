/**
 * The admin's screens: the approval queue, the reports, the audit log.
 *
 * The queue is a table with a detail panel: every row carries the permit, the
 * item, the chamber, what was asked for and what is actually there now, the
 * storekeeper and how long it has waited. The admin selects rows, sees the count
 * and the carton total, confirms once, and then sees exactly which lines failed
 * and why, with the failures still selected.
 *
 * Nothing here orders by age: the queue is newest first, and age appears only in
 * the aging line at the top, which measures the backlog and never chooses a batch.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  bulkApprove,
  bulkApprovePermits,
  bulkReject,
  bulkRejectPermits,
  fetchAging,
  fetchAudit,
  fetchAuditVerify,
  fetchChambers,
  type AuditVerify,
  type Chamber,
  fetchExpiry,
  fetchSlowMoving,
  fetchKpis,
  fetchDispatchDaily,
  fetchDispatchDailyRange,
  fetchMovementReport,
  fetchStorekeeperReport,
  downloadExport,
  fetchUsers,
  type MovementGroupBy,
  type MovementReport,
  type StorekeeperReport,
  type SlowMovingReport,
  fetchPermitGaps,
  decide as decideOne,
  fetchPermit,
  fetchQueue,
  fetchReconciliation,
  fetchSettings,
  type AgingBucket,
  type AuditRow,
  type BulkApproveResult,
  type BulkFailure,
  type ExpiryRow,
  type Kpis,
  type DispatchDailyRange,
  type DispatchDailyReport,
  type PermitGaps,
  type PermitLine,
  type QueueRow,
  type Reconciliation,
  type SettingRow,
} from './api'
import {
  DateField,
  EmptyState,
  ErrorState,
  ForbiddenNotice,
  PageHeader,
  Pager,
  Pill,
  Skeleton,
  cairoDaysAgo,
  cairoToday,
  formatDate,
  formatDateTime,
  formatQty,
  hoursSince,
  roleName,
  useAsync,
} from './ui'

export function AdminQueue() {
  const { t, i18n } = useTranslation()
  const arabic = i18n.language === 'ar'
  const load = useCallback(() => fetchQueue(), [])
  const queue = useAsync(load)
  const rows = queue.data ?? []

  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [openId, setOpenId] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [reason, setReason] = useState('')
  const [confirming, setConfirming] = useState<'approve' | 'reject' | null>(null)
  const [result, setResult] = useState<
    BulkApproveResult | { rejected: number; failed: BulkApproveResult['failed'] } | null
  >(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const open = useMemo(() => rows.find((row) => row.id === openId) ?? null, [rows, openId])
  // A permit is one document, but it is still one item in a bulk decision: the
  // server decides each permit whole, with its own lines and its own audit row.
  const chosen = rows.filter((row) => selected.has(row.id))
  const [permitLines, setPermitLines] = useState<PermitLine[]>([])
  const cartons = chosen.reduce((sum, row) => sum + row.qtyRequested, 0)
  const oldest = rows.reduce((max, row) => Math.max(max, hoursSince(row.receivedAt)), 0)

  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const allSelected = rows.length > 0 && rows.every((row) => selected.has(row.id))

  // The panel of a permit lists the lines the decision will write.
  useEffect(() => {
    if (open === null || open.kind !== 'permit') {
      setPermitLines([])
      return
    }
    let live = true
    fetchPermit(open.id)
      .then((result) => {
        if (live) setPermitLines(result.lines)
      })
      .catch(() => {
        if (live) setPermitLines([])
      })
    return () => {
      live = false
    }
  }, [open])

  async function decidePermit(action: 'approve' | 'reject') {
    if (open === null) return
    setBusy(true)
    setProblem(null)
    try {
      await decideOne('permit', open.id, action, action === 'reject' ? reason : note || undefined)
      setNote('')
      setReason('')
      setOpenId(null)
      queue.reload()
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  async function decideSelected(kind: 'approve' | 'reject') {
    const permitIds = chosen.filter((row) => row.kind === 'permit').map((row) => row.id)
    const submissionIds = chosen.filter((row) => row.kind === 'submission').map((row) => row.id)
    if (permitIds.length === 0 && submissionIds.length === 0) return
    setBusy(true)
    setProblem(null)
    try {
      const approved = { count: 0, totalQty: 0 }
      const rejected = { count: 0 }
      const failed: BulkFailure[] = []
      if (permitIds.length > 0) {
        if (kind === 'approve') {
          const outcome = await bulkApprovePermits(permitIds, note || undefined)
          approved.count += outcome.approved
          approved.totalQty += outcome.totalQty
          failed.push(...outcome.failed)
        } else {
          const outcome = await bulkRejectPermits(permitIds, reason)
          rejected.count += outcome.rejected
          failed.push(...outcome.failed)
        }
      }
      if (submissionIds.length > 0) {
        if (kind === 'approve') {
          const outcome = await bulkApprove(submissionIds, note || undefined)
          approved.count += outcome.approved
          approved.totalQty += outcome.totalQty
          failed.push(...outcome.failed)
        } else {
          const outcome = await bulkReject(submissionIds, reason)
          rejected.count += outcome.rejected
          failed.push(...outcome.failed)
        }
      }
      setResult(
        kind === 'approve'
          ? {
              bulkActionId: 'queue',
              approved: approved.count,
              failed,
              totalQty: approved.totalQty,
              auditEntries: approved.count,
            }
          : { rejected: rejected.count, failed },
      )
      setSelected(new Set(failed.map((failure) => failure.id)))
      setNote('')
      setReason('')
      setConfirming(null)
      setOpenId(null)
      queue.reload()
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
      setConfirming(null)
    } finally {
      setBusy(false)
    }
  }

  /**
   * One row decided from its own card on a phone. Approving goes straight
   * through; rejecting opens the reason dialog with this row selected, because a
   * rejection without a reason is not something the record should hold.
   */
  async function decideRow(row: QueueRow, action: 'approve' | 'reject') {
    if (action === 'reject') {
      setSelected(new Set([row.id]))
      setConfirming('reject')
      return
    }
    setBusy(true)
    setProblem(null)
    try {
      await decideOne(row.kind, row.id, 'approve', note || undefined)
      setOpenId(null)
      queue.reload()
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  if (queue.forbidden) return <ForbiddenNotice />

  return (
    <div className="page">
      <PageHeader
        title={t('queue.title')}
        sub={rows.length === 0 ? t('queue.subEmpty') : t('queue.sub', { count: rows.length, hours: oldest })}
      >
        {chosen.length > 0 && (
          <>
            <span className="inline-note">
              {t('admin.queue.selected', { count: chosen.length, cartons })}
            </span>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirming('reject')}>
              {t('queue.reject')}
            </button>
            <button
              type="button"
              className={busy ? 'btn btn-primary is-busy' : 'btn btn-primary'}
              disabled={busy}
              onClick={() => setConfirming('approve')}
            >
              {t('queue.approveSelected')}
            </button>
          </>
        )}
      </PageHeader>

      {problem && <ErrorState title={t('queue.error')} body={problem} />}
      {result && (
        <div className="panel">
          <div className="panel-body">
            <strong>{t('admin.queue.result')}</strong>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              {'approved' in result
                ? t('admin.queue.approved', { count: result.approved, cartons: result.totalQty })
                : t('admin.queue.rejected', { count: result.rejected })}
            </p>
            {result.failed.length > 0 && (
              <ul className="muted" style={{ margin: '8px 0 0' }}>
                {result.failed.map((failure) => (
                  <li key={failure.id}>
                    <strong>{failure.code}</strong> {failure.message}
                    {failure.available !== undefined && ` (${failure.available}/${failure.requested})`}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {queue.loading && <Skeleton rows={4} />}
      {queue.error && <ErrorState title={t('queue.error')} body={queue.error} onRetry={queue.reload} />}
      {!queue.loading && rows.length === 0 && (
        <EmptyState title={t('queue.empty')} body={t('queue.emptyHint')} />
      )}

      {rows.length > 0 && (
        <div className="split">
          <section className="panel queue-desk">
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: 34 }}>
                    <input
                      type="checkbox"
                      aria-label={t('queue.selectAll')}
                      checked={allSelected}
                      onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map((row) => row.id)))}
                    />
                  </th>
                  <th>{t('queue.col.permit')}</th>
                  <th>{t('admin.queue.chamber')}</th>
                  <th>{t('admin.queue.item')}</th>
                  <th className="num">{t('admin.queue.asked')}</th>
                  <th className="num">{t('admin.queue.available')}</th>
                  <th>{t('queue.col.waiting')}</th>
                  <th>{t('queue.col.state')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    aria-selected={row.id === openId}
                    onClick={() => setOpenId(row.id === openId ? null : row.id)}
                  >
                    <td onClick={(event) => event.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selected.has(row.id)}
                        aria-label={row.permitNo}
                        onChange={() => toggle(row.id)}
                      />
                    </td>
                    <td className="num" dir="ltr" style={{ fontWeight: 600 }}>
                      {row.permitNo}
                    </td>
                    <td dir="ltr">
                      {row.kind === 'permit' ? (
                        <span className="muted">{t('approvals.lines', { count: row.lineCount })}</span>
                      ) : (
                        row.warehouseCode
                      )}
                    </td>
                    <td>{row.kind === 'permit' ? t('admin.queue.permitLines') : arabic ? row.itemNameAr : row.itemCode}</td>
                    <td className="num">{row.qtyRequested}</td>
                    <td className="num">{row.kind === 'permit' ? '—' : row.availableQty}</td>
                    <td>
                      {t('admin.approvals.waiting', { hours: hoursSince(row.receivedAt) })}
                    </td>
                    <td>
                      {row.conflictDetail?.code ||
                      (row.kind === 'submission' && row.qtyRequested > row.availableQty) ? (
                        <Pill
                          tone={
                            row.conflictDetail?.code === undefined || row.conflictDetail.code === 'INSUFFICIENT_STOCK'
                              ? 'warn'
                              : 'bad'
                          }
                        >
                          {t(`conflict.reasons.${row.conflictDetail?.code ?? 'INSUFFICIENT_STOCK'}`, {
                            defaultValue: 'INSUFFICIENT_STOCK',
                          })}
                        </Pill>
                      ) : (
                        <Pill tone="warn">{t('queue.state.pending')}</Pill>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {/* On a phone the table clipped its own left columns, which put the
              permit number and the checkbox off screen and made selection
              impossible. The queue is cards there, and the decision sits in the
              card it belongs to. */}
          <section className="panel queue-phone">
            <ul className="queue-cards">
              {rows.map((row) => (
                <li key={row.id} className="queue-card">
                  <div className="row-between">
                    <label className="queue-pick">
                      <input
                        type="checkbox"
                        checked={selected.has(row.id)}
                        aria-label={row.permitNo}
                        onChange={() => toggle(row.id)}
                      />
                      <span dir="ltr">{row.permitNo}</span>
                    </label>
                    <span className="value-lg">{row.qtyRequested}</span>
                  </div>
                  <div className="ci-sub muted">
                    {row.kind === 'permit'
                      ? `${t('approvals.lines', { count: row.lineCount })} · ${t('admin.queue.permitLines')}`
                      : `${row.warehouseCode} · ${arabic ? row.itemNameAr : row.itemCode}`}
                    {' · '}
                    {t('admin.approvals.waiting', { hours: hoursSince(row.receivedAt) })}
                  </div>
                  {row.conflictDetail?.code && (
                    <div className="notice">
                      {t(`conflict.reasons.${row.conflictDetail.code}`, {
                        defaultValue: row.conflictDetail.code,
                      })}
                    </div>
                  )}
                  <div className="row-actions">
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ flex: 1 }}
                      disabled={busy}
                      onClick={() => void decideRow(row, 'approve')}
                    >
                      {t('queue.approve')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      style={{ flex: 1 }}
                      disabled={busy}
                      onClick={() => void decideRow(row, 'reject')}
                    >
                      {t('queue.reject')}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <aside className="panel">
            {!open && (
              <div className="panel-body">
                <p className="muted" style={{ margin: 0 }}>
                  {t('queue.selectHint')}
                </p>
              </div>
            )}
            {open && (
              <>
                <div className="panel-head">
                  <span className="panel-title">
                    {t('queue.detail')} <span dir="ltr">{open.permitNo}</span>
                  </span>
                </div>
                <div className="panel-body sheet-body" key={open.id}>
                  {open.kind === 'permit' ? (
                    <>
                      <dl className="kv">
                        <dt>{t('queue.col.permit')}</dt>
                        <dd dir="ltr">{open.permitNo}</dd>
                        <dt>{t('admin.queue.lines')}</dt>
                        <dd>{open.lineCount}</dd>
                        <dt>{t('admin.queue.asked')}</dt>
                        <dd>{open.qtyRequested}</dd>
                        <dt>{t('admin.queue.receiver')}</dt>
                        <dd>{open.receiverName ?? '—'}</dd>
                        <dt>{t('admin.queue.storekeeper')}</dt>
                        <dd dir="ltr">{open.storekeeperUsername}</dd>
                        <dt>{t('admin.audit.when')}</dt>
                        <dd dir="ltr">{formatDateTime(open.receivedAt)}</dd>
                      </dl>
                      {open.conflictDetail?.code && (
                        <div className="notice">
                          {t(`conflict.reasons.${open.conflictDetail.code}`, { defaultValue: open.conflictDetail.code })}
                        </div>
                      )}
                      <ul className="lines-list">
                        {permitLines.map((line) => (
                          <li key={line.id}>
                            <span>
                              {t('dispatch.line', {
                                chamber: line.chamberCode,
                                qty: formatQty(line.qty),
                              })}
                            </span>
                            <span className="muted" dir="ltr">
                              {line.itemCode}
                            </span>
                          </li>
                        ))}
                      </ul>
                      {problem && <div className="notice">{problem}</div>}
                      <label className="field">
                        <span>{t('admin.queue.permitNote')}</span>
                        <input value={note} onChange={(event) => setNote(event.target.value)} />
                      </label>
                      <label className="field">
                        <span>{t('admin.queue.permitReason')}</span>
                        <input value={reason} onChange={(event) => setReason(event.target.value)} />
                      </label>
                      <div className="row-actions">
                        <button
                          type="button"
                          className={busy ? 'btn btn-primary is-busy' : 'btn btn-primary'}
                          style={{ flex: 1 }}
                          disabled={busy}
                          onClick={() => void decidePermit('approve')}
                        >
                          {t('queue.approve')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger"
                          style={{ flex: 1 }}
                          disabled={busy || reason.trim().length < 3}
                          onClick={() => void decidePermit('reject')}
                        >
                          {t('queue.reject')}
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                  <dl className="kv">
                    <dt>{t('admin.queue.item')}</dt>
                    <dd>{arabic ? open.itemNameAr : open.itemCode}</dd>
                    <dt>{t('admin.queue.chamber')}</dt>
                    <dd dir="ltr">{open.warehouseCode}</dd>
                    <dt>{t('admin.queue.produced')}</dt>
                    <dd dir="ltr">{formatDate(open.productionDate)}</dd>
                    <dt>{t('admin.queue.expires')}</dt>
                    <dd dir="ltr">{formatDate(open.expiryDate)}</dd>
                    <dt>{t('admin.queue.asked')}</dt>
                    <dd>{open.qtyRequested}</dd>
                    <dt>{t('admin.queue.available')}</dt>
                    <dd>{open.availableQty}</dd>
                    <dt>{t('admin.queue.receiver')}</dt>
                    <dd>{open.receiverName ?? '—'}</dd>
                    <dt>{t('admin.queue.storekeeper')}</dt>
                    <dd dir="ltr">{open.storekeeperUsername}</dd>
                    <dt>{t('admin.audit.when')}</dt>
                    <dd dir="ltr">{formatDateTime(open.receivedAt)}</dd>
                  </dl>
                  {open.conflictDetail?.code && (
                    <div className="notice">
                      {t(`conflict.reasons.${open.conflictDetail.code}`, { defaultValue: open.conflictDetail.code })}
                    </div>
                  )}
                  <div className="row-actions">
                    <button
                      type="button"
                      className={busy ? 'btn btn-primary is-busy' : 'btn btn-primary'}
                      style={{ flex: 1 }}
                      disabled={busy}
                      onClick={() => void decideRow(open, 'approve')}
                    >
                      {t('queue.approve')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      style={{ flex: 1 }}
                      disabled={busy}
                      onClick={() => setConfirming('reject')}
                    >
                      {t('queue.reject')}
                    </button>
                  </div>
                    </>
                  )}
                </div>
              </>
            )}
          </aside>
        </div>
      )}

      {confirming && (
        <div className="dialog" role="dialog" aria-modal="true">
          <div className="panel" style={{ maxWidth: 440, margin: '0 auto', width: '100%' }}>
            <div className="panel-head">
              <span className="panel-title">
                {confirming === 'approve' ? t('admin.queue.confirmApprove') : t('admin.queue.confirmReject')}
              </span>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <p className="muted" style={{ margin: 0 }}>
                {t('admin.queue.selected', { count: chosen.length, cartons })}
              </p>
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
                <button type="button" className="btn btn-ghost" onClick={() => setConfirming(null)} disabled={busy}>
                  {t('admin.cancel')}
                </button>
                <button
                  type="button"
                  className={busy ? 'btn btn-primary is-busy' : 'btn btn-primary'}
                  disabled={busy || (confirming === 'reject' && reason.trim().length < 3)}
                  onClick={() => void decideSelected(confirming)}
                >
                  {t('admin.confirm')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/** One day's sheet: the same numbers as a phone list and as a desk table. */
function DailySheetBody({ report }: { report: DispatchDailyReport }) {
  const { t } = useTranslation()
  return (
    <>
            <ul className="list-plain daily-phone no-print">
              {report.rows.map((row) => (
                <li key={`${row.itemCode}-${row.productionDate}`}>
                  <div className="ci-main">
                    <span>{row.itemNameAr}</span>
                    <span className="inline-note" dir="ltr">
                      {row.itemCode}
                    </span>
                  </div>
                  <div className="ci-sub">
                    {t('admin.reports.produced')}{' '}
                    <span className="stamp" dir="ltr">
                      {formatDate(row.productionDate)}
                    </span>
                  </div>
                  <dl>
                    <dt>{t('admin.reports.daily.inflow')}</dt>
                    <dd dir="ltr">{formatQty(row.inflow)}</dd>
                    <dt>{t('admin.reports.daily.outflow')}</dt>
                    <dd dir="ltr">{formatQty(row.outflow)}</dd>
                    <dt>{t('admin.reports.daily.returned')}</dt>
                    <dd dir="ltr">{formatQty(row.returned)}</dd>
                    <dt>{t('admin.reports.daily.total')}</dt>
                    <dd dir="ltr">{formatQty(row.total)}</dd>
                  </dl>
                </li>
              ))}
              <li>
                <div className="ci-main">
                  <span>{t('admin.reports.daily.sum')}</span>
                </div>
                <dl>
                  <dt>{t('admin.reports.daily.inflow')}</dt>
                  <dd dir="ltr">{formatQty(report.totals.inflow)}</dd>
                  <dt>{t('admin.reports.daily.outflow')}</dt>
                  <dd dir="ltr">{formatQty(report.totals.outflow)}</dd>
                  <dt>{t('admin.reports.daily.returned')}</dt>
                  <dd dir="ltr">{formatQty(report.totals.returned)}</dd>
                  <dt>{t('admin.reports.daily.total')}</dt>
                  <dd dir="ltr">{formatQty(report.totals.total)}</dd>
                </dl>
              </li>
            </ul>
            <div className="table-scroll daily-desk">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('admin.reports.daily.item')}</th>
                    <th>{t('admin.reports.produced')}</th>
                    <th className="num">{t('admin.reports.daily.inflow')}</th>
                    <th className="num">{t('admin.reports.daily.outflow')}</th>
                    <th className="num">{t('admin.reports.daily.returned')}</th>
                    <th className="num">{t('admin.reports.daily.total')}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.rows.map((row) => (
                    <tr key={`${row.itemCode}-${row.productionDate}`}>
                      <td>
                        <div>{row.itemNameAr}</div>
                        <div className="inline-note" dir="ltr">
                          {row.itemCode}
                        </div>
                      </td>
                      <td dir="ltr">{formatDate(row.productionDate)}</td>
                      <td className="num" dir="ltr">
                        {formatQty(row.inflow)}
                      </td>
                      <td className="num" dir="ltr">
                        {formatQty(row.outflow)}
                      </td>
                      <td className="num" dir="ltr">
                        {formatQty(row.returned)}
                      </td>
                      <td className="num" dir="ltr">
                        {formatQty(row.total)}
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td colSpan={2}>{t('admin.reports.daily.sum')}</td>
                    <td className="num" dir="ltr">
                      {formatQty(report.totals.inflow)}
                    </td>
                    <td className="num" dir="ltr">
                      {formatQty(report.totals.outflow)}
                    </td>
                    <td className="num" dir="ltr">
                      {formatQty(report.totals.returned)}
                    </td>
                    <td className="num" dir="ltr">
                      {formatQty(report.totals.total)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
    </>
  )
}

export function AdminReports({
  onOpenBatch,
}: {
  /** Open a batch on the stock screen. The expiry row names an item and an
   *  expiry date, and one item with one expiry date is one batch, so the two
   *  fields are enough to land on it. */
  onOpenBatch?: (target: { itemId: string; expiryDate: string }) => void
} = {}) {
  const { t } = useTranslation()
  const today = cairoToday()
  const monthAgo = cairoDaysAgo(30)
  const loadKpis = useCallback(() => fetchKpis(monthAgo, today), [monthAgo, today])
  const loadAging = useCallback(() => fetchAging(24), [])
  const loadExpiry = useCallback(() => fetchExpiry(today), [today])
  const loadSlow = useCallback(() => fetchSlowMoving(today), [today])
  const loadReconciliation = useCallback(() => fetchReconciliation(today), [today])
  const kpis = useAsync(loadKpis)
  const aging = useAsync(loadAging)
  const expiry = useAsync(loadExpiry)
  const slow = useAsync(loadSlow)
  const reconciliation = useAsync(loadReconciliation)
  const [warehouseId, setWarehouseId] = useState('')
  const chambers = useAsync(useCallback(() => fetchChambers(), []))
  const [year, setYear] = useState(new Date().getFullYear())
  const [gaps, setGaps] = useState<PermitGaps | null>(null)

  // The sheet carries the company's own name, which is a setting, never a
  // constant in the code.
  const loadSettings = useCallback(() => fetchSettings(), [])
  const settings = useAsync(loadSettings)
  const companyName = useMemo(() => {
    const rows = (settings.data as SettingRow[] | null) ?? []
    const row = rows.find((item) => item.key === 'company.name')
    return row === undefined ? '' : String(row.value)
  }, [settings.data])

  if (kpis.forbidden) return <ForbiddenNotice />

  const numbers = kpis.data as Kpis | null
  const sheet = reconciliation.data as Reconciliation | null
  // A panel with nothing in it is left off the sheet: an empty box under a title
  // reads as a field waiting to be filled, not as "there is nothing here".
  const expiryRows = (expiry.data as ExpiryRow[] | null) ?? []
  const agingRows = (aging.data as AgingBucket[] | null) ?? []
  const slowReport = (slow.data as SlowMovingReport | null) ?? { days: 60, rows: [] }

  // The movement report and the storekeeper report are read on demand: they take
  // a range the admin chooses, so nothing is fetched until it is asked for.
  const [groupBy, setGroupBy] = useState<MovementGroupBy>('day')
  const [movementReport, setMovementReport] = useState<MovementReport | null>(null)
  const [reportProblem, setReportProblem] = useState<string | null>(null)
  const [keeperId, setKeeperId] = useState('')
  const [keeperReport, setKeeperReport] = useState<StorekeeperReport | null>(null)

  // The movement report and the storekeeper report read the period the admin
  // picks, chosen the same way as the daily sheet: one day, or a range of days.
  const [reportMode, setReportMode] = useState<'day' | 'range'>('range')
  const [reportDay, setReportDay] = useState(today)
  const [reportFrom, setReportFrom] = useState(monthAgo)
  const [reportTo, setReportTo] = useState(today)
  const period = reportMode === 'day' ? { from: reportDay, to: reportDay } : { from: reportFrom, to: reportTo }

  // The owner's daily sheet: one row per item and production date, read for a
  // single day he picks, so a storekeeper can reconcile the paper of that day.
  const [dayDate, setDayDate] = useState(today)
  const [daily, setDaily] = useState<DispatchDailyReport | null>(null)
  // A range prints the same sheet for each day that had movements, one page each.
  const [dailyMode, setDailyMode] = useState<'day' | 'range'>('day')
  const [fromDate, setFromDate] = useState(today)
  const [toDate, setToDate] = useState(today)
  const [dailyRange, setDailyRange] = useState<DispatchDailyRange | null>(null)

  /** من بعد إلى is not a range: say so instead of asking the server for nothing. */
  function rangeProblem(from: string, to: string): boolean {
    if (from <= to) return false
    setReportProblem(t('admin.reports.rangeInverted'))
    return true
  }

  async function readDaily() {
    setReportProblem(null)
    if (dailyMode === 'range' && rangeProblem(fromDate, toDate)) return
    try {
      if (dailyMode === 'range') {
        setDailyRange(await fetchDispatchDailyRange(fromDate, toDate))
        setDaily(null)
        return
      }
      setDaily(await fetchDispatchDaily(dayDate))
      setDailyRange(null)
    } catch (failure) {
      setDaily(null)
      setDailyRange(null)
      setReportProblem(failure instanceof Error ? failure.message : String(failure))
    }
  }
  const people = useAsync(useCallback(() => fetchUsers({}), []))

  async function readMovementReport() {
    setReportProblem(null)
    if (rangeProblem(period.from, period.to)) return
    try {
      setMovementReport(await fetchMovementReport({ from: period.from, to: period.to, groupBy }))
    } catch (failure) {
      setMovementReport(null)
      setReportProblem(failure instanceof Error ? failure.message : String(failure))
    }
  }

  /**
   * Printing reads the sheet for the range on screen first, then prints.
   *
   * It used to call window.print() straight away, so the paper showed whatever
   * had been read last - the "fixed report" the owner saw - and never the range
   * he had just picked.
   */
  async function printSheet() {
    await readDaily()
    if (movementReport !== null) await readMovementReport()
    if (keeperReport !== null) await readKeeperReport()
    // Let the state above land in the page before the paper is taken.
    await new Promise((resolve) => setTimeout(resolve, 300))
    window.print()
  }

  /**
   * تنزيل إكسل: the workbook holds the same rows as the screen, over the range
   * chosen here, so what he keeps in the file is what he was just reading.
   */
  async function exportWorkbook(path: string, fallbackName: string) {
    setReportProblem(null)
    try {
      await downloadExport(path, fallbackName)
    } catch (failure) {
      setReportProblem(failure instanceof Error ? failure.message : String(failure))
    }
  }

  function exportDaily() {
    const from = dailyMode === 'day' ? dayDate : fromDate
    const to = dailyMode === 'day' ? dayDate : toDate
    if (rangeProblem(from, to)) return
    void exportWorkbook(`/exports/dispatch-daily.xlsx?from=${from}&to=${to}`, `daily-${from}-${to}.xlsx`)
  }

  /** التقرير الإداري اليومي as a workbook: the same day the page is showing. */
  function exportDailyManagement() {
    void exportWorkbook(
      `/exports/daily-management.xlsx?date=${dayDate}`,
      `daily-management-${dayDate}.xlsx`,
    )
  }

  /** The ledger for the period chosen here, line by line rather than grouped. */
  function exportLedger() {
    if (rangeProblem(period.from, period.to)) return
    void exportWorkbook(
      `/exports/ledger.xlsx?from=${period.from}&to=${period.to}`,
      `ledger-${period.from}-${period.to}.xlsx`,
    )
  }

  function exportMovements() {
    if (rangeProblem(period.from, period.to)) return
    void exportWorkbook(
      `/exports/movements.xlsx?from=${period.from}&to=${period.to}&groupBy=${groupBy}`,
      `movements-${period.from}-${period.to}.xlsx`,
    )
  }

  async function readKeeperReport() {
    if (keeperId === '') {
      setReportProblem(t('admin.reports.pickStorekeeper'))
      return
    }
    setReportProblem(null)
    if (rangeProblem(period.from, period.to)) return
    try {
      setKeeperReport(await fetchStorekeeperReport(keeperId, period.from, period.to))
    } catch (failure) {
      setKeeperReport(null)
      setReportProblem(failure instanceof Error ? failure.message : String(failure))
    }
  }

  return (
    <div className="page">
      {/* Printed at the top of the sheet and nowhere else. */}
      <div className="print-head">
        <div className="print-brand">{companyName === '' ? t('app.short') : companyName}</div>
        <div className="print-title">{t('admin.reports.title')}</div>
        <div className="print-date" dir="ltr">
          {formatDate(today)}
        </div>
      </div>
      <PageHeader title={t('admin.reports.title')} sub={t('overview.sub')}>
        <button type="button" className="btn btn-ghost no-print" onClick={() => void printSheet()}>
          {t('admin.reports.print')}
        </button>
        {/* The two snapshots are read as of today on this screen, so the file is too. */}
        <button
          type="button"
          className="btn btn-ghost no-print"
          onClick={() => void exportWorkbook(`/exports/stock.xlsx?asOf=${today}`, `stock-${today}.xlsx`)}
        >
          {t('admin.reports.excelStock')}
        </button>
        <button
          type="button"
          className="btn btn-ghost no-print"
          onClick={() => void exportWorkbook(`/exports/expiry.xlsx?asOf=${today}`, `expiry-${today}.xlsx`)}
        >
          {t('admin.reports.excelExpiry')}
        </button>
      </PageHeader>

      {numbers && (
        <div className="stats">
          <div className="stat">
            <span className="stat-label">{t('admin.reports.turnover')}</span>
            <span className="stat-value">{numbers.turnover ?? '—'}</span>
          </div>
          <div className="stat">
            <span className="stat-label">{t('admin.reports.age')}</span>
            <span className="stat-value">{numbers.avgAgeDays ?? '—'}</span>
          </div>
          <div className="stat">
            <span className="stat-label">{t('admin.reports.expired')}</span>
            <span className="stat-value">{formatQty(numbers.expiredValueCartons)}</span>
          </div>
          <div className="stat">
            <span className="stat-label">{t('admin.reports.perDay')}</span>
            <span className="stat-value">{numbers.dispatchPerDay}</span>
          </div>
        </div>
      )}

      <div className="reports-layout">
        <aside className="reports-side no-print">
          <section className="panel">
            <div className="panel-head">
              <span className="panel-title">{t('admin.reports.daily.title')}</span>
            </div>
            <div className="panel-body">
              <div className="side-fields">
                <label className="field">
                  <span className="label">{t('admin.reports.daily.mode')}</span>
                  <select
                    className="input"
                    value={dailyMode}
                    onChange={(event) => setDailyMode(event.target.value === 'range' ? 'range' : 'day')}
                  >
                    <option value="day">{t('admin.reports.daily.modeDay')}</option>
                    <option value="range">{t('admin.reports.daily.modeRange')}</option>
                  </select>
                </label>
                {dailyMode === 'day' ? (
                  <label className="field">
                    <span className="label">{t('admin.reports.daily.day')}</span>
                    <DateField value={dayDate} onChange={setDayDate} />
                  </label>
                ) : (
                  <>
                    <label className="field">
                      <span className="label">{t('admin.reports.daily.from')}</span>
                      <DateField value={fromDate} onChange={setFromDate} />
                    </label>
                    <label className="field">
                      <span className="label">{t('admin.reports.daily.to')}</span>
                      <DateField value={toDate} onChange={setToDate} />
                    </label>
                  </>
                )}
                <button type="button" className="btn btn-primary" onClick={() => void readDaily()}>
                  {t('admin.reports.daily.read')}
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => void exportDaily()}>
                  {t('admin.reports.excel')}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => void exportDailyManagement()}
                >
                  {t('admin.reports.excelDailyManagement')}
                </button>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <span className="panel-title">{t('admin.reports.movementsTitle')}</span>
            </div>
            <div className="panel-body">
              <div className="side-fields">
                <label className="field">
                  <span className="label">{t('admin.reports.daily.mode')}</span>
                  <select
                    className="input"
                    value={reportMode}
                    onChange={(event) => setReportMode(event.target.value === 'day' ? 'day' : 'range')}
                  >
                    <option value="day">{t('admin.reports.daily.modeDay')}</option>
                    <option value="range">{t('admin.reports.daily.modeRange')}</option>
                  </select>
                </label>
                {reportMode === 'day' ? (
                  <label className="field">
                    <span className="label">{t('admin.reports.daily.day')}</span>
                    <DateField value={reportDay} onChange={setReportDay} />
                  </label>
                ) : (
                  <>
                    <label className="field">
                      <span className="label">{t('admin.reports.daily.from')}</span>
                      <DateField value={reportFrom} onChange={setReportFrom} />
                    </label>
                    <label className="field">
                      <span className="label">{t('admin.reports.daily.to')}</span>
                      <DateField value={reportTo} onChange={setReportTo} />
                    </label>
                  </>
                )}
                <label className="field">
                  <span>{t('admin.reports.groupBy')}</span>
                  <select value={groupBy} onChange={(event) => setGroupBy(event.target.value as MovementGroupBy)}>
                    {(['day', 'item', 'warehouse', 'type', 'destination'] as MovementGroupBy[]).map((value) => (
                      <option key={value} value={value}>
                        {t(`admin.reports.group.${value}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" className="btn btn-ghost" onClick={() => void readMovementReport()}>
                  {t('admin.reports.read')}
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => void exportMovements()}>
                  {t('admin.reports.excel')}
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => void exportLedger()}>
                  {t('manual.exportLedger')}
                </button>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <span className="panel-title">{t('admin.reports.storekeeperTitle')}</span>
            </div>
            <div className="panel-body">
              <div className="side-fields">
                <label className="field">
                  <span className="label">{t('admin.reports.daily.mode')}</span>
                  <select
                    className="input"
                    value={reportMode}
                    onChange={(event) => setReportMode(event.target.value === 'day' ? 'day' : 'range')}
                  >
                    <option value="day">{t('admin.reports.daily.modeDay')}</option>
                    <option value="range">{t('admin.reports.daily.modeRange')}</option>
                  </select>
                </label>
                {reportMode === 'day' ? (
                  <label className="field">
                    <span className="label">{t('admin.reports.daily.day')}</span>
                    <DateField value={reportDay} onChange={setReportDay} />
                  </label>
                ) : (
                  <>
                    <label className="field">
                      <span className="label">{t('admin.reports.daily.from')}</span>
                      <DateField value={reportFrom} onChange={setReportFrom} />
                    </label>
                    <label className="field">
                      <span className="label">{t('admin.reports.daily.to')}</span>
                      <DateField value={reportTo} onChange={setReportTo} />
                    </label>
                  </>
                )}
                <label className="field">
                  <span>{t('admin.reports.pickStorekeeper')}</span>
                  <select value={keeperId} onChange={(event) => setKeeperId(event.target.value)}>
                    <option value="">{t('admin.reports.pickStorekeeper')}</option>
                    {((people.data?.data ?? []) as Array<{ id: string; fullName: string; username: string }>).map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.fullName} ({person.username})
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" className="btn btn-ghost" onClick={() => void readKeeperReport()}>
                  {t('admin.reports.read')}
                </button>
              </div>
            </div>
          </section>
        </aside>

        <div className="reports-main">
      <section
        className={
          (daily === null || daily.rows.length === 0) && (dailyRange === null || dailyRange.days.length === 0)
            ? 'panel no-print'
            : 'panel'
        }
      >
        <div className="panel-head">
          <span className="panel-title">{t('admin.reports.daily.title')}</span>
        </div>
        <div className="panel-body">
          {daily === null && dailyRange === null ? (
            <p className="muted">{t('admin.reports.daily.hint')}</p>
          ) : daily !== null && daily.rows.length === 0 ? (
            <p className="muted">{t('admin.reports.daily.empty')}</p>
          ) : daily !== null ? (
            <DailySheetBody report={daily} />
          ) : null}
          {dailyRange !== null && (
            <div className="daily-range">
              {dailyRange.days.length === 0 ? (
                <p className="muted">{t('admin.reports.daily.empty')}</p>
              ) : (
                dailyRange.days.map((sheet) => (
                  <div key={sheet.date} className="daily-sheet">
                    <h4 className="sub-title">
                      <span className="stamp" dir="ltr">
                        {formatDate(sheet.date)}
                      </span>
                    </h4>
                    <DailySheetBody report={sheet} />
                  </div>
                ))
              )}
              <p className="muted no-print">{t('admin.reports.daily.printNote')}</p>
            </div>
          )}
        </div>
      </section>

      <div className="split">
        {/* الأصناف الراكدة: stock that still sits and has not moved for N days,
            next to its expiry. Read-only: the list names what sits, it never
            picks a batch for anyone. */}
        <section className="panel">
          <div className="panel-head">
            <span className="panel-title">{t('admin.reports.slowTitle')}</span>
          </div>
          <p className="inline-note" style={{ padding: '10px 16px 0', margin: 0 }}>
            {t('admin.reports.slowLead', { days: slowReport.days })}
          </p>
          {slowReport.rows.length === 0 && (
            <p className="muted" style={{ padding: '8px 16px 12px', margin: 0 }}>
              {t('admin.reports.slowEmpty', { days: slowReport.days })}
            </p>
          )}
          {slowReport.rows.length > 0 && (
            <>
              <div className="table-scroll desk-only">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{t('admin.reports.chamber')}</th>
                      <th>{t('admin.reports.item')}</th>
                      <th className="num">{t('admin.reports.cartons')}</th>
                      <th>{t('admin.reports.slowLastOut')}</th>
                      <th className="num">{t('admin.reports.slowIdle')}</th>
                      <th>{t('admin.reports.expires')}</th>
                      <th className="num">{t('admin.reports.daysLeft')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {slowReport.rows.map((row) => (
                      <tr
                        key={row.batchId}
                        style={onOpenBatch === undefined ? { cursor: 'default' } : { cursor: 'pointer' }}
                        title={onOpenBatch === undefined ? undefined : t('admin.reports.openBatch')}
                        onClick={
                          onOpenBatch === undefined
                            ? undefined
                            : () => onOpenBatch({ itemId: row.itemId, expiryDate: row.expiryDate })
                        }
                      >
                        <td dir="ltr" style={{ whiteSpace: 'nowrap' }}>
                          {row.chamberCode}
                        </td>
                        <td style={{ minWidth: 96 }}>
                          <div>{row.itemNameAr}</div>
                          <div className="inline-note" dir="ltr">
                            {row.itemCode}
                          </div>
                        </td>
                        <td className="num" dir="ltr">
                          {formatQty(row.qty)}
                        </td>
                        <td dir="ltr" style={{ whiteSpace: 'nowrap' }}>
                          {row.lastOutflowDate === null
                            ? t('admin.reports.slowNever')
                            : formatDate(row.lastOutflowDate)}
                        </td>
                        <td className="num" dir="ltr">
                          {row.daysWithoutOutflow}
                        </td>
                        <td dir="ltr">{formatDate(row.expiryDate)}</td>
                        <td className="num" dir="ltr" style={{ whiteSpace: 'nowrap' }}>
                          {row.daysToExpiry < 0
                            ? t('admin.reports.daysOverdue', { days: Math.abs(row.daysToExpiry) })
                            : row.daysToExpiry}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="list-plain expiry-phone">
                {slowReport.rows.map((row) => (
                  <li key={row.batchId}>
                    <div className="ci-main">
                      <span>{row.itemNameAr}</span>
                      <span className="num" dir="ltr">
                        {formatQty(row.qty)}
                      </span>
                    </div>
                    <div className="ci-sub">
                      <span dir="ltr">{row.chamberCode}</span>
                      <span dir="ltr">{row.itemCode}</span>
                      <span>
                        {t('admin.reports.slowIdle')}{' '}
                        <span dir="ltr">{row.daysWithoutOutflow}</span>
                      </span>
                    </div>
                    <div className="ap-meta">
                      <span>
                        {t('admin.reports.expires')} <span dir="ltr">{formatDate(row.expiryDate)}</span>
                      </span>
                      <span>
                        {t('admin.reports.daysLeft')}{' '}
                        <span dir="ltr">
                          {row.daysToExpiry < 0
                            ? t('admin.reports.daysOverdue', { days: Math.abs(row.daysToExpiry) })
                            : row.daysToExpiry}
                        </span>
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section className={expiryRows.length === 0 ? 'panel no-print' : 'panel'}>
          <div className="panel-head">
            <span className="panel-title">{t('admin.reports.expiry')}</span>
          </div>
          {/* What the screen is for, in one line: the rows are sorted by expiry, so
              the first row is the one to dispatch first. A list without that says
              nothing about what to do with it (owner, 2026-12-09). */}
          <p className="inline-note" style={{ padding: '10px 16px 0', margin: 0 }}>
            {t('admin.reports.expiryLead')}
          </p>
          <div className="table-scroll desk-only">
            <table className="data-table">
              <thead>
                <tr>
                  {/* The chamber and the item come first: they are what a row is,
                      and at phone width the rest can scroll without them. */}
                  <th>{t('admin.reports.chamber')}</th>
                  <th>{t('admin.reports.item')}</th>
                  <th>{t('admin.reports.produced')}</th>
                  <th>{t('admin.reports.expires')}</th>
                  <th className="num">{t('admin.reports.daysLeft')}</th>
                  <th>{t('admin.reports.band')}</th>
                  <th className="num">{t('admin.reports.cartons')}</th>
                </tr>
              </thead>
              <tbody>
                {expiryRows.map((row) => (
                  <tr
                    key={row.batchId}
                    style={onOpenBatch === undefined ? { cursor: 'default' } : { cursor: 'pointer' }}
                    title={onOpenBatch === undefined ? undefined : t('admin.reports.openBatch')}
                    onClick={
                      onOpenBatch === undefined
                        ? undefined
                        : () => onOpenBatch({ itemId: row.itemId, expiryDate: row.expiryDate })
                    }
                  >
                    <td dir="ltr" style={{ whiteSpace: 'nowrap' }}>
                      {row.chamberCode}
                    </td>
                    <td style={{ minWidth: 96 }}>
                      <div>{row.itemNameAr}</div>
                      <div className="inline-note" dir="ltr">
                        {row.itemCode}
                      </div>
                    </td>
                    <td dir="ltr">{formatDate(row.productionDate)}</td>
                    <td dir="ltr">{formatDate(row.expiryDate)}</td>
                    <td className="num" dir="ltr" style={{ whiteSpace: 'nowrap' }}>
                      {row.daysRemaining < 0
                        ? t('admin.reports.daysOverdue', { days: Math.abs(row.daysRemaining) })
                        : row.daysRemaining}
                    </td>
                    <td>
                      <Pill tone={row.band === 'green' ? 'ok' : row.band === 'red' || row.band === 'expired' ? 'bad' : 'warn'}>
                        {t('bandValue.' + row.band, { defaultValue: row.band })}
                      </Pill>
                    </td>
                    <td className="num" dir="ltr">
                      {formatQty(row.qty)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Seven columns do not fit a 390 phone: the phone gets the same row
              stacked, with the chamber, the item, the state and the cartons
              all on the first screen. */}
          <ul className="list-plain expiry-phone">
            {expiryRows.map((row) => (
              <li key={row.batchId}>
                <div className="ci-main">
                  <span>{row.itemNameAr}</span>
                  <span className="num" dir="ltr">
                    {formatQty(row.qty)}
                  </span>
                </div>
                <div className="ci-sub">
                  <span dir="ltr">{row.chamberCode}</span>
                  <span dir="ltr">{row.itemCode}</span>
                  <Pill
                    tone={
                      row.band === 'green' ? 'ok' : row.band === 'red' || row.band === 'expired' ? 'bad' : 'warn'
                    }
                  >
                    {t('bandValue.' + row.band, { defaultValue: row.band })}
                  </Pill>
                </div>
                <div className="ap-meta">
                  <span>
                    {t('admin.reports.expires')} <span dir="ltr">{formatDate(row.expiryDate)}</span>
                  </span>
                  <span>
                    {t('admin.reports.daysLeft')}{' '}
                    <span dir="ltr">
                      {row.daysRemaining < 0
                        ? t('admin.reports.daysOverdue', { days: Math.abs(row.daysRemaining) })
                        : row.daysRemaining}
                    </span>
                  </span>
                </div>
                {onOpenBatch !== undefined && (
                  <div className="row-actions">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => onOpenBatch({ itemId: row.itemId, expiryDate: row.expiryDate })}
                    >
                      {t('batches.open')}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <section className={agingRows.length === 0 ? 'panel no-print' : 'panel'}>
            <div className="panel-head">
              <span className="panel-title">{t('admin.reports.aging')}</span>
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t('admin.reports.chamber')}</th>
                  <th className="num">{t('admin.reports.count')}</th>
                  <th className="num">{t('admin.reports.oldest')}</th>
                </tr>
              </thead>
              <tbody>
                {agingRows.map((bucket) => (
                  <tr
                    key={bucket.warehouseId ?? bucket.storekeeper ?? 'all'}
                    style={{ cursor: 'default' }}
                  >
                    <td>
                      {bucket.warehouseNameAr ?? bucket.warehouseCode ?? bucket.storekeeper}
                      {bucket.warehouseCode && (
                        <span className="u-user" dir="ltr"> {bucket.warehouseCode}</span>
                      )}
                    </td>
                    <td className="num">{bucket.count}</td>
                    <td className="num">{bucket.oldestHours}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className={sheet === null ? 'panel no-print' : 'panel'}>
            <div className="panel-head">
              <span className="panel-title">{t('admin.reports.reconciliation')}</span>
            </div>
            {sheet && (
              <>
                <p className="inline-note" style={{ padding: '10px 16px 0', margin: 0 }}>
                  {t('admin.reports.reconciliationNote')}
                </p>
                <table className="data-table">
                  <tbody>
                    <tr style={{ cursor: 'default' }}>
                      <td>{t('admin.reports.opening')}</td>
                      <td className="num">{sheet.totals.opening}</td>
                    </tr>
                    <tr style={{ cursor: 'default' }}>
                      <td>{t('admin.reports.inflow')}</td>
                      <td className="num">{sheet.totals.inflow}</td>
                    </tr>
                    <tr style={{ cursor: 'default' }}>
                      <td>{t('admin.reports.outflow')}</td>
                      <td className="num">{sheet.totals.outflow}</td>
                    </tr>
                    <tr style={{ cursor: 'default' }}>
                      <td>{t('admin.reports.adjustmentIn')}</td>
                      <td className="num">{sheet.totals.adjustmentIn}</td>
                    </tr>
                    <tr style={{ cursor: 'default' }}>
                      <td>{t('admin.reports.adjustmentOut')}</td>
                      <td className="num">{sheet.totals.adjustmentOut}</td>
                    </tr>
                    <tr style={{ cursor: 'default' }}>
                      <td>{t('admin.reports.reversal')}</td>
                      <td className="num">{sheet.totals.reversal}</td>
                    </tr>
                    <tr style={{ cursor: 'default' }}>
                      <td>
                        <strong>{t('admin.reports.closing')}</strong>
                      </td>
                      <td className="num">
                        <strong>{sheet.totals.closing}</strong>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </>
            )}
          </section>
        </div>
      </div>

      <section className={gaps === null ? 'panel no-print' : 'panel'}>
        <div className="panel-head">
          <span className="panel-title">{t('admin.reports.permitGaps')}</span>
        </div>
        <div className="panel-body">
          <div className="field-row no-print">
            <label className="field">
              <span>{t('admin.reports.chamberId')}</span>
              <select value={warehouseId} onChange={(event) => setWarehouseId(event.target.value)}>
                <option value="">—</option>
                {((chambers.data ?? []) as Chamber[]).map((chamber) => (
                  <option key={chamber.id} value={chamber.id}>
                    {chamber.code} · {chamber.nameAr}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t('admin.reports.year')}</span>
              <input
                type="number"
                value={year}
                onChange={(event) => setYear(Number(event.target.value))}
                style={{ width: 100 }}
                dir="ltr"
              />
            </label>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={warehouseId === ''}
              onClick={() => void fetchPermitGaps(warehouseId, year).then(setGaps).catch(() => setGaps(null))}
            >
              {t('admin.reports.check')}
            </button>
          </div>
          {gaps && (
            <p className="muted" style={{ marginBlockEnd: 0 }}>
              {t('admin.reports.gapResult', {
                start: gaps.sequenceStart ?? '—',
                end: gaps.sequenceEnd ?? '—',
                used: gaps.used,
                missing: gaps.missing.length,
              })}
              {gaps.missing.length > 0 && `: \u2066${gaps.missing.join(', ')}\u2069`}
            </p>
          )}
        </div>
      </section>

      <div className="split" style={{ marginBlockStart: 16 }}>
        <section className={movementReport === null ? 'panel no-print' : 'panel'}>
          <div className="panel-head">
            <span className="panel-title">{t('admin.reports.movementsTitle')}</span>
            <span className="inline-note">
              {t('admin.reports.rangeNote', { from: formatDate(period.from), to: formatDate(period.to) })}
            </span>
          </div>
          <div className="panel-body">
            {reportProblem !== null && <p className="form-error">{reportProblem}</p>}
            {movementReport !== null && (
              <div className="table-scroll desk-only">
                <table className="data-table" style={{ marginBlockStart: 12 }}>
                  <thead>
                    <tr>
                      {/* The column is whatever the report is grouped by. Calling
                          every grouping المدة is how a UUID ended up under a
                          heading about a period. */}
                      <th>{t(`admin.reports.movementCol.${groupBy}`)}</th>
                      <th className="num">{t('admin.reports.movementCol.inflow')}</th>
                      <th className="num">{t('admin.reports.movementCol.outflow')}</th>
                      <th className="num">{t('admin.reports.movementCol.adjustmentIn')}</th>
                      <th className="num">{t('admin.reports.movementCol.adjustmentOut')}</th>
                      <th className="num">{t('admin.reports.movementCol.reversal')}</th>
                      <th className="num">{t('admin.reports.movementCol.net')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {movementReport.rows.map((row) => (
                      <tr key={row.key} style={{ cursor: 'default' }}>
                        <td dir="ltr">
                          {groupBy === 'day'
                            ? formatDate(row.key)
                            : groupBy === 'type'
                              ? t(`admin.reports.movementType.${row.key}`, { defaultValue: row.keyLabel })
                              : row.keyLabel}
                        </td>
                        <td className="num" dir="ltr">{formatQty(row.inflow)}</td>
                        <td className="num" dir="ltr">{formatQty(row.outflow)}</td>
                        <td className="num" dir="ltr">{formatQty(row.adjustmentIn)}</td>
                        <td className="num" dir="ltr">{formatQty(row.adjustmentOut)}</td>
                        <td className="num" dir="ltr">{formatQty(row.reversal)}</td>
                        <td className="num" dir="ltr">{formatQty(row.net)}</td>
                      </tr>
                    ))}
                    <tr style={{ cursor: 'default' }}>
                      <td>
                        <strong>{t('admin.reports.totals')}</strong>
                      </td>
                      <td className="num" dir="ltr">
                        <strong>{formatQty(movementReport.totals.inflow)}</strong>
                      </td>
                      <td className="num" dir="ltr">
                        <strong>{formatQty(movementReport.totals.outflow)}</strong>
                      </td>
                      <td className="num" dir="ltr">
                        <strong>{formatQty(movementReport.totals.adjustmentIn)}</strong>
                      </td>
                      <td className="num" dir="ltr">
                        <strong>{formatQty(movementReport.totals.adjustmentOut)}</strong>
                      </td>
                      <td className="num" dir="ltr">
                        <strong>{formatQty(movementReport.totals.reversal)}</strong>
                      </td>
                      <td className="num" dir="ltr">
                        <strong>{formatQty(movementReport.totals.net)}</strong>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
            {movementReport !== null && (
              <ul className="list-plain movements-phone">
                {movementReport.rows.map((row) => (
                  <li key={row.key}>
                    <div className="ap-when" dir="ltr">
                      {groupBy === 'day'
                        ? formatDate(row.key)
                        : groupBy === 'type'
                          ? t(`admin.reports.movementType.${row.key}`, { defaultValue: row.keyLabel })
                          : row.keyLabel}
                    </div>
                    <div className="ap-meta">
                      <span>
                        {t('admin.reports.movementCol.inflow')} <span dir="ltr">{formatQty(row.inflow)}</span>
                      </span>
                      <span>
                        {t('admin.reports.movementCol.outflow')} <span dir="ltr">{formatQty(row.outflow)}</span>
                      </span>
                      <span>
                        {t('admin.reports.movementCol.adjustmentIn')}{' '}
                        <span dir="ltr">{formatQty(row.adjustmentIn)}</span>
                      </span>
                      <span>
                        {t('admin.reports.movementCol.adjustmentOut')}{' '}
                        <span dir="ltr">{formatQty(row.adjustmentOut)}</span>
                      </span>
                      <span>
                        {t('admin.reports.movementCol.reversal')} <span dir="ltr">{formatQty(row.reversal)}</span>
                      </span>
                      <span>
                        {t('admin.reports.movementCol.net')} <span dir="ltr">{formatQty(row.net)}</span>
                      </span>
                    </div>
                  </li>
                ))}
                <li>
                  <div className="ap-action">{t('admin.reports.totals')}</div>
                  <div className="ap-meta">
                    <span>
                      {t('admin.reports.movementCol.inflow')}{' '}
                      <span dir="ltr">{formatQty(movementReport.totals.inflow)}</span>
                    </span>
                    <span>
                      {t('admin.reports.movementCol.outflow')}{' '}
                      <span dir="ltr">{formatQty(movementReport.totals.outflow)}</span>
                    </span>
                    <span>
                      {t('admin.reports.movementCol.adjustmentIn')}{' '}
                      <span dir="ltr">{formatQty(movementReport.totals.adjustmentIn)}</span>
                    </span>
                    <span>
                      {t('admin.reports.movementCol.adjustmentOut')}{' '}
                      <span dir="ltr">{formatQty(movementReport.totals.adjustmentOut)}</span>
                    </span>
                    <span>
                      {t('admin.reports.movementCol.reversal')}{' '}
                      <span dir="ltr">{formatQty(movementReport.totals.reversal)}</span>
                    </span>
                    <span>
                      {t('admin.reports.movementCol.net')}{' '}
                      <span dir="ltr">{formatQty(movementReport.totals.net)}</span>
                    </span>
                  </div>
                </li>
              </ul>
            )}
          </div>
        </section>

        <section className={keeperReport === null ? 'panel no-print' : 'panel'}>
          <div className="panel-head">
            <span className="panel-title">{t('admin.reports.storekeeperTitle')}</span>
            <span className="inline-note">
              {t('admin.reports.rangeNote', { from: formatDate(period.from), to: formatDate(period.to) })}
            </span>
          </div>
          <div className="panel-body">
            {keeperReport !== null && (
              <div className="stats" style={{ marginBlockStart: 12 }}>
                <div className="stat">
                  <span className="stat-label">{t('admin.reports.keeper.submissions')}</span>
                  <span className="stat-value">{keeperReport.submissions}</span>
                </div>
                <div className="stat">
                  <span className="stat-label">{t('admin.reports.keeper.approvals')}</span>
                  <span className="stat-value">{keeperReport.approvals}</span>
                </div>
                <div className="stat">
                  <span className="stat-label">{t('admin.reports.keeper.rejections')}</span>
                  <span className="stat-value">{keeperReport.rejections}</span>
                </div>
                <div className="stat">
                  <span className="stat-label">{t('admin.reports.keeper.adjustments')}</span>
                  <span className="stat-value">{keeperReport.adjustments}</span>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
        </div>
      </div>
    </div>
  )
}

/** Every action code the server writes, mapped to the sentence an office reads. */
const AUDIT_ACTION_KEYS: Record<string, string> = {
  'auth.login_succeeded': 'audit.action.loginSucceeded',
  'auth.login_failed': 'audit.action.loginFailed',
  'auth.refresh_reuse_detected': 'audit.action.sessionReuse',
  'auth.logged_out': 'audit.action.logout',
  'auth.logged_out_all': 'audit.action.logoutAll',
  'auth.password_changed': 'audit.action.passwordChanged',
  'movement.inflow': 'audit.action.movementInflow',
  'movement.outflow': 'audit.action.movementOutflow',
  'movement.return': 'audit.action.movementReturn',
  'movement.adjustment': 'audit.action.movementAdjustment',
  'movement.reversed': 'audit.action.movementReversed',
  'batch.created': 'audit.action.batchCreated',
  'category.created': 'audit.action.categoryCreated',
  'category.updated': 'audit.action.categoryUpdated',
  'opening_count.posted': 'audit.action.openingPosted',
  'import.committed': 'audit.action.importCommitted',
  'import.undone': 'audit.action.importUndone',
  'import.discarded': 'audit.action.importDiscarded',
  'import.negative_batch_resolved': 'audit.action.importNegativeResolved',
  'import.negative_batch_absent_from_sheet': 'audit.action.importNegativeAbsent',
  'item.created': 'audit.action.itemCreated',
  'item.updated': 'audit.action.itemUpdated',
  'item.shelf_life_added': 'audit.action.itemShelfLife',
  'permit.submitted': 'audit.action.permitSubmitted',
  'permit.created': 'audit.action.permitCreated',
  'permit.approved': 'audit.action.permitApproved',
  'permit.rejected': 'audit.action.permitRejected',
  'permit.note_changed': 'audit.action.permitNoteChanged',
  'permit.line_added': 'audit.action.permitLineAdded',
  'permit.conflict': 'audit.action.permitConflict',
  'settings.updated': 'audit.action.settingUpdated',
  'settings.approval_rules_updated': 'audit.action.approvalRulesUpdated',
  'submission.created': 'audit.action.submissionCreated',
  'submission.approved': 'audit.action.submissionApproved',
  'submission.rejected': 'audit.action.submissionRejected',
  'submission.auto_approved': 'audit.action.submissionAutoApproved',
  'submission.conflict': 'audit.action.submissionConflict',
  'submission.conflict_rejected': 'audit.action.submissionConflictRejected',
  'submission.bulk_approved': 'audit.action.submissionBulkApproved',
  'submission.bulk_rejected': 'audit.action.submissionBulkRejected',
  'user.created': 'audit.action.userCreated',
  'user.updated': 'audit.action.userUpdated',
  'user.password_reset': 'audit.action.userPasswordReset',
  'user.deactivated': 'audit.action.userDeactivated',
  'user.reactivated': 'audit.action.userReactivated',
  'warehouse.created': 'audit.action.warehouseCreated',
  'warehouse.updated': 'audit.action.warehouseUpdated',
}

/** What an action wrote that a person needs to read: a reason, a note, a permit number. */
function auditDetail(
  t: (key: string, options?: Record<string, unknown>) => string,
  row: { action: string; afterJson?: unknown },
): string | null {
  const after = (row.afterJson ?? null) as { permitNo?: string; reason?: string; note?: string | null } | null
  if (after === null || typeof after !== 'object') return null
  const no = typeof after.permitNo === 'string' ? after.permitNo : null
  if (row.action === 'permit.rejected' && typeof after.reason === 'string') {
    return `${no ?? ''} · ${after.reason}`.replace(/^ · /, '')
  }
  if (row.action === 'permit.note_changed') {
    const text = typeof after.note === 'string' && after.note !== '' ? after.note : t('admin.audit.noteCleared')
    return `${no ?? ''} · ${text}`.replace(/^ · /, '')
  }
  return null
}

/** The audit log pages at 30, the same as every other list. */
const AUDIT_PAGE = 30

function auditActionLabel(t: (key: string, options?: Record<string, unknown>) => string, action: string): string {
  const key = AUDIT_ACTION_KEYS[action]
  return key === undefined ? action : t(key)
}

export function AdminAudit() {
  const { t } = useTranslation()
  const today = cairoToday()
  const weekAgo = cairoDaysAgo(7)
  const [from, setFrom] = useState(weekAgo)
  const [to, setTo] = useState(today)
  const [chain, setChain] = useState<AuditVerify | null>(null)
  const [chainProblem, setChainProblem] = useState<string | null>(null)
  const [verifying, setVerifying] = useState(false)

  async function checkChain() {
    setVerifying(true)
    setChainProblem(null)
    try {
      setChain(await fetchAuditVerify({ from, to }))
    } catch (failure) {
      setChain(null)
      setChainProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setVerifying(false)
    }
  }
  const [page, setPage] = useState(1)
  const load = useCallback(() => fetchAudit({ from, to, page, limit: AUDIT_PAGE }), [from, to, page])
  const audit = useAsync(load)
  const rows = (audit.data?.data as AuditRow[] | undefined) ?? []
  const total = audit.data?.page.total ?? rows.length
  const pageCount = Math.max(1, Math.ceil(total / AUDIT_PAGE))

  // A new period is a new list, so it starts at its first page.
  useEffect(() => {
    setPage(1)
  }, [from, to])

  // A new page starts at the top of the list, not wherever the last one ended.
  const listTop = useRef<HTMLDivElement | null>(null)
  const firstPage = useRef(true)
  useEffect(() => {
    if (firstPage.current) {
      firstPage.current = false
      return
    }
    listTop.current?.scrollIntoView({ block: 'start' })
  }, [page])

  if (audit.forbidden) return <ForbiddenNotice />

  return (
    <div className="page">
      <PageHeader title={t('admin.audit.title')} sub={t('admin.audit.count', { count: audit.data?.page.total ?? rows.length })}>
        {/* من and إلى on their own say nothing about what they filter by, so the
            heading names the control and the fields stay two words. */}
        <div className="date-filter">
          <span className="date-filter-title">{t('admin.audit.filterBy')}</span>
          <div className="date-filter-row">
            <label className="field">
              <span>{t('admin.audit.from')}</span>
              <DateField value={from} onChange={setFrom} label={t('admin.audit.from')} />
            </label>
            <label className="field">
              <span>{t('admin.audit.to')}</span>
              <DateField value={to} onChange={setTo} label={t('admin.audit.to')} />
            </label>
          </div>
        </div>
        <button type="button" className="btn btn-ghost" onClick={audit.reload}>
          {t('admin.audit.refresh')}
        </button>
        <button type="button" className="btn btn-ghost" disabled={verifying} onClick={() => void checkChain()}>
          {verifying ? t('admin.audit.verifying') : t('admin.audit.verify')}
        </button>
      </PageHeader>

      {chain !== null && chain.firstBrokenId === null && (
        <div className="notice notice-ok">
          {chain.checked === 0 ? t('admin.audit.verifyEmpty') : t('admin.audit.verifyOk', { count: chain.checked })}
        </div>
      )}
      {chain !== null && chain.firstBrokenId !== null && (
        <div className="notice notice-error">
          {t('admin.audit.verifyBroken', { id: chain.firstBrokenId, count: chain.checked })}
        </div>
      )}
      {chainProblem !== null && <div className="notice notice-error">{t('admin.audit.verifyFailed')}</div>}

      {audit.loading && <Skeleton rows={4} />}
      {audit.error && <ErrorState title={t('admin.audit.title')} body={audit.error} onRetry={audit.reload} />}

      {rows.length > 0 && (
        <div ref={listTop}>
          <section className="panel desk-only">
            <div className="table-scroll">
              <table className="data-table">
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
                    <tr key={row.id} style={{ cursor: 'default' }}>
                      <td dir="ltr" style={{ whiteSpace: 'nowrap' }}>
                        {formatDateTime(row.occurredAt)}
                      </td>
                      <td>
                        {row.actorName ?? '—'} <span className="inline-note">({roleName(t, row.roleAtTime)})</span>
                      </td>
                      <td>
                        {auditActionLabel(t, row.action)}
                        {auditDetail(t, row) !== null && <div className="audit-detail">{auditDetail(t, row)}</div>}
                      </td>
                      <td>
                        {t(`audit.entity.${row.entity}`, { defaultValue: row.entity })}{' '}
                        <span className="inline-note" dir="ltr">
                          {row.entityId?.slice(0, 8)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="panel-body">
              <Pager
                state={t('admin.audit.pagerState', { page, pages: pageCount, total })}
                page={page}
                pageCount={pageCount}
                onPrev={() => setPage((value) => Math.max(1, value - 1))}
                onNext={() => setPage((value) => Math.min(pageCount, value + 1))}
              />
            </div>
          </section>
          <ul className="list-plain audit-phone">
            {rows.map((row) => (
              <li key={row.id}>
                <div className="ap-when" dir="ltr">
                  {formatDateTime(row.occurredAt)}
                </div>
                <div className="ap-action">{auditActionLabel(t, row.action)}</div>
                {auditDetail(t, row) !== null && <div className="audit-detail">{auditDetail(t, row)}</div>}
                <div className="ap-meta">
                  <span>{row.actorName ?? '—'}</span>
                  <span>{roleName(t, row.roleAtTime)}</span>
                  <span>
                    {t(`audit.entity.${row.entity}`, { defaultValue: row.entity })}{' '}
                    <span dir="ltr">{row.entityId?.slice(0, 8)}</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <div className="pager-phone">
            <Pager
              state={t('admin.audit.pagerState', { page, pages: pageCount, total })}
              page={page}
              pageCount={pageCount}
              onPrev={() => setPage((value) => Math.max(1, value - 1))}
              onNext={() => setPage((value) => Math.min(pageCount, value + 1))}
            />
          </div>
        </div>
      )}
    </div>
  )
}
