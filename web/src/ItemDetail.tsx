/**
 * One item, everything about it.
 *
 * The same numbers the stock report shows: the chambers that hold it and how
 * much in each, its batches with their dates and their state word, and every
 * movement it ever took part in. The production-date range narrows all three at
 * once, so a page filtered to a season shows that season's chambers and
 * movements too, not a mix.
 *
 * A storekeeper sees his own chambers here for the same reason he sees them on
 * the stock report: the server scopes the read, this page draws what it is given.
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchItemOverview, type ItemPageBody } from './api'
import { rowClass, useTable } from './table-tools'
import { DateField, ErrorState, PageHeader, Qty, Skeleton, formatDate, formatQty } from './ui'

const BAND_KEY: Record<string, string> = {
  expired: 'expired',
  red: 'expiredSoon',
  orange: 'soon',
  yellow: 'watch',
  green: 'fresh',
}

/** The movement types a row can be filtered down to. */
const MOVE_TYPES = ['inflow', 'outflow', 'return', 'adjustment', 'reversal']

export function ItemDetail({
  itemId,
  onBack,
  onOpenPermit,
}: {
  itemId: string
  onBack: () => void
  /** Open the permit a movement came from (owner, 2026-12-12). */
  onOpenPermit?: (permitId: string) => void
}) {
  const { t } = useTranslation()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [body, setBody] = useState<ItemPageBody | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  // The same search and paging the reports use: the owner will not scroll to the
  // end of a long ledger (2026-12-12), and one pattern is easier than two.
  const [moveType, setMoveType] = useState('')
  const batchesTable = useTable(body?.batches ?? [], (row) =>
    [row.chamberCode, row.productionDate, row.expiryDate, row.band].join(' '),
  )
  const movementsTable = useTable(
    (body?.movements ?? []).filter((row) => moveType === '' || row.type === moveType),
    (row) =>
      [row.movementDate, row.type, row.chamberCode, row.productionDate, row.permitNo ?? '', row.qtyDelta].join(' '),
  )

  const load = useCallback(() => {
    setLoading(true)
    fetchItemOverview(itemId, from === '' ? undefined : from, to === '' ? undefined : to)
      .then((answer) => {
        setBody(answer)
        setProblem(null)
      })
      .catch((failure: unknown) => setProblem(failure instanceof Error ? failure.message : String(failure)))
      .finally(() => setLoading(false))
  }, [itemId, from, to])

  useEffect(() => {
    load()
  }, [load])

  if (problem !== null) {
    return <ErrorState title={t('itemDetail.error')} body={problem} onRetry={load} />
  }
  if (loading && body === null) return <Skeleton rows={4} />
  if (body === null) return null

  const filtered = from !== '' || to !== ''

  return (
    <div className="page">
      <button type="button" className="btn btn-ghost" onClick={onBack} style={{ marginBottom: 8 }}>
        {t('itemDetail.back')}
      </button>

      <PageHeader
        title={body.item.nameAr}
        sub={`${body.item.code} · ${body.item.categoryName}`}
      />

      <section className="panel">
        <div className="panel-body" style={{ display: 'flex', gap: 16, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          {/* The heading names the control, so من and إلى can stay two words. */}
          <div className="date-filter">
            <span className="date-filter-title">{t('itemDetail.filterBy')}</span>
            <div className="date-filter-row">
              <label className="field">
                <span>{t('itemDetail.from')}</span>
                <DateField value={from} onChange={setFrom} label={t('itemDetail.from')} />
              </label>
              <label className="field">
                <span>{t('itemDetail.to')}</span>
                <DateField value={to} onChange={setTo} label={t('itemDetail.to')} />
              </label>
            </div>
          </div>
          {filtered && (
            <button type="button" className="btn" onClick={() => { setFrom(''); setTo('') }}>
              {t('itemDetail.clear')}
            </button>
          )}
          <div style={{ marginInlineStart: 'auto', textAlign: 'end' }}>
            <div className="inline-note">{t('itemDetail.total')}</div>
            <div style={{ fontSize: 22, fontWeight: 700 }}>
              <Qty value={body.totals.qty} /> <span className="inline-note">{t('itemDetail.cartons')}</span>
            </div>
            <div className="inline-note">
              {t('itemDetail.summary', { batches: body.totals.batches, chambers: body.totals.chambers })}
            </div>
          </div>
        </div>
      </section>

      <section className="panel">
        <h3 style={{ margin: '0 0 8px' }}>{t('itemDetail.chambers')}</h3>
        {body.chambers.length === 0 ? (
          <p className="inline-note">{t('itemDetail.noChambers')}</p>
        ) : (
          <>
            <div className="detail-tables">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('itemDetail.chamber')}</th>
                    <th>{t('itemDetail.batchesCount')}</th>
                    <th>{t('itemDetail.qty')}</th>
                  </tr>
                </thead>
                <tbody>
                  {body.chambers.map((row) => (
                    <tr key={row.warehouseId}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{row.nameAr}</div>
                        <div className="inline-note" dir="ltr">{row.code}</div>
                      </td>
                      <td>{formatQty(row.batchCount)}</td>
                      <td><Qty value={row.qty} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="list-plain detail-phone">
              {body.chambers.map((row) => (
                <li key={row.warehouseId}>
                  <div className="dc-head">
                    <span>{row.nameAr}</span>
                    <span className="inline-note" dir="ltr">{row.code}</span>
                  </div>
                  <div className="dc-row">
                    <span>{t('itemDetail.batchesCount')}</span>
                    <span>{formatQty(row.batchCount)}</span>
                  </div>
                  <div className="dc-row">
                    <span>{t('itemDetail.qty')}</span>
                    <span><Qty value={row.qty} /></span>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="panel">
        <h3 style={{ margin: '0 0 8px' }}>{t('itemDetail.batches')}</h3>
        {body.batches.length === 0 ? (
          <p className="inline-note">{t('itemDetail.noBatches')}</p>
        ) : (
          <>
            {batchesTable.tools}
            <div className="detail-tables">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('itemDetail.chamber')}</th>
                    <th>{t('itemDetail.production')}</th>
                    <th>{t('itemDetail.expiry')}</th>
                    <th>{t('itemDetail.state')}</th>
                    <th>{t('itemDetail.qty')}</th>
                  </tr>
                </thead>
                <tbody>
                  {batchesTable.visible.map(({ row, offPage }) => (
                    <tr key={row.batchId} className={rowClass(offPage)}>
                      <td dir="ltr">{row.chamberCode}</td>
                      <td><span dir="ltr">{formatDate(row.productionDate)}</span></td>
                      <td><span dir="ltr">{formatDate(row.expiryDate)}</span></td>
                      <td>{t(`itemDetail.band.${BAND_KEY[row.band] ?? 'fresh'}`)}</td>
                      <td><Qty value={row.qty} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="list-plain detail-phone">
              {batchesTable.visible.filter((entry) => !entry.offPage).map(({ row }) => (
                <li key={row.batchId}>
                  <div className="dc-head">
                    <span dir="ltr">{row.chamberCode}</span>
                    <span>{t(`itemDetail.band.${BAND_KEY[row.band] ?? 'fresh'}`)}</span>
                  </div>
                  <div className="dc-row">
                    <span>{t('itemDetail.production')}</span>
                    <span dir="ltr">{formatDate(row.productionDate)}</span>
                  </div>
                  <div className="dc-row">
                    <span>{t('itemDetail.expiry')}</span>
                    <span dir="ltr">{formatDate(row.expiryDate)}</span>
                  </div>
                  <div className="dc-row">
                    <span>{t('itemDetail.qty')}</span>
                    <span><Qty value={row.qty} /></span>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="panel">
        <h3 style={{ margin: '0 0 8px' }}>{t('itemDetail.movements')}</h3>
        <div className="move-filter">
          <label className="field">
            <span>{t('itemDetail.moveType')}</span>
            <select value={moveType} onChange={(event) => setMoveType(event.target.value)}>
              <option value="">{t('itemDetail.moveTypeAll')}</option>
              {MOVE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(`itemDetail.move.${type}`, { defaultValue: type })}
                </option>
              ))}
            </select>
          </label>
        </div>
        {movementsTable.tools}
        {body.movements.length === 0 ? (
          <p className="inline-note">{t('itemDetail.noMovements')}</p>
        ) : (
          <>
            <div className="detail-tables">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('itemDetail.date')}</th>
                    <th>{t('itemDetail.type')}</th>
                    <th>{t('itemDetail.chamber')}</th>
                    <th>{t('itemDetail.production')}</th>
                    <th>{t('itemDetail.qty')}</th>
                    <th>{t('itemDetail.paper')}</th>
                  </tr>
                </thead>
                <tbody>
                  {movementsTable.visible.map(({ row, offPage }) => (
                    <tr key={row.id} className={rowClass(offPage)}>
                      <td><span dir="ltr">{formatDate(row.movementDate)}</span></td>
                      <td>{t(`itemDetail.move.${row.type}`, { defaultValue: row.type })}</td>
                      <td dir="ltr">{row.chamberCode}</td>
                      <td><span dir="ltr">{formatDate(row.productionDate)}</span></td>
                      <td><Qty value={row.qtyDelta} /></td>
                      <td dir="ltr">
                        {row.permitId ? (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => onOpenPermit?.(row.permitId as string)}
                          >
                            {row.permitNo ?? t('itemDetail.paper')}
                          </button>
                        ) : (
                          row.permitNo ?? row.destinationName ?? t('batches.movNoPermit')
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="list-plain detail-phone">
              {movementsTable.visible.filter((entry) => !entry.offPage).map(({ row }) => (
                <li key={row.id}>
                  <div className="dc-head">
                    <span>{t(`itemDetail.move.${row.type}`, { defaultValue: row.type })}</span>
                    <span dir="ltr">{formatDate(row.movementDate)}</span>
                  </div>
                  <div className="dc-row">
                    <span>{t('itemDetail.chamber')}</span>
                    <span dir="ltr">{row.chamberCode}</span>
                  </div>
                  <div className="dc-row">
                    <span>{t('itemDetail.production')}</span>
                    <span dir="ltr">{formatDate(row.productionDate)}</span>
                  </div>
                  <div className="dc-row">
                    <span>{t('itemDetail.qty')}</span>
                    <span><Qty value={row.qtyDelta} /></span>
                  </div>
                  {(row.permitNo ?? row.destinationName) !== null && (
                    <div className="dc-row">
                      <span>{t('itemDetail.paper')}</span>
                      {row.permitId ? (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => onOpenPermit?.(row.permitId as string)}
                        >
                          {row.permitNo ?? t('itemDetail.paper')}
                        </button>
                      ) : (
                        <span>{row.permitNo ?? row.destinationName ?? t('batches.movNoPermit')}</span>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  )
}
