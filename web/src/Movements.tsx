/**
 * الحركات اليدوية: the four things an admin records by hand.
 *
 * The ledger already exists and is tested on the server; this screen is the way
 * to it without a workbook. One action at a time, the form on the side and the
 * recent movements beside it, because every one of these actions answers the
 * question "did it land?" and the answer is the row at the top of the list.
 *
 * A reversal does not delete anything: it records the opposite movement and
 * points at the one it answers, so the history stays true.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ApiError,
  fetchBatches,
  fetchPermitPdf,
  fetchReceiptNotePdf,
  type PrintLang,
  fetchChamberRows,
  fetchItemOptions,
  fetchMovements,
  postAdjustment,
  postOpeningInventory,
  postReturn,
  reverseMovement,
  type BatchView,
  type ChamberRow,
  type ItemOption,
  type MovementRow,
  fetchLedgerPdf,
  fetchMovementPage,
  downloadExport,
} from './api'
import {
  DateField,
  EmptyState,
  ErrorState,
  ForbiddenNotice,
  PageHeader,
  Pager,
  Pill,
  Skeleton,
  formatDate,
  useAsync,
} from './ui'

type Action = 'opening' | 'return' | 'adjustment' | 'reverse'

/**
 * What the ledger's type filter offers. A تسوية is two things to the office, so
 * it is two choices; رصيد افتتاحي is an inflow that came from a count, and the
 * server tells it apart by the movement's source.
 */
/** The ledger pages at 30, the same as every other list. */
const LEDGER_PAGE = 30

const TYPE_TOKENS = ['inflow', 'outflow', 'return', 'adjustmentIn', 'adjustmentOut', 'reversal', 'opening'] as const

export interface MovementsProps {
  canCreate: boolean
  canPrint?: boolean
  canAdjust: boolean
  canReverse: boolean
  canCount: boolean
  /** Pre-filled when the action starts from a chamber's own item row. */
  preset?: { itemId?: string; itemName?: string } | null
}

/** Today in the local calendar, which is the date a paper permit carries. */
function today(): string {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

function num(value: string | number | undefined | null): string {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) ? String(Number(parsed.toFixed(3))) : '0'
}

const TYPE_TONE: Record<string, 'ok' | 'warn' | 'bad' | 'neutral'> = {
  inflow: 'ok',
  outflow: 'neutral',
  return: 'ok',
  adjustment: 'warn',
  reversal: 'bad',
}

