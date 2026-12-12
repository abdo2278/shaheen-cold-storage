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
  ApiError,
  correctBatch,
  fetchBatchMovements,
  fetchBatchPage,
  fetchChambers,
  fetchItemOptions,
  type BatchBand,
  type BatchMovement,
  type BatchRecord,
} from './api'
import {
  DateField,
  EmptyState,
  ErrorState,
  PageHeader,
  Pager,
  Pill,
  Qty,
  Skeleton,
  formatDate,
  formatQty,
  roleName,
  useAsync,
} from './ui'
import { bandTone } from './bands'

const BANDS: BatchBand[] = ['ok', 'yellow', 'expired']
/** The list pages at 30, the same as every other list. */
const PAGE = 30
const MOVEMENT_PAGE = 50

export function Batches({
  focus,
  onFocusConsumed,
  onOpenPermit,
  canCorrect = false,
}: {
  /** A batch another screen asked to open, named by its item and expiry date:
   *  one item with one expiry date is one batch. */
  focus?: { itemId: string; expiryDate: string } | null
  onFocusConsumed?: () => void
  /** Open the permit a movement came from, so the card is a way in and not a
   *  dead end (owner, 2026-12-12: "where is the permit number?"). */
  onOpenPermit?: (permitId: string) => void
  /** The admin's correction: a batch received with the wrong date or in the wrong
   *  chamber. Nobody else sees the form. */
  canCorrect?: boolean
} = {}) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const [band, setBand] = useState('')
  const [itemId, setItemId] = useState(focus?.itemId ?? '')
  const [expiryDate, setExpiryDate] = useState(focus?.expiryDate ?? '')

  const [rows, setRows] = useState<BatchRecord[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [problem, setProblem] = useState<string | null>(null)

  const [openId, setOpenId] = useState<string | null>(null)
  const [movements, setMovements] = useState<BatchMovement[]>([])
  const [movementCursor, setMovementCursor] = useState<string | null>(null)
  const [movementProblem, setMovementProblem] = useState<string | null>(null)
  const [movementLoading, setMovementLoading] = useState(false)

  // Correcting the batch that was received wrong: the production date (the expiry
  // follows it on the server) or the chamber. The reason is not optional: it is
  // what the audit row says in six months' time.
  const [correcting, setCorrecting] = useState(false)
  const [correctDate, setCorrectDate] = useState('')
  const [correctChamberId, setCorrectChamberId] = useState('')
  const [correctReason, setCorrectReason] = useState('')
  const [correctBusy, setCorrectBusy] = useState(false)
  const [correctProblem, setCorrectProblem] = useState<string | null>(null)
  const [correctNotice, setCorrectNotice] = useState<string | null>(null)

  const items = useAsync(useCallback(() => fetchItemOptions(), []))

  const filters = useCallback(
    () => ({
      band: band === '' ? undefined : band,
      itemId: itemId === '' ? undefined : itemId,
      expiryDate: expiryDate === '' ? undefined : expiryDate,
      limit: PAGE,
      page,
    }),
    [band, itemId, expiryDate, page],
  )

  const loadFirst = useCallback(async () => {
    setLoading(true)
    setProblem(null)
    try {
      const answer = await fetchBatchPage(filters())
      setRows(answer.rows)
      setTotal(answer.total)
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
      setRows([])
      setTotal(0)
    } finally {
      setLoading(false)
    }
  }, [filters])

  useEffect(() => {
    void loadFirst()
  }, [loadFirst])

  // A new filter is a new list, so it starts at its first page.
  useEffect(() => {
    setPage(1)
  }, [band, itemId, expiryDate])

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

  // The chambers a correction can move the batch into. Only an admin asks for the
  // form, so only an admin's screen asks the server for the list.
  const chambers = useAsync(useCallback(() => (canCorrect ? fetchChambers() : Promise.resolve([])), [canCorrect]))

  function startCorrect() {
    if (open === null) return
    setCorrectDate(open.productionDate)
    setCorrectChamberId(open.warehouseId)
    setCorrectReason('')
    setCorrectProblem(null)
    setCorrectNotice(null)
    setCorrecting(true)
  }

  async function saveCorrect() {
    if (open === null) return
    if (correctReason.trim().length < 3) {
      setCorrectProblem(t('batches.correct.reasonRequired'))
      return
    }
    // Only what he actually changed goes to the server: sending both fields back
    // unchanged would look like a correction of both.
    const input: { productionDate?: string; warehouseId?: string; reason: string } = {
      reason: correctReason.trim(),
    }
    if (correctDate !== '' && correctDate !== open.productionDate) input.productionDate = correctDate
    if (correctChamberId !== '' && correctChamberId !== open.warehouseId) input.warehouseId = correctChamberId
    if (input.productionDate === undefined && input.warehouseId === undefined) {
      setCorrectProblem(t('batches.correct.nothingChanged'))
      return
    }
    setCorrectBusy(true)
    setCorrectProblem(null)
    setCorrectNotice(null)
    try {
      await correctBatch(open.id, input)
      setCorrecting(false)
      setCorrectNotice(t('batches.correct.saved'))
      await loadFirst()
      if (openId !== null) await loadMovements(openId)
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.code : ''
      if (code === 'BATCH_EXISTS') setCorrectProblem(t('batches.correct.exists'))
      else if (code === 'VALIDATION_FAILED') setCorrectProblem(t('batches.correct.invalid'))
      else setCorrectProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setCorrectBusy(false)
    }
  }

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
      <PageHeader title={t('batches.title')} sub={t('batches.sub', { count: total })} />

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
          <DateField value={expiryDate} onChange={setExpiryDate} label={t('batches.filterExpiry')} />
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

            <div className="panel-body">
              <Pager
                state={t('batches.pagerState', {
                  page,
                  pages: Math.max(1, Math.ceil(total / PAGE)),
                  total,
                })}
                page={page}
                pageCount={Math.max(1, Math.ceil(total / PAGE))}
                onPrev={() => setPage((value) => Math.max(1, value - 1))}
                onNext={() =>
                  setPage((value) => Math.min(Math.max(1, Math.ceil(total / PAGE)), value + 1))
                }
              />
            </div>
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

                  {canCorrect && !correcting && (
                    <div className="row-actions">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={startCorrect}>
                        {t('batches.correct.open')}
                      </button>
                    </div>
                  )}

                  {canCorrect && correcting && (
                    <div className="batch-correct">
                      <h4 className="sub-title">{t('batches.correct.title')}</h4>
                      <span className="inline-note">{t('batches.correct.hint')}</span>
                      <label className="field">
                        <span>{t('batches.col.produced')}</span>
                        <DateField value={correctDate} onChange={setCorrectDate} />
                      </label>
                      <label className="field">
                        <span>{t('batches.col.chamber')}</span>
                        <select
                          value={correctChamberId}
                          onChange={(event) => setCorrectChamberId(event.target.value)}
                        >
                          {(chambers.data ?? []).map((chamber) => (
                            <option key={chamber.id} value={chamber.id}>
                              {chamber.nameAr}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        <span>{t('batches.correct.reason')}</span>
                        <input
                          className="batch-correct-reason"
                          value={correctReason}
                          onChange={(event) => setCorrectReason(event.target.value)}
                          placeholder={t('batches.correct.reasonHint')}
                        />
                      </label>
                      <span className="inline-note">{t('batches.correct.expiryNote')}</span>
                      {correctProblem !== null && <p className="form-error">{correctProblem}</p>}
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={correctBusy}
                          onClick={() => void saveCorrect()}
                        >
                          {t('batches.correct.save')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          disabled={correctBusy}
                          onClick={() => {
                            setCorrecting(false)
                            setCorrectProblem(null)
                          }}
                        >
                          {t('common.cancel')}
                        </button>
                      </div>
                    </div>
                  )}

                  {correctNotice !== null && <div className="notice notice-ok">{correctNotice}</div>}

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
                            <th>{t('batches.movPermit')}</th>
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
                              <td dir="ltr">{formatDate(movement.movementDate)}</td>
                              <td dir="ltr">
                                {movement.permitId ? (
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => onOpenPermit?.(movement.permitId as string)}
                                  >
                                    {movement.permitNo ?? t('batches.movPermit')}
                                  </button>
                                ) : (
                                  <span className="inline-note">{t('batches.movNoPermit')}</span>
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
