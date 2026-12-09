/**
 * الدفعات: the stock as it actually sits, one row per batch.
 *
 * A batch is the unit: the chamber and the item are labels on it, its production
 * date fixed its expiry the day it was created, and its own balance is the only
 * stock a dispatch against it can use. The screen is read-only; what moves a
 * balance is a movement, and the batch detail lists them so a wrong number can be
 * traced to the line that made it.
 *
 * The list is paged, and the item and the expiry date are asked of the server:
 * one item with one expiry date is one batch, so those two fields are how a
 * storekeeper reaches the batch on the label in front of him. Filtering the page
 * in the browser would hide a batch that sits past it.
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  fetchBatchMovements,
  fetchBatchPage,
  fetchItemOptions,
  type BatchBand,
  type BatchMovement,
  type BatchRecord,
} from './api'
import { EmptyState, ErrorState, PageHeader, Pill, Qty, Skeleton, formatDate, formatQty, roleName, useAsync } from './ui'

const BANDS: BatchBand[] = ['ok', 'yellow', 'expired']
const PAGE = 50
const MOVEMENT_PAGE = 50

function bandTone(band: BatchBand) {
  if (band === 'ok' || band === 'green') return 'ok' as const
  if (band === 'expired' || band === 'red') return 'bad' as const
  return 'warn' as const
}

export function Batches({
  focus,
  onFocusConsumed,
}: {
  /** A batch another screen asked to open, named by its item and expiry date:
   *  one item with one expiry date is one batch. */
  focus?: { itemId: string; expiryDate: string } | null
  onFocusConsumed?: () => void
} = {}) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const [band, setBand] = useState('')
  const [itemId, setItemId] = useState(focus?.itemId ?? '')
  const [expiryDate, setExpiryDate] = useState(focus?.expiryDate ?? '')

  const [rows, setRows] = useState<BatchRecord[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [moreLoading, setMoreLoading] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const [openId, setOpenId] = useState<string | null>(null)
  const [movements, setMovements] = useState<BatchMovement[]>([])
  const [movementCursor, setMovementCursor] = useState<string | null>(null)
  const [movementProblem, setMovementProblem] = useState<string | null>(null)
  const [movementLoading, setMovementLoading] = useState(false)

  const items = useAsync(useCallback(() => fetchItemOptions(), []))

  const filters = useCallback(
    () => ({
      band: band === '' ? undefined : band,
      itemId: itemId === '' ? undefined : itemId,
      expiryDate: expiryDate === '' ? undefined : expiryDate,
      limit: PAGE,
    }),
    [band, itemId, expiryDate],
  )

  const loadFirst = useCallback(async () => {
    setLoading(true)
    setProblem(null)
    try {
      const page = await fetchBatchPage(filters())
      setRows(page.rows)
      setCursor(page.nextCursor)
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
      setRows([])
      setCursor(null)
    } finally {
      setLoading(false)
    }
  }, [filters])

  useEffect(() => {
    void loadFirst()
  }, [loadFirst])

  const loadMore = useCallback(async () => {
    if (cursor === null || moreLoading) return
    setMoreLoading(true)
    try {
      const page = await fetchBatchPage({ ...filters(), cursor })
      setRows((current) => [...current, ...page.rows])
      setCursor(page.nextCursor)
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setMoreLoading(false)
    }
  }, [cursor, filters, moreLoading])

  const shown = rows.filter((row) => {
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

  // Another screen asked for one batch: narrow the list to it, so the page the
  // server returns holds it, then open it. The filters stay, so the reader can
  // clear them and go back to the whole list.
  useEffect(() => {
    if (focus === null || focus === undefined) return
    setSearch('')
    setBand('')
    setItemId(focus.itemId)
    setExpiryDate(focus.expiryDate)
  }, [focus])

  useEffect(() => {
    if (focus === null || focus === undefined || rows.length === 0) return
    const hit =
      rows.find((row) => row.itemId === focus.itemId && row.expiryDate === focus.expiryDate) ?? rows[0]
    if (hit === undefined) return
    setOpenId(hit.id)
    onFocusConsumed?.()
  }, [focus, rows, onFocusConsumed])

  const loadMovements = useCallback(async (batchId: string) => {
    setMovementProblem(null)
    setMovements([])
    setMovementCursor(null)
    setMovementLoading(true)
    try {
      const page = await fetchBatchMovements(batchId, MOVEMENT_PAGE)
      setMovements(page.rows)
      setMovementCursor(page.nextCursor)
    } catch (failure) {
      setMovementProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setMovementLoading(false)
    }
  }, [])

  useEffect(() => {
    if (openId === null) return
    void loadMovements(openId)
  }, [openId, loadMovements])

  const moreMovements = useCallback(async () => {
    if (openId === null || movementCursor === null || movementLoading) return
    setMovementLoading(true)
    try {
      const page = await fetchBatchMovements(openId, MOVEMENT_PAGE, movementCursor)
      setMovements((current) => [...current, ...page.rows])
      setMovementCursor(page.nextCursor)
    } catch (failure) {
      setMovementProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setMovementLoading(false)
    }
  }, [movementCursor, movementLoading, openId])

  const filtered = band !== '' || itemId !== '' || expiryDate !== '' || search.trim() !== ''

  return (
    <div className="page">
      <PageHeader title={t('batches.title')} sub={t('batches.sub', { count: rows.length })} />

      <div className="items-toolbar">
        <label className="field items-search">
          <span>{t('batches.search')}</span>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('batches.searchPlaceholder')} />
        </label>
        <label className="field">
          <span>{t('batches.filterItem')}</span>
          <select value={itemId} onChange={(event) => setItemId(event.target.value)}>
            <option value="">{t('batches.allItems')}</option>
            {(items.data ?? []).map((option) => (
              <option key={option.id} value={option.id}>
                {option.nameAr}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t('batches.filterExpiry')}</span>
          <input dir="ltr" type="date" value={expiryDate} onChange={(event) => setExpiryDate(event.target.value)} />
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
        {filtered && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setSearch('')
              setBand('')
              setItemId('')
              setExpiryDate('')
            }}
          >
            {t('batches.clear')}
          </button>
        )}
      </div>

      {loading && <Skeleton rows={5} />}
      {!loading && problem !== null && <ErrorState title={t('batches.error')} body={problem} onRetry={() => void loadFirst()} />}
      {!loading && problem === null && shown.length === 0 && (
        <EmptyState title={t('batches.empty.title')} body={t('batches.empty.body')} />
      )}

      {!loading && problem === null && shown.length > 0 && (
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
                  {shown.map((row) => (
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
                        <Qty value={row.qtyOnHand} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="list-plain items-phone">
              {shown.map((row) => (
                <li key={row.id}>
                  <div className="ci-main">
                    <span>{row.itemNameAr}</span>
                    <span className="num" dir="ltr">
                      <Qty value={row.qtyOnHand} />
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

            {cursor !== null && (
              <div className="panel-body">
                <button type="button" className="btn btn-ghost" onClick={() => void loadMore()} disabled={moreLoading}>
                  {moreLoading ? t('batches.loadingMore') : t('batches.loadMore')}
                </button>
              </div>
            )}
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
                      <dd dir="ltr"><Qty value={open.qtyOnHand} /></dd>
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
                  {movementCursor !== null && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => void moreMovements()}
                      disabled={movementLoading}
                    >
                      {movementLoading ? t('batches.loadingMore') : t('batches.movementsMore')}
                    </button>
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
