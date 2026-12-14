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
  ItemCell,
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

  // A line that asks for more than its own batch holds. The decision is not
  // blocked - the owner allows a negative balance - but the queue says which
  // line is short, per line, instead of one figure for the whole document.
  const shortLinesOf = (row: { lines?: { qty: number; batchQty: number }[] }) =>
    (row.lines ?? []).filter((line) => line.qty > line.batchQty)
  const balanceByLine = new Map((open?.lines ?? []).map((line) => [line.lineId, line.batchQty]))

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
                    <td dir="ltr">{row.warehouseCode === '' ? '—' : row.warehouseCode}</td>
                    <td>
                      <ItemCell code={row.itemCode} name={arabic ? row.itemNameAr : null} />
                      {row.kind === 'permit' && row.lineCount > 1 && (
                        <span className="inline-note"> · {t('approvals.lines', { count: row.lineCount })}</span>
                      )}
                    </td>
                    <td className="num">{row.qtyRequested}</td>
                    {/* A permit spans chambers, so one «available» figure stood
                        for lines that had nothing to do with each other. Its
                        lines carry their own balances in the detail panel. */}
                    <td className="num">{row.kind === 'permit' ? '—' : row.availableQty}</td>
                    <td>
                      {t('admin.approvals.waiting', { hours: hoursSince(row.receivedAt) })}
                    </td>
                    <td>
                      {row.conflictDetail?.code ? (
                        <Pill tone={row.conflictDetail.code === 'INSUFFICIENT_STOCK' ? 'warn' : 'bad'}>
                          {t(`conflict.reasons.${row.conflictDetail.code}`, {
                            defaultValue: row.conflictDetail.code,
                          })}
                        </Pill>
                      ) : shortLinesOf(row).length > 0 ? (
                        <Pill tone="warn">
                          {t('approvals.shortLines', { count: shortLinesOf(row).length })}
                        </Pill>
                      ) : row.kind === 'submission' && row.qtyRequested > row.availableQty ? (
                        <Pill tone="warn">
                          {t('conflict.reasons.INSUFFICIENT_STOCK', { defaultValue: 'INSUFFICIENT_STOCK' })}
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
                    {`${row.warehouseCode} · ${arabic ? row.itemNameAr : row.itemCode}`}
                    {row.kind === 'permit' && row.lineCount > 1
                      ? ` · ${t('approvals.lines', { count: row.lineCount })}`
                      : ''}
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
                      {shortLinesOf(open).length > 0 && (
                        <div className="notice">
                          {t('approvals.shortLinesNotice', { count: shortLinesOf(open).length })}
                        </div>
                      )}
                      <ul className="lines-list">
                        {permitLines.map((line) => {
                          const balance = balanceByLine.get(line.id)
                          const short = balance !== undefined && Number(line.qty) > balance
                          return (
                            <li key={line.id}>
                              <span>
                                {t('dispatch.line', {
                                  chamber: line.chamberCode,
                                  qty: formatQty(line.qty),
                                })}
                              </span>
                              {balance !== undefined && (
                                <span className={short ? 'inline-note qty-short' : 'inline-note'}>
                                  {t('approvals.lineBalance', { balance: formatQty(balance) })}
                                </span>
                              )}
                              {short && <Pill tone="warn">{t('approvals.shortLine')}</Pill>}
                              <span className="muted" dir="ltr">
                                {line.itemCode}
                              </span>
                            </li>
                          )
                        })}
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
                    <dd>
                      <ItemCell code={open.itemCode} name={arabic ? open.itemNameAr : null} />
                    </dd>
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
                        {/* A setting's id is its catalogue key, so a raw slice read
                            "approval" on the screen. The key's own label is what a
                            person can use. */}
                        {row.entity === 'setting' ? (
                          <span className="inline-note">
                            {t(`settings.items.${(row.entityId ?? '').replaceAll('.', '__')}.label`, {
                              defaultValue: row.entityId ?? '',
                            })}
                          </span>
                        ) : (
                          <span className="inline-note" dir="ltr">
                            {row.entityId?.slice(0, 8)}
                          </span>
                        )}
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
