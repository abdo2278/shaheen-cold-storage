/**
 * The overview: the four numbers the office asks for first, and the backlog by
 * chamber. Everything here is a read the API already answers; nothing is
 * computed in the browser that the server owns.
 */
import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchAging, fetchKpis, fetchQueue } from './api'
import { EmptyState, ErrorState, ForbiddenNotice, PageHeader, Skeleton, useAsync } from './ui'

export function Overview() {
  const { t } = useTranslation()
  // One range for the whole visit: the two dates must not drift between renders,
  // or the loader changes identity and the screen refetches itself.
  const range = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10)
    return { from: new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10), to: today }
  }, [])

  const loadKpis = useCallback(() => fetchKpis(range.from, range.to), [range])
  const loadAging = useCallback(() => fetchAging(24), [])
  const loadQueue = useCallback(() => fetchQueue(), [])

  const kpis = useAsync(loadKpis)
  const aging = useAsync(loadAging)
  const queue = useAsync(loadQueue)

  if (kpis.forbidden) return <ForbiddenNotice />

  const numbers = kpis.data

  return (
    <div className="page">
      <PageHeader title={t('overview.title')} sub={t('overview.sub')} />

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
          <div className="stat">
            <span className="stat-label">{t('overview.backlog')}</span>
            <span className="stat-value">{queue.data?.length ?? '—'}</span>
          </div>
        </div>
      )}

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
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('overview.chamber')}</th>
                <th className="num">{t('overview.count')}</th>
                <th className="num">{t('overview.oldest')}</th>
              </tr>
            </thead>
            <tbody>
              {aging.data.map((bucket) => (
                <tr key={bucket.warehouse ?? bucket.storekeeper ?? 'all'} style={{ cursor: 'default' }}>
                  <td>{bucket.warehouse ?? bucket.storekeeper}</td>
                  <td className="num">{bucket.count}</td>
                  <td className="num">{bucket.oldestHours}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}
