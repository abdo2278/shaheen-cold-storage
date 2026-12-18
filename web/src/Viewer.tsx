/**
 * The viewer role's screen (plan section 7.6): the same numbers as the admin,
 * read only. There is no button on this screen that changes anything, which is
 * what makes it safe to give to someone outside the store.
 */
import { useTranslation } from 'react-i18next'
import { fetchKpis, fetchSummary, Forbidden, type Kpis, type SummaryRow } from './api'
import { Fragment, useEffect, useState } from 'react'
import { EmptyState, ErrorState, ItemCell, ScrollBox, Skeleton, cairoDaysAgo, cairoToday, formatDate, formatQty } from './ui'
import { errorTextFor } from './error-messages'

export function Viewer({ onOpenItem }: { onOpenItem?: (itemId: string) => void }) {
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
        setStockProblem(errorTextFor(problem))
      })
      .finally(() => setStockLoading(false))
    fetchKpis(monthAgo, today)
      .then(setKpis)
      .catch(() => setKpis(null))
  }, [monthAgo, today])

  if (forbidden) return <p className="muted">{t('admin.forbidden')}</p>

  // The stock table is one row per batch, grouped by item inside its chamber, so
  // two batches of one item read as one item with two batches instead of two
  // rows that look like a duplicate (owner, 2026-12-14).
  const groups: {
    key: string
    warehouseCode: string
    itemId: string
    itemCode: string
    itemNameAr: string
    cartons: number
    rows: SummaryRow[]
  }[] = []
  for (const row of summary) {
    const key = `${row.warehouseCode}|${row.itemCode}`
    const last = groups[groups.length - 1]
    if (last !== undefined && last.key === key) {
      last.cartons += row.cartons
      last.rows.push(row)
      continue
    }
    groups.push({
      key,
      warehouseCode: row.warehouseCode,
      itemId: row.itemId,
      itemCode: row.itemCode,
      itemNameAr: row.itemNameAr,
      cartons: row.cartons,
      rows: [row],
    })
  }

  const cartons = summary.reduce((sum, row) => sum + row.cartons, 0)
  // The same rows the table below shows, so a card and the table can never
  // disagree: the expired card used to count a different endpoint.
  const expiredCartons = summary
    .filter((row) => row.band === 'expired')
    .reduce((sum, row) => sum + row.cartons, 0)

  return (
    <section className="admin">
      <h1>{t('viewer.title')}</h1>
      <p className="page-sub">{t('viewer.lead')}</p>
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
      <ScrollBox hidden={summary.length === 0}>
        <table className="table stock-table">
        <thead>
          <tr>
            <th>{t('viewer.chamber')}</th>
            <th>{t('viewer.item')}</th>
            <th>{t('viewer.production')}</th>
            <th>{t('viewer.expiryCol')}</th>
            <th>{t('viewer.band')}</th>
            <th className="num">{t('viewer.cartonsCol')}</th>
            <th>{t('viewer.batchRef')}</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <Fragment key={group.key}>
              {/* The item line: what the item is and how much of it this chamber
                  holds, before the batches that make the number. */}
              <tr className="stock-item">
                <td className="nowrap">{group.warehouseCode}</td>
                <td className="nowrap">
                  <ItemCell
                    code={group.itemCode}
                    name={group.itemNameAr}
                    onOpen={onOpenItem === undefined ? undefined : () => onOpenItem(group.itemId)}
                  />
                </td>
                <td colSpan={3} className="inline-note">
                  {t('viewer.itemTotal', {
                    cartons: formatQty(group.cartons),
                    count: group.rows.length,
                  })}
                </td>
                <td className="num">{formatQty(group.cartons)}</td>
                <td />
              </tr>
              {group.rows.map((row) => (
                <tr key={row.batchId} className="stock-batch">
                  <td />
                  <td />
                  <td className="nowrap" dir="ltr">
                    {formatDate(row.productionDate)}
                  </td>
                  <td className="nowrap" dir="ltr">
                    {formatDate(row.expiryDate)}
                  </td>
                  {/* The word stays beside the date: the date says when, the word
                      says how close, and the owner asked for both. */}
                  <td className="nowrap">{t('bandValue.' + row.band, { defaultValue: row.band })}</td>
                  <td className="num">{formatQty(row.cartons)}</td>
                  <td className="nowrap inline-note" dir="ltr">
                    {row.batchId === '' ? '—' : row.batchId.slice(0, 8)}
                  </td>
                </tr>
              ))}
            </Fragment>
          ))}
          </tbody>
        </table>
      </ScrollBox>
    </section>
  )
}
