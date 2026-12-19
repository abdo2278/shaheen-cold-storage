/**
 * The approval queue: a table with a detail panel.
 *
 * Every row carries the permit, the item, the chamber, what was asked for and what
 * is actually there now, the storekeeper and how long it has waited. The admin
 * selects rows, sees the count and the carton total, confirms once, and then sees
 * exactly which lines failed and why, with the failures still selected.
 *
 * Nothing here orders by age: the queue is newest first, and age appears only in
 * the aging line at the top, which measures the backlog and never chooses a batch.
 *
 * The opened request is its own file (QueueDetail.tsx): a permit's lines and a
 * submission's batch facts are different enough to be read apart.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  bulkApprove,
  bulkApprovePermits,
  bulkReject,
  bulkRejectPermits,
  decide as decideOne,
  fetchPermit,
  fetchQueue,
  type BulkApproveResult,
  type BulkFailure,
  type PermitLine,
  type QueueRow,
} from '../api'
import {
  Button,
  DataTable,
  EmptyState,
  ErrorState,
  ForbiddenNotice,
  ItemCell,
  PageHeader,
  Pill,
  Skeleton,
  hoursSince,
  useToast,
} from '../ui'
import { errorTextFor } from '../error-messages'
import { invalidate, peek, setQueryData, useQuery } from '../query'
import { KEYS, keysFor } from '../query-keys'
import { QueueDetail } from './QueueDetail'

export function AdminQueue() {
  const { t, i18n } = useTranslation()
  const { show } = useToast()
  const arabic = i18n.language === 'ar'
  const load = useCallback(() => fetchQueue(), [])
  // The queue is the screen an admin leaves open: it polls every 45 seconds, and
  // only while the tab is visible (the query layer stops a hidden tab's timer).
  const queue = useQuery(KEYS.approvals, load, { refetchInterval: 45_000 })
  const rows = queue.data ?? []

  /**
   * Take the decided rows off the list before the server answers.
   *
   * A decision that has to wait for a round trip leaves the row on screen, and a
   * person who has just pressed اعتماد presses it again. The snapshot comes back
   * if the server refuses, with the reason in a toast.
   */
  function removeOptimistically(ids: string[]): () => void {
    const before = peek<QueueRow[]>(KEYS.approvals) ?? []
    setQueryData<QueueRow[]>(KEYS.approvals, before.filter((row) => !ids.includes(row.id)))
    return () => setQueryData<QueueRow[]>(KEYS.approvals, before)
  }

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
    const rollback = removeOptimistically([open.id])
    try {
      await decideOne('permit', open.id, action, action === 'reject' ? reason : note || undefined)
      setNote('')
      setReason('')
      setOpenId(null)
      invalidate(keysFor(action === 'approve' ? 'approval.approve' : 'approval.reject'))
    } catch (error) {
      rollback()
      setProblem(errorTextFor(error))
      show(errorTextFor(error), { tone: 'bad' })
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
    const rollback = removeOptimistically(chosen.map((row) => row.id))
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
      invalidate(keysFor(kind === 'approve' ? 'approval.approve' : 'approval.reject'))
      show(
        kind === 'approve'
          ? t('admin.queue.approved', { count: approved.count, cartons: approved.totalQty })
          : t('admin.queue.rejected', { count: rejected.count }),
        { tone: failed.length > 0 ? 'bad' : 'ok' },
      )
    } catch (error) {
      rollback()
      setProblem(errorTextFor(error))
      show(errorTextFor(error), { tone: 'bad' })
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
    const rollback = removeOptimistically([row.id])
    try {
      await decideOne(row.kind, row.id, 'approve', note || undefined)
      setOpenId(null)
      invalidate(keysFor('approval.approve'))
    } catch (error) {
      rollback()
      setProblem(errorTextFor(error))
      show(errorTextFor(error), { tone: 'bad' })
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
      />

      {/* The bar stays at the top of the list while it is scrolled: a decision on
          twelve permits should not need a scroll back to the buttons. */}
      {chosen.length > 0 && (
        <div className="bulk-bar no-print" role="status">
          <span className="bulk-bar-count">{t('admin.queue.selected', { count: chosen.length, cartons })}</span>
          <div className="bulk-bar-actions">
            <Button variant="ghost" type="button" onClick={() => setConfirming('reject')}>
              {t('queue.reject')}
            </Button>
            <button
              type="button"
              className={busy ? 'btn btn-primary is-busy' : 'btn btn-primary'}
              disabled={busy}
              onClick={() => setConfirming('approve')}
            >
              {t('queue.approveSelected')}
            </button>
          </div>
        </div>
      )}

      {problem && <ErrorState title={t('queue.error')} body={problem} />}
      {result && (
        <div className="panel">
          <div className="panel-body">
            <strong>{t('admin.queue.result')}</strong>
            <p className="muted mt-4">
              {'approved' in result
                ? t('admin.queue.approved', { count: result.approved, cartons: result.totalQty })
                : t('admin.queue.rejected', { count: result.rejected })}
            </p>
            {result.failed.length > 0 && (
              <ul className="muted mt-8">
                {result.failed.map((failure) => (
                  <li key={failure.id}>
                    <strong>{failure.code}</strong> {errorTextFor(failure)}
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
            <DataTable
              caption={t('queue.title')}
              rows={rows}
              rowKey={(row) => row.id}
              selectedKey={openId}
              onRowClick={(row) => setOpenId(row.id === openId ? null : row.id)}
              selection={{
                selected,
                onToggle: toggle,
                onToggleAll: () =>
                  setSelected(allSelected ? new Set() : new Set(rows.map((row) => row.id))),
                allSelected,
                rowLabel: (row) => row.permitNo,
                allLabel: t('queue.selectAll'),
              }}
              columns={[
                {
                  key: 'permit',
                  label: t('queue.col.permit'),
                  priority: 'primary',
                  numeric: true,
                  render: (row) => (
                    <span className="strong" dir="ltr">
                      {row.permitNo}
                    </span>
                  ),
                },
                {
                  key: 'chamber',
                  label: t('admin.queue.chamber'),
                  priority: 'secondary',
                  render: (row) => <span dir="ltr">{row.warehouseCode === '' ? '—' : row.warehouseCode}</span>,
                },
                {
                  key: 'item',
                  label: t('admin.queue.item'),
                  priority: 'secondary',
                  render: (row) => (
                    <>
                      <ItemCell code={row.itemCode} name={arabic ? row.itemNameAr : null} />
                      {row.kind === 'permit' && row.lineCount > 1 && (
                        <span className="inline-note"> · {t('approvals.lines', { count: row.lineCount })}</span>
                      )}
                    </>
                  ),
                },
                {
                  key: 'asked',
                  label: t('admin.queue.asked'),
                  priority: 'secondary',
                  numeric: true,
                  render: (row) => row.qtyRequested,
                },
                {
                  // A permit spans chambers, so one «available» figure stood for
                  // lines that had nothing to do with each other. Its lines carry
                  // their own balances in the detail panel.
                  key: 'available',
                  label: t('admin.queue.available'),
                  priority: 'extra',
                  numeric: true,
                  render: (row) => (row.kind === 'permit' ? '—' : row.availableQty),
                },
                {
                  key: 'waiting',
                  label: t('queue.col.waiting'),
                  priority: 'extra',
                  render: (row) => t('admin.approvals.waiting', { hours: hoursSince(row.receivedAt) }),
                },
                {
                  key: 'state',
                  label: t('queue.col.state'),
                  priority: 'extra',
                  cellClassName: 'cell-status',
                  render: (row) =>
                    row.conflictDetail?.code ? (
                      <Pill tone={row.conflictDetail.code === 'INSUFFICIENT_STOCK' ? 'warn' : 'bad'}>
                        {t(`conflict.reasons.${row.conflictDetail.code}`, { defaultValue: row.conflictDetail.code })}
                      </Pill>
                    ) : shortLinesOf(row).length > 0 ? (
                      <Pill tone="warn">{t('approvals.shortLines', { count: shortLinesOf(row).length })}</Pill>
                    ) : row.kind === 'submission' && row.qtyRequested > row.availableQty ? (
                      <Pill tone="warn">
                        {t('conflict.reasons.INSUFFICIENT_STOCK', { defaultValue: 'INSUFFICIENT_STOCK' })}
                      </Pill>
                    ) : (
                      <Pill tone="warn">{t('queue.state.pending')}</Pill>
                    ),
                },
              ]}
              rowActions={(row) => (
                <div className="row-actions row-actions-flush">
                  <Button variant="primary" size="sm" type="button"
                    disabled={busy}
                    onClick={() => void decideRow(row, 'approve')}>
                    {t('queue.approve')}
                  </Button>
                  <Button variant="danger" size="sm" type="button"
                    disabled={busy}
                    onClick={() => void decideRow(row, 'reject')}>
                    {t('queue.reject')}
                  </Button>
                </div>
              )}
            />
          </section>

          <aside className="panel">
            {!open && (
              <div className="panel-body">
                <p className="muted flush">{t('queue.selectHint')}</p>
              </div>
            )}
            {open && (
              <QueueDetail
                open={open}
                permitLines={permitLines}
                balanceByLine={balanceByLine}
                shortLines={shortLinesOf(open).length}
                note={note}
                setNote={setNote}
                reason={reason}
                setReason={setReason}
                problem={problem}
                busy={busy}
                arabic={arabic}
                onDecidePermit={(action) => void decidePermit(action)}
                onDecideRow={(row, action) => void decideRow(row, action)}
                onConfirmReject={() => setConfirming('reject')}
              />
            )}
          </aside>
        </div>
      )}

      {confirming && (
        <div className="dialog" role="dialog" aria-modal="true">
          <div className="panel panel-confirm">
            <div className="panel-head">
              <span className="panel-title">
                {confirming === 'approve' ? t('admin.queue.confirmApprove') : t('admin.queue.confirmReject')}
              </span>
            </div>
            <div className="panel-body stack-12">
              <p className="muted flush">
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
                <Button variant="ghost" type="button" onClick={() => setConfirming(null)} disabled={busy}>
                  {t('admin.cancel')}
                </Button>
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
