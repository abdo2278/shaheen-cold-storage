/**
 * الدفعات: the stock as it actually sits, one row per batch.
 *
 * A batch is the unit: the chamber and the item are labels on it, its production
 * date fixed its expiry the day it was created, and its own balance is the only
 * stock a dispatch against it can use. The screen is read-only; what moves a
 * balance is a movement, and the batch detail lists them so a wrong number can be
 * traced to the line that made it.
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  fetchBatchMovements,
  fetchBatchRecords,
  type BatchBand,
  type BatchMovement,
  type BatchRecord,
} from './api'
import { EmptyState, ErrorState, PageHeader, Pill, Skeleton, formatDate, formatQty, roleName, useAsync } from './ui'

const BANDS: BatchBand[] = ['ok', 'yellow', 'expired']

function bandTone(band: BatchBand) {
  if (band === 'ok' || band === 'green') return 'ok' as const
  if (band === 'expired' || band === 'red') return 'bad' as const
  return 'warn' as const
}

function cartons(value: number): string {
  return formatQty(value)
}

export function Batches() {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const [band, setBand] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [movements, setMovements] = useState<BatchMovement[]>([])
  const [movementProblem, setMovementProblem] = useState<string | null>(null)

  const list = useAsync(
    useCallback(() => fetchBatchRecords({ band: band === '' ? undefined : band }), [band]),
  )
  const rows = (list.data ?? []).filter((row) => {
    const needle = search.trim().toLowerCase()
    if (needle === '') return true
    return (
      row.itemNameAr.toLowerCase().includes(needle) ||
      row.itemCode.toLowerCase().includes(needle) ||
      (row.itemNameEn ?? '').toLowerCase().includes(needle) ||
      row.warehouseCode.toLowerCase().includes(needle)
    )
  })

  const open = rows.find((row) => row.id === openId) ?? null

  const loadMovements = useCallback(async (batchId: string) => {
    setMovementProblem(null)
    setMovements([])
    try {
      setMovements(await fetchBatchMovements(batchId))
    } catch (failure) {
      setMovementProblem(failure instanceof Error ? failure.message : String(failure))
    }
  }, [])

  useEffect(() => {
    if (openId === null) return
    void loadMovements(openId)
  }, [openId, loadMovements])

  return (
    <div className="page">
      <PageHeader title={t('batches.title')} sub={t('batches.sub', { count: rows.length })} />

      <div className="items-toolbar">
        <label className="field items-search">
          <span>{t('batches.search')}</span>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('batches.searchPlaceholder')} />
        </label>
        <label className="field">
          <span>{t('batches.col.band')}</span>
          <select value={band} onChange={(event) => setBand(event.target.value)}>
            <option value="">{t('batches.allBands')}</option>
            {BANDS.map((value) => (
              <option key={value} value={value}>
                {t(`bandValue.${value}`)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {list.loading && <Skeleton rows={5} />}
      {list.error && <ErrorState title={t('batches.error')} body={list.error} onRetry={list.reload} />}
      {!list.loading && !list.error && rows.length === 0 && (
        <EmptyState title={t('batches.empty.title')} body={t('batches.empty.body')} />
      )}

      {!list.loading && !list.error && rows.length > 0 && (
        <div className="split split-items">
          <section className="panel">
            <div className="desk-only table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('batches.col.item')}</th>
                    <th>{t('batches.col.chamber')}</th>
                    <th>{t('batches.col.produced')}</th>
                    <th>{t('batches.col.expires')}</th>
                    <th>{t('batches.col.band')}</th>
                    <th className="num">{t('batches.col.qty')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id} aria-selected={row.id === openId} onClick={() => setOpenId(row.id)}>
                      <td>
                        <div>{row.itemNameAr}</div>
                        <div className="inline-note" dir="ltr">
                          {row.itemCode}
                        </div>
                      </td>
                      <td dir="ltr">{row.warehouseCode}</td>
                      <td dir="ltr">{formatDate(row.productionDate)}</td>
                      <td dir="ltr">{formatDate(row.expiryDate)}</td>
                      <td>
                        <Pill tone={bandTone(row.band)}>{t(`bandValue.${row.band}`, { defaultValue: row.band })}</Pill>
                      </td>
                      <td className="num" dir="ltr">
                        {cartons(row.qtyOnHand)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="list-plain items-phone">
              {rows.map((row) => (
                <li key={row.id}>
                  <div className="ci-main">
                    <span>{row.itemNameAr}</span>
                    <span className="num" dir="ltr">
                      {cartons(row.qtyOnHand)}
                    </span>
                  </div>
                  <div className="ci-sub">
                    <span dir="ltr">{row.itemCode}</span>
                    <span dir="ltr">{row.warehouseCode}</span>
                    <span dir="ltr">{formatDate(row.expiryDate)}</span>
                    <Pill tone={bandTone(row.band)}>{t(`bandValue.${row.band}`, { defaultValue: row.band })}</Pill>
                  </div>
                  <div className="row-actions">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpenId(row.id)}>
                      {t('batches.open')}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <aside className="panel split-aside">
            {open === null && (
              <div className="panel-body">
                <EmptyState title={t('batches.pick')} />
              </div>
            )}

            {open !== null && (
              <>
                <div className="panel-head">
                  <span className="panel-title" dir="ltr">
                    {open.itemCode}
                  </span>
                  <Pill tone={bandTone(open.band)}>{t(`bandValue.${open.band}`, { defaultValue: open.band })}</Pill>
                </div>
                <div className="panel-body">
                  <dl className="kv">
                    <div>
                      <dt>{t('batches.col.item')}</dt>
                      <dd>{open.itemNameAr}</dd>
                    </div>
                    <div>
                      <dt>{t('batches.col.chamber')}</dt>
                      <dd dir="ltr">{open.warehouseCode}</dd>
                    </div>
                    <div>
                      <dt>{t('batches.col.produced')}</dt>
                      <dd dir="ltr">{formatDate(open.productionDate)}</dd>
                    </div>
                    <div>
                      <dt>{t('batches.col.expires')}</dt>
                      <dd dir="ltr">{formatDate(open.expiryDate)}</dd>
                    </div>
                    <div>
                      <dt>{t('batches.col.qty')}</dt>
                      <dd dir="ltr">{cartons(open.qtyOnHand)}</dd>
                    </div>
                    <div>
                      <dt>{t('batches.shelfLife')}</dt>
                      <dd>{t('items.months', { count: open.shelfLifeMonths })}</dd>
                    </div>
                  </dl>

                  <h4 className="sub-title">{t('batches.movements')}</h4>
                  {movementProblem !== null && <p className="form-error">{movementProblem}</p>}
                  {movementProblem === null && movements.length === 0 && (
                    <p className="muted">{t('batches.movementsEmpty')}</p>
                  )}
                  {movements.length > 0 && (
                    <div className="table-scroll">
                      <table className="data-table" style={{ marginBlockStart: 8 }}>
                        <thead>
                          <tr>
                            <th>{t('batches.movType')}</th>
                            <th className="num">{t('batches.col.qty')}</th>
                            <th>{t('batches.movDate')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {movements.map((movement) => (
                            <tr key={movement.id} style={{ cursor: 'default' }}>
                              <td>
                                <div>{t(`permits.direction.${movement.type}`, { defaultValue: movement.type })}</div>
                                {movement.storekeeperName !== null && (
                                  <div className="inline-note">{roleName(t, movement.storekeeperName)}</div>
                                )}
                              </td>
                              <td className="num" dir="ltr">
                                {formatQty(movement.qty)}
                              </td>
                              <td dir="ltr">
                                {formatDate(movement.movementDate)}
                                {movement.permitNo !== null && (
                                  <div className="inline-note">
                                    {t('batches.movPermit')} {movement.permitNo}
                                  </div>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}
          </aside>
        </div>
      )}
    </div>
  )
                                                                        }
