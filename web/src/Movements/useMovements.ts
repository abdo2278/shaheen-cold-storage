/**
 * The four manual movements, their forms' state, and the ledger beside them.
 *
 * One action at a time, because every one of these answers the question "did it
 * land?" and the answer is the row at the top of the ledger. A reversal does not
 * delete anything: it records the opposite movement and points at the one it
 * answers, so the history stays true.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ApiError,
  downloadExport,
  fetchBatches,
  fetchChamberRows,
  fetchItemOptions,
  fetchLedgerPdf,
  fetchMovementPage,
  fetchPermitPdf,
  fetchReceiptNotePdf,
  postAdjustment,
  postOpeningInventory,
  postReturn,
  reverseMovement,
  type BatchView,
  type ChamberRow,
  type ItemOption,
  type MovementRow,
  type PrintLang,
} from '../api'
import { useToast } from '../ui'
import { errorTextFor } from '../error-messages'
import { useQuery, afterWrite } from '../query'
import { KEYS, LOOKUP, keysFor } from '../query-keys'
import { LEDGER_PAGE, today, type Action, type MovementsProps } from './helpers'
import { useListAddress, useOpeningListState } from '../use-list-address'
import type { ListSpec } from '../list-state'

/**
 * What the ledger keeps in the address: the item, the expiry date and the kinds
 * of movement. A storekeeper who filtered to one batch and opened its permit
 * comes back to the same rows.
 */
const LEDGER_SPEC: ListSpec = { filters: ['item', 'expiry', 'type'], sortable: [] }

