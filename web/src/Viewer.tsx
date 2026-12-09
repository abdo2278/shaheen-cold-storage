/**
 * The viewer role's screen (plan section 7.6): the same numbers as the admin,
 * read only. There is no button on this screen that changes anything, which is
 * what makes it safe to give to someone outside the store.
 */
import { useTranslation } from 'react-i18next'
import { fetchKpis, fetchSummary, Forbidden, type Kpis, type SummaryRow } from './api'
import { useEffect, useState } from 'react'
import { EmptyState, ErrorState, Skeleton, cairoDaysAgo, cairoToday } from './ui'

export function Viewer() {
  const { t } = useTranslation()
  const today = cairoToday()
  const monthAgo = cairoDaysAgo(30)
  const [summary, setSummary] = useState<SummaryRow[]>([])
  const [kpis, setKpis] = useState<Kpis | null>(null)
  const [forbidden, setForbidden] = useState(false)
  // A read that failed is not an empty store: the screen says so instead of
  // showing zeros, which is what it used to do.
  const [stockLoading, setStockLoading] = useState(true)
  const [stockProblem, setStockProblem] = useState<string | null>(null)

  useEffect(() => {
    setStockLoading(true)
    setStockProblem(null)
    fetchSummary()
      .then((rows) => {
        setSummary(Array.isArray(rows) ? rows : [])
        setStockProblem(null)
      })
      .catch((problem: unknown) => {
        if (problem instanceof Forbidden) {
          setForbidden(true)
          return
        }
        setSummary([])
        setStockProblem(problem instanceof Error ? problem.message : String(problem))
      })
      .finally(() => setStockLoading(false))
    fetchKpis(monthAgo, today)
      .then(setKpis)
      .catch(() => setKpis(null))
  }, [monthAgo, today])

  if (forbidden) return <p className="muted">{t('admin.forbidden')}</p>

  const cartons = summary.reduce((sum, row) => sum + row.cartons, 0)
  // The same rows the table below shows, so a card and the table can never
  // disagree: the expired card used to count a different endpoint.
  const expiredCartons = summary
    .filter((row) => row.band === 'expired')
    .reduce((sum, row) => sum + row.cartons, 0)

  return (
    <section className="admin">
      <h1>{t('viewer.title')}</h1>
      <div className="cards">
        <div className="card">
          <div className="label">{t('viewer.cartons')}</div>
          <div className="big">{cartons}</div>
        </div>
        <div className="card">
          <div className="label">{t('viewer.batches')}</div>
          <div className="big">{summary.reduce((sum, row) => sum + row.batches, 0)}</div>
        </div>
        <div className="card">
          <div className="label">{t('viewer.expired')}</div>
          <div className="big">{stockLoading || stockProblem !== null ? '—' : expiredCartons}</div>
        </div>
        <div className="card">
          <div className="label">{t('viewer.perDay')}</div>
          <div className="big">{kpis?.dispatchPerDay ?? '—'}</div>
        </div>
      </div>

      <h2>{t('viewer.stock')}</h2>
      {stockLoading && <Skeleton rows={3} />}
      {!stockLoading && stockProblem !== null && (
        <ErrorState title={t('viewer.stock')} body={stockProblem} onRetry={() => window.location.reload()} />
      )}
      {!stockLoading && stockProblem === null && summary.length === 0 && (
        <EmptyState title={t('viewer.empty')} body={t('viewer.emptyHint')} />
      )}
      {/* Five columns do not fit a 360-wide phone. The table keeps its natural
          width and scrolls sideways inside its own box instead of running off
          the edge of the screen. */}
      <div className="table-scroll" hidden={summary.length === 0}>
        <table className="table">
        <thead>
          <tr>
            <th>{t('viewer.chamber')}</th>
            <th>{t('viewer.item')}</th>
            <th>{t('viewer.band')}</th>
            <th>{t('viewer.cartonsCol')}</th>
            <th>{t('viewer.batches')}</th>
          </tr>
        </thead>
        <tbody>
          {summary.map((row, index) => (
            <tr key={`${row.warehouseCode}-${row.itemCode}-${row.band}-${index}`}>
              <td className="nowrap">{row.warehouseCode}</td>
              <td className="nowrap">{row.itemCode}</td>
              <td>{t('bandValue.' + row.band, { defaultValue: row.band })}</td>
              <td>{row.cartons}</td>
              <td>{row.batches}</td>
            </tr>
          ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
