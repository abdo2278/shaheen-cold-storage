/**
 * The viewer role's screen (plan section 7.6): the same numbers as the admin,
 * read only. There is no button on this screen that changes anything, which is
 * what makes it safe to give to someone outside the store.
 */
import { useTranslation } from 'react-i18next'
import { fetchKpis, fetchSummary, Forbidden, type Kpis, type SummaryRow } from './api'
import { useEffect, useState } from 'react'

export function Viewer() {
  const { t } = useTranslation()
  const today = new Date().toISOString().slice(0, 10)
  const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10)
  const [summary, setSummary] = useState<SummaryRow[]>([])
  const [kpis, setKpis] = useState<Kpis | null>(null)
  const [forbidden, setForbidden] = useState(false)

  useEffect(() => {
    fetchSummary()
      .then((rows) => setSummary(Array.isArray(rows) ? rows : []))
      .catch((problem: unknown) => {
        if (problem instanceof Forbidden) setForbidden(true)
      })
    fetchKpis(monthAgo, today)
      .then(setKpis)
      .catch(() => setKpis(null))
  }, [monthAgo, today])

  if (forbidden) return <p className="muted">{t('admin.forbidden')}</p>

  const cartons = summary.reduce((sum, row) => sum + row.cartons, 0)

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
          <div className="big">{kpis?.expiredValueCartons ?? '—'}</div>
        </div>
        <div className="card">
          <div className="label">{t('viewer.perDay')}</div>
          <div className="big">{kpis?.dispatchPerDay ?? '—'}</div>
        </div>
      </div>

      <h2>{t('viewer.stock')}</h2>
      {/* Five columns do not fit a 360-wide phone. The table keeps its natural
          width and scrolls sideways inside its own box instead of running off
          the edge of the screen. */}
      <div className="table-scroll">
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