export function Movements({ canCreate, canPrint = false, canAdjust, canReverse, canCount, preset }: MovementsProps) {
  const { t } = useTranslation()

  const batches = useAsync(useCallback(() => fetchBatches(), []))
  const chambers = useAsync(useCallback(() => fetchChamberRows(), []))
  const items = useAsync(useCallback(() => fetchItemOptions(), []))

  const [ledgerItem, setLedgerItem] = useState('')
  const [ledgerExpiry, setLedgerExpiry] = useState('')
  const [ledgerTypes, setLedgerTypes] = useState<string[]>([])
  const ledgerItemName = (items.data ?? []).find((option) => option.id === ledgerItem)?.nameAr
  // The ledger pages at 30, like every other list: the server sends one page and
  // the true count, so "صفحة 2 من 9 · 264 حركة" is the number the rows add up to.
  const [ledgerPage, setLedgerPage] = useState(1)
  const ledger = useAsync(
    useCallback(
      () =>
        fetchMovementPage({
          limit: LEDGER_PAGE,
          page: ledgerPage,
          itemId: ledgerItem === '' ? undefined : ledgerItem,
          itemName: ledgerItemName,
          expiryDate: ledgerExpiry === '' ? undefined : ledgerExpiry,
          types: ledgerTypes,
        }),
      [ledgerItem, ledgerItemName, ledgerExpiry, ledgerTypes, ledgerPage],
    ),
  )

  // A new filter is a new list, so it starts at its first page.
  useEffect(() => {
    setLedgerPage(1)
  }, [ledgerItem, ledgerExpiry, ledgerTypes])

  const actions = useMemo(() => {
    const list: Action[] = []
    if (canCount) list.push('opening')
    if (canCreate) list.push('return')
    if (canAdjust) list.push('adjustment')
    if (canReverse) list.push('reverse')
    return list
  }, [canCount, canCreate, canAdjust, canReverse])

  const [action, setAction] = useState<Action>(actions[0] ?? 'return')
  const [problem, setProblem] = useState<string | null>(null)
  const [printProblem, setPrintProblem] = useState<string | null>(null)
  const [exportProblem, setExportProblem] = useState<string | null>(null)
  const [printing, setPrinting] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Opening balance
  const [openingChamber, setOpeningChamber] = useState('')
  const [openingItem, setOpeningItem] = useState(preset?.itemId ?? '')
  const [openingProduction, setOpeningProduction] = useState(today())
  const [openingCartons, setOpeningCartons] = useState('')
  const [openingBy, setOpeningBy] = useState('')
  const [openingNote, setOpeningNote] = useState('')

  // Return
  const [returnBatch, setReturnBatch] = useState('')
  const [returnQty, setReturnQty] = useState('')
  const [returnDate, setReturnDate] = useState(today())
  const [returnNote, setReturnNote] = useState('')

  // Adjustment
  const [adjustBatch, setAdjustBatch] = useState('')
  const [adjustDelta, setAdjustDelta] = useState('')
  const [adjustReason, setAdjustReason] = useState('')
  const [adjustDate, setAdjustDate] = useState(today())

  // Reversal
  const [reverseTarget, setReverseTarget] = useState<MovementRow | null>(null)
  const [reverseReason, setReverseReason] = useState('')

  // Which face the next printed sheet is drawn in. Arabic unless the counter is
  // handing the paper to an inspector or a client who does not read it.
  const [printLang, setPrintLang] = useState<PrintLang>('ar')

  useEffect(() => {
    if (!actions.includes(action) && actions.length > 0) setAction(actions[0]!)
  }, [actions, action])

  const batchById = useMemo(() => {
    const map = new Map<string, BatchView>()
    for (const batch of batches.data ?? []) map.set(batch.batchId, batch)
    return map
  }, [batches.data])

  const chamberOptions: ChamberRow[] = chambers.data ?? []
  const itemOptions: ItemOption[] = items.data ?? []
  const batchOptions = (batches.data ?? []).filter((batch) => Number(batch.availableQty) > 0)

  function reset() {
    setProblem(null)
    setDone(null)
  }

  /**
   * Opens the paper in a tab and lets the browser's own print dialog take it
   * from there. The tab is opened before the request because a popup blocker
   * only allows the click itself to open one.
   *
   * Two papers hang off one movement: the permit that releases stock, and the
   * goods received note that records stock arriving. Both print in the language
   * chosen beside the ledger.
   */
  async function printMovement(row: MovementRow, kind: 'permit' | 'receipt' = 'permit') {
    setPrintProblem(null)
    setPrinting(row.id)
    const tab = window.open('', '_blank')
    try {
      const blob =
        kind === 'receipt' ? await fetchReceiptNotePdf(row.id, printLang) : await fetchPermitPdf(row.id, printLang)
      const url = URL.createObjectURL(blob)
      if (tab === null) {
        const link = document.createElement('a')
        link.href = url
        link.download = `${kind === 'receipt' ? 'receipt' : 'permit'}-${row.permitNo ?? row.id}${
          printLang === 'en' ? '-en' : ''
        }.pdf`
        link.click()
      } else {
        tab.location.href = url
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (failure) {
      if (tab !== null) tab.close()
      const code = failure instanceof ApiError ? failure.code : ''
      setPrintProblem(
        code === 'PDF_NO_BROWSER'
          ? t('manual.printNoBrowser')
          : code === 'PDF_RENDER_FAILED'
            ? t('manual.printRenderFailed')
            : t('manual.printFailed'),
      )
    } finally {
      setPrinting(null)
    }
  }

  async function submitOpening() {
    reset()
    if (openingChamber === '' || openingItem === '' || openingCartons === '' || openingBy.trim() === '') {
      setProblem(t('manual.missing'))
      return
    }
    setBusy(true)
    try {
      await postOpeningInventory({
        warehouseId: openingChamber,
        countDate: today(),
        countedBy: openingBy.trim(),
        note: openingNote.trim() === '' ? undefined : openingNote.trim(),
        lines: [
          {
            itemId: openingItem,
            productionDate: openingProduction,
            countedCartons: Number(openingCartons),
          },
        ],
      })
      setDone(t('manual.done'))
      setOpeningCartons('')
      setOpeningNote('')
      ledger.reload()
      batches.reload()
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(false)
    }
  }

  async function submitReturn() {
    reset()
    if (returnBatch === '' || returnQty === '') {
      setProblem(t('manual.missing'))
      return
    }
    setBusy(true)
    try {
      await postReturn({
        batchId: returnBatch,
        qty: Number(returnQty),
        movementDate: returnDate,
        note: returnNote.trim() === '' ? undefined : returnNote.trim(),
      })
      setDone(t('manual.done'))
      setReturnQty('')
      setReturnNote('')
      ledger.reload()
      batches.reload()
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(false)
    }
  }

  async function submitAdjustment() {
    reset()
    if (adjustBatch === '' || adjustDelta === '' || adjustReason.trim().length < 3) {
      setProblem(t('manual.missing'))
      return
    }
    setBusy(true)
    try {
      await postAdjustment({
        batchId: adjustBatch,
        qtyDelta: Number(adjustDelta),
        reason: adjustReason.trim(),
        movementDate: adjustDate,
      })
      setDone(t('manual.done'))
      setAdjustDelta('')
      setAdjustReason('')
      ledger.reload()
      batches.reload()
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(false)
    }
  }

  async function submitReverse() {
    reset()
    if (reverseTarget === null) {
      setProblem(t('manual.reverseForm.pick'))
      return
    }
    if (reverseReason.trim().length < 3) {
      setProblem(t('manual.missing'))
      return
    }
    setBusy(true)
    try {
      await reverseMovement(reverseTarget.id, reverseReason.trim())
      setDone(t('manual.done'))
      setReverseReason('')
      setReverseTarget(null)
      ledger.reload()
      batches.reload()
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(false)
    }
  }

  /**
   * السجل إلى إكسل: the workbook holds the whole ledger with the filters on
   * screen, not the page in front of him, because the file goes to the office.
   */
  async function exportLedger() {
    setExportProblem(null)
    const query = new URLSearchParams()
    if (ledgerItem !== '') query.set('itemId', ledgerItem)
    if (ledgerExpiry !== '') query.set('expiryDate', ledgerExpiry)
    if (ledgerTypes.length > 0) query.set('types', ledgerTypes.join(','))
    const suffix = query.toString() === '' ? '' : `?${query.toString()}`
    try {
      await downloadExport(`/exports/ledger.xlsx${suffix}`, 'ledger.xlsx')
    } catch (failure) {
      setExportProblem(failure instanceof Error ? failure.message : String(failure))
    }
  }

  if (ledger.forbidden) return <ForbiddenNotice />
  if (actions.length === 0) return <ForbiddenNotice />

  /**
   * The ledger on paper.
   *
   * It used to be window.print() on the screen, so the sheet left as a picture of
   * the app. It now prints the server's A4 document for the same filters and the
   * same page the screen is showing (owner, 2026-12-15). If the document cannot be
   * fetched the screen says so rather than quietly printing a different thing.
   */
  async function printLedger(): Promise<void> {
    try {
      const blob = await fetchLedgerPdf({
        ...(ledgerItem === '' ? {} : { itemId: ledgerItem }),
        ...(ledgerExpiry === '' ? {} : { expiryDate: ledgerExpiry }),
        types: ledgerTypes,
        page: ledgerPage,
        limit: LEDGER_PAGE,
      })
      const tab = window.open('', '_blank')
      const url = URL.createObjectURL(blob)
      if (tab === null) {
        const link = document.createElement('a')
        link.href = url
        link.download = `ledger-${ledgerPage}.pdf`
        link.click()
      } else {
        tab.location.href = url
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const rows = ledger.data?.rows ?? []
  const ledgerTotal = ledger.data?.total ?? rows.length
  const ledgerPages = Math.max(1, Math.ceil(ledgerTotal / LEDGER_PAGE))

  return (
    <div className="page">
      {/* Printed above the ledger and nowhere else: the sheet has to say which
          rows it holds, or a filtered print reads as the whole ledger. */}
      <div className="print-head">
        <div className="print-brand">{t('app.short')}</div>
        <div className="print-title">{t('manual.ledger')}</div>
        <div className="print-date" dir="auto">
          {t('manual.printFilters', {
            item: ledgerItemName ?? t('manual.allItems'),
            expiry: ledgerExpiry === '' ? '—' : formatDate(ledgerExpiry),
            types:
              ledgerTypes.length === 0
                ? t('manual.allTypes')
                : ledgerTypes.map((token) => t(`manual.type.${token}`)).join(' · '),
          })}
        </div>
      </div>
      <PageHeader title={t('manual.title')} sub={t('manual.sub')}>
        <button type="button" className="btn btn-ghost no-print" onClick={() => void printLedger()}>
          {t('manual.printLedger')}
        </button>
        <button type="button" className="btn btn-ghost no-print" onClick={() => void exportLedger()}>
          {t('manual.exportLedger')}
        </button>
      </PageHeader>

      <div className="seg no-print" role="tablist" aria-label={t('manual.title')}>
        {actions.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={action === name}
            className={action === name ? 'seg-btn seg-btn-active' : 'seg-btn'}
            onClick={() => {
              setAction(name)
              reset()
            }}
          >
            {t(`manual.action.${name}`)}
          </button>
        ))}
      </div>

      {printProblem && (
        <div className="notice notice-error" role="alert">
          {printProblem}
        </div>
      )}
      {exportProblem && (
        <div className="notice notice-error" role="alert">
          {t('manual.exportProblem', { message: exportProblem })}
        </div>
      )}

      <div className="split split-chambers">
        <section className="panel">
          <div className="panel-head">
            <h3>{t('manual.ledger')}</h3>
            {/* One item with one expiry date is one batch, so these two answer
                "where did this batch go" without opening the batch screen. */}
            <div className="ledger-filters">
              <label className="field">
                <span>{t('manual.filterItem')}</span>
                <select value={ledgerItem} onChange={(event) => setLedgerItem(event.target.value)}>
                  <option value="">{t('manual.allItems')}</option>
                  {(items.data ?? []).map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.nameAr}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>{t('manual.filterExpiry')}</span>
                <DateField value={ledgerExpiry} onChange={setLedgerExpiry} label={t('manual.filterExpiry')} />
              </label>
              <div className="field">
                <span>{t('manual.printLang')}</span>
                <div className="chips-inline" role="group" aria-label={t('manual.printLang')}>
                  {(['ar', 'en'] as const).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      aria-pressed={printLang === lang}
                      className="chip-btn"
                      onClick={() => setPrintLang(lang)}
                    >
                      {t(`manual.printLang.${lang}`)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field ledger-types">
                <span>{t('manual.filterType')}</span>
                <div className="chips-inline" role="group" aria-label={t('manual.filterType')}>
                  {TYPE_TOKENS.map((token) => {
                    const on = ledgerTypes.includes(token)
                    return (
                      <button
                        key={token}
                        type="button"
                        aria-pressed={on}
                        className="chip-btn"
                        onClick={() =>
                          setLedgerTypes(on ? ledgerTypes.filter((held) => held !== token) : [...ledgerTypes, token])
                        }
                      >
                        {t(`manual.type.${token}`)}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          </div>
          {ledger.loading ? (
            <div className="panel-body">
              <Skeleton rows={5} />
            </div>
          ) : ledger.error ? (
            <div className="panel-body">
              <ErrorState title={t('manual.error')} body={ledger.error} onRetry={ledger.reload} />
            </div>
          ) : rows.length === 0 ? (
            <div className="panel-body">
              <EmptyState title={t('manual.ledgerEmpty')} />
            </div>
          ) : (
            <>
            <div className="desk-only table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('manual.col.date')}</th>
                    <th>{t('manual.col.type')}</th>
                    <th>{t('manual.col.item')}</th>
                    <th className="num">{t('manual.col.cartons')}</th>
                    <th>{t('manual.col.permit')}</th>
                    <th>{t('manual.col.reason')}</th>
                    {(canReverse || canPrint) && <th />}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const batch = batchById.get(row.batchId)
                    const amount = row.type === 'adjustment' ? row.qtyDelta : row.qty
                    return (
                      <tr key={row.id} style={{ cursor: 'default' }}>
                        <td dir="ltr">{formatDate(row.movementDate)}</td>
                        <td>
                          <Pill tone={TYPE_TONE[row.type] ?? 'neutral'}>
                            {row.source === 'opening_count'
                              ? t('manual.type.opening')
                              : row.type === 'adjustment'
                                ? t(row.qtyDelta < 0 ? 'manual.type.adjustmentOut' : 'manual.type.adjustmentIn')
                                : t(`manual.type.${row.type}`)}
                          </Pill>
                        </td>
                        <td>
                          <div>{row.itemNameAr ?? batch?.itemName ?? '—'}</div>
                          {row.warehouseCode !== undefined || batch?.chamberName ? (
                            <div className="inline-note">
                              {t('manual.chamberShort', { code: row.warehouseCode ?? batch?.chamberName ?? '' })}
                            </div>
                          ) : null}
                        </td>
                        <td className="num">{num(amount)}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          {row.permitNo !== null
                            ? t('chambers.permit', { no: row.permitNo })
                            : row.source === 'app' || row.source === 'opening_count'
                              ? t('manual.noPermit')
                              : t('manual.permitFromFile')}
                        </td>
                        <td className="muted">{row.reason ?? '—'}</td>
                        {(canReverse || canPrint) && (
                          <td>
                            <div className="ledger-actions">
                              {canPrint && row.permitNo !== null && (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  disabled={printing === row.id}
                                  onClick={() => void printMovement(row, 'permit')}
                                >
                                  {t('manual.printPermit')}
                                </button>
                              )}
                              {canPrint && (row.type === 'inflow' || row.type === 'return') && (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  disabled={printing === row.id}
                                  onClick={() => void printMovement(row, 'receipt')}
                                >
                                  {t('manual.printReceipt')}
                                </button>
                              )}
                              {canReverse &&
                                (row.type === 'reversal' ? (
                                  <span className="inline-note">{t('manual.notReversible')}</span>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => {
                                      setAction('reverse')
                                      setReverseTarget(row)
                                      setReverseReason('')
                                      reset()
                                    }}
                                  >
                                    {t('manual.reverseAction')}
                                  </button>
                                ))}
                            </div>
                          </td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {/* The ledger on a phone: the same rows, stacked, so nothing sits
                off the right edge behind a sideways scroll. */}
            <ul className="list-plain ledger-phone">
              {rows.map((row) => {
                const batch = batchById.get(row.batchId)
                const amount = row.type === 'adjustment' ? row.qtyDelta : row.qty
                return (
                  <li key={row.id}>
                    <div className="ci-main">
                      <span>{row.itemNameAr ?? batch?.itemName ?? '—'}</span>
                      <Pill tone={TYPE_TONE[row.type] ?? 'neutral'}>
                        {row.source === 'opening_count'
                          ? t('manual.type.opening')
                          : row.type === 'adjustment'
                            ? t(row.qtyDelta < 0 ? 'manual.type.adjustmentOut' : 'manual.type.adjustmentIn')
                            : t(`manual.type.${row.type}`)}
                      </Pill>
                    </div>
                    <dl>
                      <dt>{t('manual.col.date')}</dt>
                      <dd dir="ltr">{formatDate(row.movementDate)}</dd>
                      <dt>{t('manual.col.cartons')}</dt>
                      <dd className="num">{num(amount)}</dd>
                      {row.warehouseCode !== undefined ? (
                        <>
                          <dt>{t('manual.col.chamber')}</dt>
                          <dd>{t('manual.chamberShort', { code: row.warehouseCode })}</dd>
                        </>
                      ) : null}
                      <dt>{t('manual.col.permit')}</dt>
                      <dd>
                        {row.permitNo !== null
                          ? t('chambers.permit', { no: row.permitNo })
                          : row.source === 'app' || row.source === 'opening_count'
                            ? t('manual.noPermit')
                            : t('manual.permitFromFile')}
                      </dd>
                      {row.reason ? (
                        <>
                          <dt>{t('manual.col.reason')}</dt>
                          <dd className="muted">{row.reason}</dd>
                        </>
                      ) : null}
                    </dl>
                    {(canReverse || canPrint) && (
                      <div className="row-actions">
                        {canPrint && row.permitNo !== null && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={printing === row.id}
                            onClick={() => void printMovement(row, 'permit')}
                          >
                            {t('manual.printPermit')}
                          </button>
                        )}
                        {canPrint && (row.type === 'inflow' || row.type === 'return') && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={printing === row.id}
                            onClick={() => void printMovement(row, 'receipt')}
                          >
                            {t('manual.printReceipt')}
                          </button>
                        )}
                        {canReverse &&
                          (row.type === 'reversal' ? (
                            <span className="inline-note">{t('manual.notReversible')}</span>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => {
                                setAction('reverse')
                                setReverseTarget(row)
                                setReverseReason('')
                                reset()
                              }}
                            >
                              {t('manual.reverseAction')}
                            </button>
                          ))}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
            <div className="panel-body">
              <Pager
                state={t('manual.pagerState', { page: ledgerPage, pages: ledgerPages, total: ledgerTotal })}
                page={ledgerPage}
                pageCount={ledgerPages}
                onPrev={() => setLedgerPage((value) => Math.max(1, value - 1))}
                onNext={() => setLedgerPage((value) => Math.min(ledgerPages, value + 1))}
              />
            </div>
            </>
          )}
        </section>

        <aside className="panel split-aside mv-form no-print">
          <div className="panel-head">
            <h3>{t(`manual.action.${action}`)}</h3>
          </div>
          <div className="panel-body">
            {action === 'opening' && (
              <>
                <p className="muted">{t('manual.opening.help')}</p>
                <label className="field">
                  <span>{t('manual.opening.chamber')}</span>
                  <select value={openingChamber} onChange={(event) => setOpeningChamber(event.target.value)}>
                    <option value="">—</option>
                    {chamberOptions.map((chamber) => (
                      <option key={chamber.id} value={chamber.id}>
                        {chamber.code} · {chamber.nameAr}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>{t('manual.opening.item')}</span>
                  <select value={openingItem} onChange={(event) => setOpeningItem(event.target.value)}>
                    <option value="">—</option>
                    {itemOptions.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.nameAr} · {item.code}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="field-row">
                  <label className="field">
                    <span>{t('manual.opening.production')}</span>
                    <DateField value={openingProduction} onChange={setOpeningProduction} />
                  </label>
                  <label className="field">
                    <span>{t('manual.opening.cartons')}</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.001"
                      min="0"
                      dir="ltr"
                      value={openingCartons}
                      onChange={(event) => setOpeningCartons(event.target.value)}
                    />
                  </label>
                </div>
                <label className="field">
                  <span>{t('manual.opening.countedBy')}</span>
                  <input value={openingBy} onChange={(event) => setOpeningBy(event.target.value)} />
                </label>
                <label className="field">
                  <span>{t('manual.opening.note')}</span>
                  <input value={openingNote} onChange={(event) => setOpeningNote(event.target.value)} />
                </label>
                {problem && <p className="form-error">{problem}</p>}
                {done && <p className="inline-note">{done}</p>}
                <div className="row-actions">
                  <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void submitOpening()}>
                    {t('manual.opening.submit')}
                  </button>
                </div>
              </>
            )}

            {action === 'return' && (
              <>
                <p className="muted">{t('manual.returnForm.help')}</p>
                {batchOptions.length === 0 ? (
                  <div className="notice">{t('manual.needBatch')}</div>
                ) : (
                  <label className="field">
                    <span>{t('manual.returnForm.batch')}</span>
                    <select value={returnBatch} onChange={(event) => setReturnBatch(event.target.value)}>
                      <option value="">—</option>
                      {batchOptions.map((batch) => (
                        <option key={batch.batchId} value={batch.batchId}>
                          {batch.itemName} · {batch.chamberName} · {formatDate(batch.expiryDate)} · {num(batch.availableQty)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="field-row">
                  <label className="field">
                    <span>{t('manual.returnForm.qty')}</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.001"
                      min="0.001"
                      dir="ltr"
                      value={returnQty}
                      onChange={(event) => setReturnQty(event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>{t('manual.returnForm.date')}</span>
                    <DateField value={returnDate} onChange={setReturnDate} />
                  </label>
                </div>
                <label className="field">
                  <span>{t('manual.returnForm.note')}</span>
                  <input value={returnNote} onChange={(event) => setReturnNote(event.target.value)} />
                </label>
                {problem && <p className="form-error">{problem}</p>}
                {done && <p className="inline-note">{done}</p>}
                <div className="row-actions">
                  <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void submitReturn()}>
                    {t('manual.returnForm.submit')}
                  </button>
                </div>
              </>
            )}

            {action === 'adjustment' && (
              <>
                <p className="muted">{t('manual.adjustmentForm.help')}</p>
                {batchOptions.length === 0 ? (
                  <div className="notice">{t('manual.needBatch')}</div>
                ) : (
                  <label className="field">
                    <span>{t('manual.adjustmentForm.batch')}</span>
                    <select value={adjustBatch} onChange={(event) => setAdjustBatch(event.target.value)}>
                      <option value="">—</option>
                      {batchOptions.map((batch) => (
                        <option key={batch.batchId} value={batch.batchId}>
                          {batch.itemName} · {batch.chamberName} · {formatDate(batch.expiryDate)} · {num(batch.availableQty)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="field-row">
                  <label className="field">
                    <span>{t('manual.adjustmentForm.delta')}</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.001"
                      dir="ltr"
                      value={adjustDelta}
                      onChange={(event) => setAdjustDelta(event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>{t('manual.adjustmentForm.date')}</span>
                    <DateField value={adjustDate} onChange={setAdjustDate} />
                  </label>
                </div>
                <label className="field">
                  <span>{t('manual.adjustmentForm.reason')}</span>
                  <input value={adjustReason} onChange={(event) => setAdjustReason(event.target.value)} />
                </label>
                {problem && <p className="form-error">{problem}</p>}
                {done && <p className="inline-note">{done}</p>}
                <div className="row-actions">
                  <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void submitAdjustment()}>
                    {t('manual.adjustmentForm.submit')}
                  </button>
                </div>
              </>
            )}

            {action === 'reverse' && (
              <>
                <p className="muted">{t('manual.reverseForm.help')}</p>
                {reverseTarget === null ? (
                  <div className="notice">{t('manual.reverseForm.pick')}</div>
                ) : (
                  <>
                    <dl className="kv">
                      <div>
                        <dt>{t('manual.col.date')}</dt>
                        <dd dir="ltr">{formatDate(reverseTarget.movementDate)}</dd>
                      </div>
                      <div>
                        <dt>{t('manual.col.type')}</dt>
                        <dd>{t(`manual.type.${reverseTarget.type}`)}</dd>
                      </div>
                      <div>
                        <dt>{t('manual.col.cartons')}</dt>
                        <dd className="num">{num(reverseTarget.type === 'adjustment' ? reverseTarget.qtyDelta : reverseTarget.qty)}</dd>
                      </div>
                      <div>
                        <dt>{t('manual.col.item')}</dt>
                        <dd>{batchById.get(reverseTarget.batchId)?.itemName ?? '—'}</dd>
                      </div>
                    </dl>
                    <label className="field">
                      <span>{t('manual.reverseForm.reason')}</span>
                      <input value={reverseReason} onChange={(event) => setReverseReason(event.target.value)} />
                    </label>
                  </>
                )}
                {problem && <p className="form-error">{problem}</p>}
                {done && <p className="inline-note">{done}</p>}
                <div className="row-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy || reverseTarget === null}
                    onClick={() => void submitReverse()}
                  >
                    {t('manual.reverseForm.submit')}
                  </button>
                </div>
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
