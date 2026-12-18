/**
 * The overview: the four numbers the office asks for first, and the backlog by
 * chamber. Everything here is a read the API already answers; nothing is
 * computed in the browser that the server owns.
 */
import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchAging, fetchKpis, fetchNotifications, fetchQueue, type AgingBucket } from './api'
import { DataTable, EmptyState, ErrorState, ForbiddenNotice, PageHeader, Skeleton, cairoDaysAgo, cairoToday, useAsync } from './ui'
import { useQuery } from './query'
import { KEYS } from './query-keys'

/**
 * One row per chamber, so the backlog reads as chambers: the Arabic name the
 * office uses, with the code beside it. A storekeeper grouping has no chamber
 * name, so it falls back to the username it was grouped by.
 */
function bucketName(bucket: AgingBucket): string {
  return bucket.warehouseNameAr ?? bucket.warehouseCode ?? bucket.storekeeper ?? '—'
}

function bucketKey(bucket: AgingBucket): string {
  return bucket.warehouseId ?? bucket.storekeeper ?? 'all'
}

export function Overview({ canApprove }: { canApprove: boolean }) {
  const { t } = useTranslation()
  // One range for the whole visit: the two dates must not drift between renders,
  // or the loader changes identity and the screen refetches itself.
  const range = useMemo(() => {
    return { from: cairoDaysAgo(30), to: cairoToday() }
  }, [])

  const loadKpis = useCallback(() => fetchKpis(range.from, range.to), [range])
  /* The backlog and the queue are the office's reads (approval.decide). Asking
     for them as a storekeeper answered 403 and this screen printed the raw
     "admin role required" in a red panel, which reads as a broken app rather
     than as a number that is not his to see. So they are not asked for. */
  const loadAging = useCallback(
    () => (canApprove ? fetchAging(24) : Promise.resolve([] as AgingBucket[])),
    [canApprove],
  )
  const loadQueue = useCallback(() => (canApprove ? fetchQueue() : Promise.resolve([])), [canApprove])
  /* The same read the bell makes. A chamber that is below zero is the one thing
     on this screen that has to be said out loud: the four numbers above are all
     about stock that exists. */
  const loadNotifications = useCallback(() => fetchNotifications(), [])

  const kpis = useQuery(KEYS.overview, loadKpis)
  const aging = useQuery(`${KEYS.overview}:aging`, loadAging)
  // The queue the overview counts is the one the approvals screen decides: the
  // same key, so a decision made there is already gone here.
  const queue = useQuery(KEYS.approvals, loadQueue, { refetchInterval: canApprove ? 45_000 : undefined })
  const notifications = useQuery(KEYS.notifications, loadNotifications, { refetchInterval: 45_000 })
  const negativeCount = (notifications.data?.items ?? []).filter(
    (item) => item.source === 'negative_balance',
  ).length

  if (kpis.forbidden) return <ForbiddenNotice />

  const numbers = kpis.data

  return (
    <div className="page">
      <PageHeader title={t('overview.title')} sub={t('overview.sub')} />

      {negativeCount > 0 && (
        <div className="notice" role="status">
          {t('overview.negative', { count: negativeCount })}
        </div>
      )}

      {kpis.loading && <Skeleton rows={1} />}
      {kpis.error && <ErrorState title={t('overview.title')} body={kpis.error} onRetry={kpis.reload} />}

      {numbers && (
        <div className="stats">
          <div className="stat">
            <span className="stat-label">{t('overview.turnover')}</span>
            <span className="stat-value">{numbers.turnover ?? '—'}</span>
          </div>
          <div className="stat">
            <span className="stat-label">{t('overview.avgAge')}</span>
            <span className="stat-value">{numbers.avgAgeDays ?? '—'}</span>
          </div>
          <div className="stat">
            <span className="stat-label">{t('overview.expired')}</span>
            <span className="stat-value">{numbers.expiredValueCartons}</span>
          </div>
          <div className="stat">
            <span className="stat-label">{t('overview.perDay')}</span>
            <span className="stat-value">{numbers.dispatchPerDay}</span>
          </div>
          {canApprove && (
            <div className="stat">
              <span className="stat-label">{t('overview.backlog')}</span>
              <span className="stat-value">{queue.data?.length ?? '—'}</span>
            </div>
          )}
        </div>
      )}

      {!canApprove && (
        /* A storekeeper has no backlog to read: the queue and the aging list are
           the office's (approval.decide). The screen used to end here in half a
           page of white, which reads as a page that failed to load (owner,
           2026-12-12). It says what he is looking at and where the rest is, until
           the owner decides whether a storekeeper should get his own chamber
           backlog on this page. */
        <section className="panel">
          <div className="panel-head">
            <span className="panel-title">{t('overview.ownWork')}</span>
          </div>
          <div className="panel-body">
            <p className="muted">{t('overview.ownWorkHint')}</p>
          </div>
        </section>
      )}

      {canApprove && (
      <section className="panel">
        <div className="panel-head">
          <span className="panel-title">{t('overview.aging')}</span>
          <span className="inline-note">{t('overview.agingHint')}</span>
        </div>
        {aging.loading && <div className="panel-body"><Skeleton rows={2} /></div>}
        {aging.error && (
          <div className="panel-body">
            <ErrorState title={t('overview.aging')} body={aging.error} onRetry={aging.reload} />
          </div>
        )}
        {aging.data && aging.data.length === 0 && (
          <div className="panel-body">
            <EmptyState title={t('overview.empty')} body={t('overview.emptyHint')} />
          </div>
        )}
        {aging.data && aging.data.length > 0 && (
          <>
            <DataTable
              caption={t('overview.aging')}
              rows={aging.data}
              rowKey={(bucket: AgingBucket) => bucketKey(bucket)}
              columns={[
                {
                  key: 'chamber',
                  label: t('overview.chamber'),
                  priority: 'primary',
                  render: (bucket: AgingBucket) => (
                    <>
                      {bucketName(bucket)}
                      {bucket.warehouseCode && (
                        <span className="u-user" dir="ltr"> {bucket.warehouseCode}</span>
                      )}
                    </>
                  ),
                },
                {
                  key: 'count',
                  label: t('overview.count'),
                  priority: 'secondary',
                  numeric: true,
                  render: (bucket: AgingBucket) => bucket.count,
                },
                {
                  key: 'oldest',
                  label: t('overview.oldest'),
                  priority: 'secondary',
                  numeric: true,
                  render: (bucket: AgingBucket) => bucket.oldestHours,
                },
              ]}
            />
          </>
        )}
      </section>
      )}
    </div>
  )
}