export function useMovements({
  canCreate,
  canPrint = false,
  canAdjust,
  canReverse,
  canCount,
  preset,
}: MovementsProps) {
  const { t } = useTranslation()
  const { show } = useToast()

  const batches = useQuery(LOOKUP.batches, useCallback(() => fetchBatches(), []))
  const chambers = useQuery(LOOKUP.chambers, useCallback(() => fetchChamberRows(), []))
  const items = useQuery(LOOKUP.items, useCallback(() => fetchItemOptions(), []))

  const openedLedger = useOpeningListState('movements', LEDGER_SPEC)
  const [ledgerItem, setLedgerItem] = useState(() => openedLedger.filters.item ?? '')
  const [ledgerExpiry, setLedgerExpiry] = useState(() => openedLedger.filters.expiry ?? '')
  const [ledgerTypes, setLedgerTypes] = useState<string[]>(() =>
    openedLedger.filters.type === undefined || openedLedger.filters.type === ''
      ? []
      : openedLedger.filters.type.split(','),
  )
  const ledgerItemName = (items.data ?? []).find((option) => option.id === ledgerItem)?.nameAr
  // The ledger pages at 30, like every other list: the server sends one page and
  // the true count, so "صفحة 2 من 9 · 264 حركة" is the number the rows add up to.
  const [ledgerPage, setLedgerPage] = useState(() => openedLedger.page)
  useListAddress('movements', LEDGER_SPEC, {
    filters: {
      ...(ledgerItem === '' ? {} : { item: ledgerItem }),
      ...(ledgerExpiry === '' ? {} : { expiry: ledgerExpiry }),
      ...(ledgerTypes.length === 0 ? {} : { type: ledgerTypes.join(',') }),
    },
    sort: null,
    page: ledgerPage,
  })
  /*
   * The key carries every filter. A cache entry is named by its key, so a list
   * fetched under a bare 'movements' answered the same question whatever the
   * filters said: the controls looked dead because nothing ever asked again
   * (owner, 2026-12-19).
   */
  const ledgerKey = `${KEYS.movements}:${ledgerPage}:${ledgerItem}:${ledgerExpiry}:${[...ledgerTypes].sort().join('+')}`
  const ledger = useQuery(
    ledgerKey,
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
    for (const batch of batches.data?.rows ?? []) map.set(batch.batchId, batch)
    return map
  }, [batches.data])

  const chamberOptions: ChamberRow[] = chambers.data ?? []
  const itemOptions: ItemOption[] = items.data ?? []
  const batchOptions = (batches.data?.rows ?? []).filter((batch) => Number(batch.availableQty) > 0)

  function reset() {
    setProblem(null)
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
      show(t('manual.done'))
      afterWrite('movement.opening', keysFor('movement.opening'))
      afterWrite('movement.opening', keysFor('movement.opening'))
      setOpeningCartons('')
      setOpeningNote('')
      ledger.reload()
      batches.reload()
    } catch (failure) {
      setProblem(errorTextFor(failure))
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
      show(t('manual.done'))
      afterWrite('movement.return', keysFor('movement.return'))
      afterWrite('movement.opening', keysFor('movement.opening'))
      setReturnQty('')
      setReturnNote('')
      ledger.reload()
      batches.reload()
    } catch (failure) {
      setProblem(errorTextFor(failure))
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
      show(t('manual.done'))
      afterWrite('movement.adjust', keysFor('movement.adjust'))
      afterWrite('movement.opening', keysFor('movement.opening'))
      setAdjustDelta('')
      setAdjustReason('')
      ledger.reload()
      batches.reload()
    } catch (failure) {
      setProblem(errorTextFor(failure))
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
      show(t('manual.done'))
      afterWrite('movement.reverse', keysFor('movement.reverse'))
      afterWrite('movement.opening', keysFor('movement.opening'))
      setReverseReason('')
      setReverseTarget(null)
      ledger.reload()
      batches.reload()
    } catch (failure) {
      setProblem(errorTextFor(failure))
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
      setExportProblem(errorTextFor(failure))
    }
  }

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
      setProblem(errorTextFor(failure))
    }
  }

  const rows = ledger.data?.rows ?? []
  const ledgerTotal = ledger.data?.total ?? rows.length
  const ledgerPages = Math.max(1, Math.ceil(ledgerTotal / LEDGER_PAGE))

  /** How the ledger names a movement's type, and where it came from. */
  const typeLabel = (row: MovementRow): string =>
    row.source === 'opening_count'
      ? t('manual.type.opening')
      : row.type === 'adjustment'
        ? t(row.qtyDelta < 0 ? 'manual.type.adjustmentOut' : 'manual.type.adjustmentIn')
        : t(`manual.type.${row.type}`)

  const permitLabel = (row: MovementRow): string =>
    row.permitNo !== null
      ? t('chambers.permit', { no: row.permitNo })
      : row.source === 'app' || row.source === 'opening_count'
        ? t('manual.noPermit')
        : t('manual.permitFromFile')

  return {
    canPrint,
    canReverse,
    actions,
    action,
    setAction,
    problem,
    printProblem,
    exportProblem,
    printing,
    busy,
    ledger,
    rows,
    ledgerTotal,
    ledgerPages,
    ledgerPage,
    setLedgerPage,
    ledgerItem,
    setLedgerItem,
    ledgerItemName,
    ledgerExpiry,
    setLedgerExpiry,
    ledgerTypes,
    setLedgerTypes,
    printLang,
    setPrintLang,
    batches,
    batchById,
    batchOptions,
    /** False only when the shop has outgrown the sweep; the forms then say so. */
    batchChoicesComplete: batches.data?.complete ?? true,
    batchChoicesTotal: batches.data?.total ?? 0,
    chamberOptions,
    itemOptions,
    items,
    openingChamber,
    setOpeningChamber,
    openingItem,
    setOpeningItem,
    openingProduction,
    setOpeningProduction,
    openingCartons,
    setOpeningCartons,
    openingBy,
    setOpeningBy,
    openingNote,
    setOpeningNote,
    returnBatch,
    setReturnBatch,
    returnQty,
    setReturnQty,
    returnDate,
    setReturnDate,
    returnNote,
    setReturnNote,
    adjustBatch,
    setAdjustBatch,
    adjustDelta,
    setAdjustDelta,
    adjustReason,
    setAdjustReason,
    adjustDate,
    setAdjustDate,
    reverseTarget,
    setReverseTarget,
    reverseReason,
    setReverseReason,
    reset,
    printMovement,
    submitOpening,
    submitReturn,
    submitAdjustment,
    submitReverse,
    exportLedger,
    printLedger,
    typeLabel,
    permitLabel,
  }
}

export type MovementsState = ReturnType<typeof useMovements>
