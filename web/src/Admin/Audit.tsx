/**
 * The audit log: every action the server recorded, in a period the reader picks,
 * with the chain check that proves nothing was rewritten.
 *
 * The action codes are the server's; this file maps each to the sentence an office
 * reads, so the log is not a list of dotted identifiers.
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
} from '../api'
import {
  Button,
  DataTable,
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
  useToast,
} from '../ui'
import { DeskTable } from '../DeskTable'
import { errorTextFor } from '../error-messages'
import { invalidate, peek, setQueryData, useQuery } from '../query'
import { KEYS, keysFor } from '../query-keys'
import { useListAddress, useOpeningListState } from '../use-list-address'
import type { ListSpec } from '../list-state'

/** What the audit trail keeps in the address: the two dates of the range. */
const AUDIT_SPEC: ListSpec = { filters: ['from', 'to'], sortable: [] }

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
  const { show } = useToast()
  const today = cairoToday()
  const weekAgo = cairoDaysAgo(7)
  const opened = useOpeningListState('audit', AUDIT_SPEC)
  const [from, setFrom] = useState(() => opened.filters.from ?? weekAgo)
  const [to, setTo] = useState(() => opened.filters.to ?? today)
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
      setChainProblem(errorTextFor(failure))
    } finally {
      setVerifying(false)
    }
  }
  const [page, setPage] = useState(() => opened.page)
  useListAddress('audit', AUDIT_SPEC, {
    filters: { ...(from === weekAgo ? {} : { from }), ...(to === today ? {} : { to }) },
    sort: null,
    page,
  })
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
        <Button variant="ghost" type="button" onClick={audit.reload}>
          {t('admin.audit.refresh')}
        </Button>
        <Button variant="ghost" type="button" disabled={verifying} onClick={() => void checkChain()}>
          {verifying ? t('admin.audit.verifying') : t('admin.audit.verify')}
        </Button>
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
          <section className="panel">
            <DeskTable screen="audit"
              caption={t('admin.audit.title')}
              rows={rows}
              rowKey={(row) => row.id}
              rowClassName={() => 'row-static'}
              columns={[
                {
                  key: 'when',
                  label: t('admin.audit.when'),
                  priority: 'secondary',
                  render: (row) => (
                    <span className="nowrap" dir="ltr">
                      {formatDateTime(row.occurredAt)}
                    </span>
                  ),
                },
                {
                  key: 'who',
                  label: t('admin.audit.who'),
                  priority: 'secondary',
                  render: (row) => (
                    <>
                      {row.actorName ?? '—'} <span className="inline-note">({roleName(t, row.roleAtTime)})</span>
                    </>
                  ),
                },
                {
                  key: 'action',
                  label: t('admin.audit.action'),
                  priority: 'primary',
                  render: (row) => (
                    <>
                      {auditActionLabel(t, row.action)}
                      {auditDetail(t, row) !== null && <div className="audit-detail">{auditDetail(t, row)}</div>}
                    </>
                  ),
                },
                {
                  key: 'entity',
                  label: t('admin.audit.entity'),
                  priority: 'extra',
                  render: (row) => (
                    <>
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
                    </>
                  ),
                },
              ]}
            />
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
        </div>
      )}
    </div>
  )
}
