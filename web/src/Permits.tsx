/**
 * الأذون: the permit as the paper document it is.
 *
 * A permit number is one document, whatever chambers it touches, and it holds
 * lines. The header never invents one value for a document that has several: it
 * reads the range when the lines span days, says both directions when they
 * disagree, and names the storekeeper most of the lines came from with the
 * others beside it. The lines are printed underneath and stay the truth.
 *
 * Two rules are answered where the mistake is made, not at approval: a line
 * carries the header's direction, and a line is never dated before the header.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { markWork } from './idle-lock'
import { useTranslation } from 'react-i18next'
import { useUnsavedGuard } from './history-guards'
import { clearDraft, useDraft } from './use-draft'
import {
  addPermitLine,
  ApiError,
  createPermit,
  deletePermit,
  downloadPermitPdf,
  fetchBatches,
  fetchDestinations,
  type DestinationRecord,
  fetchItemBatches,
  fetchItems,
  fetchPermit,
  fetchPermits,
  rejectPermit,
  removePermitLine,
  reversePermit,
  setPermitNote,
  submitPermit,
  updatePermitHeader,
  type BatchView,
  type PermitDirection,
  type PermitLine,
  type PermitRecord,
} from './api'
import {
  Button,
  DataTable,
  DateField,
  EmptyState,
  ErrorState,
  ErrorSummary,
  Field,
  PageHeader,
  Pager,
  Pill,
  Qty,
  Skeleton,
  formatDate,
  formatQty,
  roleName,
  ScrollBox,
  useAsync,
  useToast,
  NumberInput,
  Select,
  TextInput,
} from './ui'
import { errorTextFor } from './error-messages'
import { dateIssue, focusFirstInvalidSoon, quantityIssue } from './validation'
import { useQuery, afterWrite } from './query'
import { KEYS, LOOKUP, keysFor } from './query-keys'

const DIRECTIONS: PermitDirection[] = ['outflow', 'inflow', 'return']
/** The states a permit can be in, in the order the register reads them. */
const PERMIT_STATUSES = ['draft', 'pending', 'approved', 'rejected', 'conflict'] as const

function todayIso(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

function statusTone(status: string) {
  if (status === 'approved') return 'ok' as const
  if (status === 'rejected' || status === 'conflict') return 'bad' as const
  if (status === 'pending') return 'warn' as const
  return 'neutral' as const
}

/**
 * Previous, next, which page of how many, and how many rows in all.
 *
 * It sits between the desk table and the phone list so both widths get the same
 * control, and it is one row at 360 so it never widens the page.
 */
export function Permits({
  canWrite = false,
  canDecide = false,
  canReverse = false,
  focusPermitId = null,
  onFocusConsumed,
  onOpened,
  onClosed,
}: {
  canWrite?: boolean
  /** The approver's right to refuse a waiting permit on its own page. */
  canDecide?: boolean
  /** The admin's right to undo a whole approved permit in one action. */
  canReverse?: boolean
  /** A permit the search box asked to open, by id. */
  focusPermitId?: string | null
  onFocusConsumed?: () => void
  /** The permit now on screen, so the shell can put its id in the address. */
  onOpened?: (id: string) => void
  /** Back to the list: the record leaves the address with the screen. */
  onClosed?: () => void
}) {
  const { t } = useTranslation()
  const { show } = useToast()

  const [search, setSearch] = useState('')
  const [applied, setApplied] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [detail, setDetail] = useState<{ permit: PermitRecord; lines: PermitLine[] } | null>(null)
  const [detailProblem, setDetailProblem] = useState<string | null>(null)

  const [creating, setCreating] = useState(false)
  // A permit being written is unsaved work: the shell asks before it leaves.
  useUnsavedGuard(creating)
  const [newNo, setNewNo] = useState('')
  const [newDate, setNewDate] = useState(todayIso)
  const [newDirection, setNewDirection] = useState<PermitDirection>('outflow')
  const [newReceiver, setNewReceiver] = useState('')
  const [newDestinationId, setNewDestinationId] = useState('')
  /** The messages wait for the first attempt on the form. */
  const [attemptedCreate, setAttemptedCreate] = useState(false)

  const [itemId, setItemId] = useState('')
  const [batchId, setBatchId] = useState('')
  const [qty, setQty] = useState('')
  const [lineDirection, setLineDirection] = useState<PermitDirection>('outflow')

  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  /** The print button asks the server for the PDF, so it has a busy state of its own. */
  const [printing, setPrinting] = useState(false)
  const [noteDraft, setNoteDraft] = useState('')
  const [rejecting, setRejecting] = useState(false)
  const [rejectReason, setRejectReason] = useState('')
  /* Correcting the document: the header while it is open, the removal of a draft
     that never reached the ledger, and undoing an approved one in one action. */
  const [editing, setEditing] = useState(false)
  const [editNo, setEditNo] = useState('')
  const [editDate, setEditDate] = useState(todayIso)
  const [editDestinationId, setEditDestinationId] = useState('')
  const [editReceiver, setEditReceiver] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [reversing, setReversing] = useState(false)
  const [reverseReason, setReverseReason] = useState('')

  /**
   * The permit being written survives a refresh: a phone that locks in the middle
   * of a dispatch and comes back to an empty form costs the storekeeper the whole
   * header, and the paper it was copied from is on the desk.
   */
  useDraft(
    'permits.new',
    {
      no: newNo,
      date: newDate,
      direction: newDirection,
      receiver: newReceiver,
      destinationId: newDestinationId,
    },
    (draft) => {
      // A draft that exists is a form that was open: bring it back open, or the
      // storekeeper sees an untouched screen and starts the header again.
      setCreating(true)
      setNewNo(draft.no)
      setNewDate(draft.date)
      setNewDirection(draft.direction)
      setNewReceiver(draft.receiver)
      setNewDestinationId(draft.destinationId)
    },
  )

  useEffect(() => {
    const timer = window.setTimeout(() => setApplied(search.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  // The filters the owner asked for: the permit date range, the state of the
  // document and the direction of the stock. They are sent to the server, so they
  // narrow the whole register and not the page that happens to be loaded.
  const [statusFilter, setStatusFilter] = useState('')
  const [directionFilter, setDirectionFilter] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const filtersActive =
    applied !== '' || statusFilter !== '' || directionFilter !== '' || dateFrom !== '' || dateTo !== ''
  /* The owner reads the register 30 to a page and moves between them. A filter
     change starts again at the first page, or a narrow result would open on a
     page that no longer exists. */
  const [page, setPage] = useState(1)
  /** The phone pages under the list, so a new page starts at the top of it. */
  const phoneList = useRef<HTMLDivElement | null>(null)
  const firstPageRender = useRef(true)
  useEffect(() => {
    if (firstPageRender.current) {
      firstPageRender.current = false
      return
    }
    phoneList.current?.scrollIntoView({ block: 'start' })
  }, [page])
  useEffect(() => {
    setPage(1)
  }, [applied, statusFilter, directionFilter, dateFrom, dateTo])

  const list = useQuery(
    KEYS.permits,
    useCallback(
      () =>
        fetchPermits({
          search: applied === '' ? undefined : applied,
          status: statusFilter === '' ? undefined : statusFilter,
          direction: directionFilter === '' ? undefined : directionFilter,
          from: dateFrom === '' ? undefined : dateFrom,
          to: dateTo === '' ? undefined : dateTo,
          page,
        }),
      [applied, statusFilter, directionFilter, dateFrom, dateTo, page],
    ),
  )
  const rows = list.data?.rows ?? []
  /** What one permit register row is, named for the table's own generic. */
  type PermitListRow = (typeof rows)[number]
  const total = list.data?.total ?? 0
  const pageSize = list.data?.pageSize ?? 30
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const batches = useQuery(LOOKUP.batches, useCallback(() => fetchBatches(), []))
  /* الوجهة: the list the permit header picks from. It is the same list the
     dispatch screen offers, so a permit and a phone dispatch name the same row
     and the movement report can group by it. */
  const destinations = useQuery(LOOKUP.destinations, useCallback(() => fetchDestinations(true), []))
  /* The picker follows the paper's direction. وارد is how stock arrives, so it
     offers every item and then every chamber that holds that item even at zero,
     because a chamber that has run out is where the next cartons go. صادر keeps
     the old rule: only what there is to take. */
  const inbound = lineDirection === 'inflow'
  const catalogue = useQuery(
    `${LOOKUP.items}:permit-picker:${inbound ? 'in' : 'out'}`,
    useCallback(() => (inbound ? fetchItems({ limit: 200 }) : Promise.resolve([])), [inbound]),
  )
  const itemChambers = useQuery(
    `${LOOKUP.batches}:permit-line:${itemId}`,
    useCallback(
      () => (inbound && itemId !== '' ? fetchItemBatches(itemId) : Promise.resolve([])),
      [inbound, itemId],
    ),
  )

  const open = useCallback(
    async (id: string) => {
    onOpened?.(id)
    setOpenId(id)
    setDetailProblem(null)
    setProblem(null)
    setCreating(false)
    try {
      const loaded = await fetchPermit(id)
      setDetail(loaded)
      setLineDirection(loaded.permit.direction ?? 'outflow')
      setItemId('')
      setBatchId('')
      setQty('')
    } catch (failure) {
      setDetailProblem(errorTextFor(failure))
    }
    },
    [onOpened],
  )

  // A permit picked from the search box opens itself, once, and then the screen
  // is the screen again: the id is handed back so a second visit to the tab does
  // not reopen a permit he closed.
  useEffect(() => {
    if (focusPermitId === null || focusPermitId === '') return
    void open(focusPermitId)
    onFocusConsumed?.()
  }, [focusPermitId, open, onFocusConsumed])

  function startCreate() {
    setCreating(true)
    setOpenId(null)
    onClosed?.()
    setDetail(null)
    setProblem(null)
    setNewNo('')
    setNewDate(todayIso())
    setNewDirection('outflow')
    setNewReceiver('')
    setNewDestinationId('')
  }

  /** The permit header's own refusals, one per field. */
  const createFields = [
    {
      field: 'permit-no',
      label: t('permits.col.number'),
      message: newNo.trim() === '' ? t('permits.badNumber') : null,
    },
    {
      field: 'permit-date',
      label: t('permits.form.date'),
      message: dateIssue(newDate, { required: true }) === null ? null : t('permits.badDate'),
    },
  ]
  const createErrors =
    attemptedCreate && createFields.some((entry) => entry.message !== null)
      ? createFields
          .filter((entry) => entry.message !== null)
          .map((entry) => ({ field: entry.field, label: entry.label, message: entry.message as string }))
      : null

  async function submitCreate() {
    setAttemptedCreate(true)
    if (createFields.some((entry) => entry.message !== null)) {
      focusFirstInvalidSoon()
      return
    }
    setBusy(true)
    setProblem(null)
    try {
      const created = await createPermit({
        permitNo: newNo.trim(),
        permitDate: newDate,
        direction: newDirection,
        destinationId: newDestinationId === '' ? undefined : newDestinationId,
        receiverName: newReceiver.trim() === '' ? undefined : newReceiver.trim(),
      })
      setCreating(false)
      clearDraft('permits.new')
      list.reload()
      show(t('permits.created', { no: created.permit.permitNo }))
      afterWrite('permit.create', keysFor('permit.create'))
      await open(created.permit.id)
    } catch (failure) {
      setProblem(errorTextFor(failure))
    } finally {
      setBusy(false)
    }
  }

  async function submitLine() {
    if (detail === null) return
    const header = detail.permit
    if (batchId === '') {
      setProblem(t('permits.pickBatch'))
      return
    }
    /* The ledger holds three decimals; a fourth is refused here rather than by
       the server, because the message belongs beside the box. */
    const qtyIssue = quantityIssue(qty, { required: true })
    if (qtyIssue !== null) {
      setProblem(qtyIssue === 'tooManyDecimals' ? t('errors.QTY_FRACTIONAL') : t('permits.badQty'))
      focusFirstInvalidSoon()
      return
    }
    const amount = Number(qty)
    /* No cap against the chamber's balance: a line larger than the chamber holds
       posts, and the balance goes negative and is shown as a problem (owner,
       2026-12-10: "متخليهاش تترفض اصلا ... خليها تسلب"). The remaining figure is
       still on screen, as a number he can read, not as a limit. */
    // Both rules answer here, before the request, so the mistake is named where
    // it is made rather than at approval.
    if (header.direction !== null && lineDirection !== header.direction) {
      setProblem(
        t('permits.lineDirectionMismatch', {
          header: t(`permits.direction.${header.direction}`),
          line: t(`permits.direction.${lineDirection}`),
        }),
      )
      return
    }
    setBusy(true)
    setProblem(null)
    try {
      await addPermitLine(header.id, { batchId, qty: amount, direction: lineDirection })
      const refreshed = await fetchPermit(header.id)
      setDetail(refreshed)
      setBatchId('')
      setQty('')
      list.reload()
      show(t('permits.lineAdded'))
      afterWrite('permit.addLine', keysFor('permit.addLine'))
    } catch (failure) {
      setProblem(errorTextFor(failure))
    } finally {
      setBusy(false)
    }
  }

  /* The note follows the permit being read, so opening another permit never shows
     the last one's text in the box. */
  useEffect(() => {
    setNoteDraft(detail?.permit.notes ?? '')
  }, [detail?.permit.id, detail?.permit.notes])

  // Unsaved typing on this screen is work the idle lock must wait for.
  useEffect(() => {
    const unsavedNote = detail !== null && noteDraft.trim() !== (detail.permit.notes ?? '')
    const unsavedHeader = editing && detail !== null && (editNo !== detail.permit.permitNo || editDate !== (detail.permit.permitDate ?? todayIso()))
    markWork(
      'permits',
      creating || unsavedNote || unsavedHeader || rejecting || deleting || reversing || reverseReason.trim() !== '',
    )
    return () => markWork('permits', false)
  }, [creating, noteDraft, detail, rejecting, editing, editNo, editDate, deleting, reversing, reverseReason])

  useEffect(() => {
    setRejecting(false)
    setRejectReason('')
    setEditing(false)
    setDeleting(false)
    setReversing(false)
    setReverseReason('')
  }, [detail?.permit.id])

  async function confirmReject() {
    if (detail === null) return
    if (rejectReason.trim().length < 3) {
      setProblem(t('permits.reject.tooShort'))
      return
    }
    setBusy(true)
    setProblem(null)
    try {
      await rejectPermit(detail.permit.id, rejectReason.trim())
      const refreshed = await fetchPermit(detail.permit.id)
      setDetail(refreshed)
      setRejecting(false)
      setRejectReason('')
      list.reload()
      show(t('permits.reject.done'))
      afterWrite('permit.reject', keysFor('permit.reject'))
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.code : ''
      if (code === 'PERMIT_NOT_OPEN') setProblem(t('permits.locked'))
      else setProblem(errorTextFor(failure))
    } finally {
      setBusy(false)
    }
  }

  async function saveNote() {
    if (detail === null) return
    setBusy(true)
    setProblem(null)
    try {
      const saved = await setPermitNote(detail.permit.id, noteDraft)
      setDetail({ ...detail, permit: { ...detail.permit, notes: saved.permit.notes } })
      list.reload()
      show(t('permits.note.saved'))
      afterWrite('permit.note', keysFor('permit.note'))
    } catch (failure) {
      setProblem(errorTextFor(failure))
    } finally {
      setBusy(false)
    }
  }

  /** The header as it stands, in the fields he corrects it in. */
  function startEdit() {
    if (detail === null) return
    setEditing(true)
    setDeleting(false)
    setReversing(false)
    setProblem(null)
    setEditNo(detail.permit.permitNo)
    setEditDate(detail.permit.permitDate ?? todayIso())
    setEditDestinationId(detail.permit.destinationId ?? '')
    setEditReceiver(detail.permit.receiverName ?? '')
  }

  /**
   * Saving the header. The server answers which correction was refused, so the
   * screen can name it in Arabic instead of showing a raw code.
   */
  async function saveEdit() {
    if (detail === null) return
    if (editNo.trim() === '') {
      setProblem(t('permits.badNumber'))
      return
    }
    setBusy(true)
    setProblem(null)
    try {
      const saved = await updatePermitHeader(detail.permit.id, {
        permitNo: editNo.trim(),
        permitDate: editDate,
        destinationId: editDestinationId === '' ? null : editDestinationId,
        receiverName: editReceiver.trim() === '' ? null : editReceiver.trim(),
      })
      setDetail(saved)
      setEditing(false)
      list.reload()
      show(t('permits.edit.saved'))
      afterWrite('permit.updateHeader', keysFor('permit.updateHeader'))
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.code : ''
      if (code === 'PERMIT_DUPLICATE') setProblem(t('permits.edit.duplicate'))
      else if (code === 'LINE_BEFORE_HEADER') setProblem(t('permits.edit.beforeHeader'))
      else if (code === 'PERMIT_NOT_OPEN') setProblem(t('permits.locked'))
      else setProblem(errorTextFor(failure))
    } finally {
      setBusy(false)
    }
  }

  /** A draft that never reached the ledger goes, and its number is free again. */
  async function confirmDelete() {
    if (detail === null) return
    setBusy(true)
    setProblem(null)
    try {
      const removed = await deletePermit(detail.permit.id)
      setDetail(null)
      setOpenId(null)
      setDeleting(false)
      list.reload()
      show(t('permits.remove.done', { no: removed.permitNo }))
      afterWrite('permit.remove', keysFor('permit.remove'))
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.code : ''
      if (code === 'PERMIT_NOT_OPEN') setProblem(t('permits.remove.refused'))
      else setProblem(errorTextFor(failure))
    } finally {
      setBusy(false)
    }
  }

  /** Undoing every line of an approved permit, with one reason. */
  async function confirmReverse() {
    if (detail === null) return
    if (reverseReason.trim().length < 3) {
      setProblem(t('permits.reverse.tooShort'))
      return
    }
    setBusy(true)
    setProblem(null)
    try {
      const done = await reversePermit(detail.permit.id, reverseReason.trim())
      setDetail({ permit: done.permit, lines: done.lines })
      setReversing(false)
      setReverseReason('')
      list.reload()
      show(
        done.alreadyReversed > 0
          ? t('permits.reverse.partial', { done: done.reversalIds.length, skipped: done.alreadyReversed })
          : t('permits.reverse.done'),
      )
      afterWrite('permit.reverse', keysFor('permit.reverse'))
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.code : ''
      if (code === 'ALREADY_REVERSED') setProblem(t('permits.reverse.already'))
      else if (code === 'PERMIT_NOT_APPROVED') setProblem(t('permits.reverse.notApproved'))
      else setProblem(errorTextFor(failure))
    } finally {
      setBusy(false)
    }
  }

  /* Sending the draft on. Every line is already saved, so this is the only step
     that takes the document out of مسودة. */
  async function sendPermit() {
    if (detail === null) return
    setBusy(true)
    setProblem(null)
    try {
      await submitPermit(detail.permit.id)
      const refreshed = await fetchPermit(detail.permit.id)
      setDetail(refreshed)
      list.reload()
      show(t('permits.sent'))
      afterWrite('permit.submit', keysFor('permit.submit'))
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.code : ''
      if (code === 'PERMIT_NOT_OPEN') setProblem(t('permits.nothingToSend'))
      else setProblem(errorTextFor(failure))
    } finally {
      setBusy(false)
    }
  }

  /* A line off a draft. The stock only moves when the permit is decided, so this
     is a plain removal, and the document is read again afterwards. */
  async function dropLine(lineId: string) {
    if (detail === null) return
    setBusy(true)
    setProblem(null)
    try {
      await removePermitLine(detail.permit.id, lineId)
      const refreshed = await fetchPermit(detail.permit.id)
      setDetail(refreshed)
      list.reload()
      show(t('permits.lineRemoved'))
      afterWrite('permit.removeLine', keysFor('permit.removeLine'))
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.code : ''
      if (code === 'LINE_ALREADY_MOVED') setProblem(t('permits.lineMoved'))
      else if (code === 'PERMIT_NOT_DRAFT') setProblem(t('permits.locked'))
      else setProblem(errorTextFor(failure))
    } finally {
      setBusy(false)
    }
  }

  /** "01-12-2026 إلى 03-12-2026", or one date when every line shares a day. */
  /**
   * A permit has one date. The owner's rule (2026-12-09): the date on the paper is
   * the permit's own date, so the card shows that and never a range derived from
   * the lines. A line still keeps its own date in the ledger, because a movement
   * takes the storekeeper's recorded day, but that is not what the permit says.
   */
  function permitDateLabel(permit: PermitRecord): string {
    return permit.permitDate === null ? '—' : formatDate(permit.permitDate)
  }

  /* A permit is cancelled when every line of it was undone. There is no status
     for that: the ledger holds it, so the page reads it from the numbers the
     server counted. */
  function isReversed(permit: PermitRecord): boolean {
    return permit.lineCount > 0 && (permit.reversedLines ?? 0) >= permit.lineCount
  }

  function directionLabel(permit: PermitRecord): string {
    const directions = permit.directions.length > 0 ? permit.directions : permit.direction === null ? [] : [permit.direction]
    if (directions.length === 0) return '—'
    return directions.map((value) => t(`permits.direction.${value}`, { defaultValue: value })).join(' + ')
  }

  /* The picker asks the server for batches that hold stock, so a batch whose
     balance is below zero is not offered here. That is a gap, not a rule: the
     shortage is shown on the chamber list, the stock screen, the chamber's own
     contents, the phone's cache and the bell, but this list still starts from
     "has stock". */
  const stockBatches = (batches.data ?? []).filter((batch: BatchView) => batch.availableQty > 0)
  /* One row per item that actually holds stock, because the question he asks is
     about an item: where does it sit, and how much is in each place. */
  const stockItems = stockBatches.reduce<Array<{ id: string; code: string; name: string }>>((list, batch) => {
    if (batch.itemId !== '' && !list.some((option) => option.id === batch.itemId)) {
      list.push({ id: batch.itemId, code: batch.itemCode, name: batch.itemName })
    }
    return list
  }, [])
  /* Every item, not only the ones that hold stock: an inbound line is how an
     item that is in no chamber yet gets its first balance. */
  const itemChoices = inbound
    ? (catalogue.data ?? []).map((item) => ({ id: item.id, code: item.code, name: item.nameAr }))
    : stockItems
  const itemBatches: BatchView[] = inbound
    ? (itemChambers.data ?? [])
    : stockBatches.filter((batch: BatchView) => batch.itemId === itemId)
  const pickedBatch = (inbound ? itemBatches : stockBatches).find((batch: BatchView) => batch.batchId === batchId)
  /* A draft's lines are not stock yet, so the balance does not know about them.
     A second line on the same batch has to see the first one, or the form offers
     the whole balance twice (owner, 2026-12-09: "ازاي هنا بيضيف سطر تاني بعد ما
     سحبت 152"). */
  const committedOnBatch = (id: string) =>
    (detail?.lines ?? [])
      .filter((line) => line.batchId === id)
      .reduce((sum, line) => sum + Number(line.qty), 0)
  /** What is left to take from this batch: an inbound line adds, so nothing is taken. */
  const remainingOnBatch = (batch: BatchView) =>
    lineDirection === 'outflow' ? batch.availableQty - committedOnBatch(batch.batchId) : batch.availableQty

  return (
    <div className="page">
      <PageHeader title={t('permits.title')} sub={t('permits.sub', { count: total })}>
        {canWrite && (
          <Button variant="primary" type="button" onClick={startCreate}>
            {t('permits.add')}
          </Button>
        )}
      </PageHeader>

      {/* The search sits in a rail beside the list, the way the reports screen
          keeps its choices on the side instead of a band across the top. On a
          phone the rail stacks above the list and reads as before. */}
      <div className="work">
        <aside className="work-side no-print">
          <section className="panel">
            <div className="panel-body">
              <div className="side-fields">
                <label className="field">
                  <span>{t('permits.search')}</span>
                  <input
                    dir="ltr"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder={t('permits.searchPlaceholder')}
                  />
                </label>
                <label className="field">
                  <span>{t('permits.filter.status')}</span>
                  <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                    <option value="">{t('permits.filter.anyStatus')}</option>
                    {PERMIT_STATUSES.map((value) => (
                      <option key={value} value={value}>
                        {t(`permits.status.${value}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>{t('permits.filter.direction')}</span>
                  <select value={directionFilter} onChange={(event) => setDirectionFilter(event.target.value)}>
                    <option value="">{t('permits.filter.anyDirection')}</option>
                    {DIRECTIONS.map((value) => (
                      <option key={value} value={value}>
                        {t(`permits.direction.${value}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>{t('permits.filter.from')}</span>
                  <DateField value={dateFrom} onChange={setDateFrom} />
                </label>
                <label className="field">
                  <span>{t('permits.filter.to')}</span>
                  <DateField value={dateTo} onChange={setDateTo} />
                </label>
                {filtersActive && (
                  <Button variant="ghost" size="sm" type="button"
                    onClick={() => {
                      setSearch('')
                      setApplied('')
                      setStatusFilter('')
                      setDirectionFilter('')
                      setDateFrom('')
                      setDateTo('')
                    }}>
                    {t('permits.filter.clear')}
                  </Button>
                )}
              </div>
            </div>
          </section>
        </aside>

        <div className="work-main">
        {list.loading && <Skeleton rows={4} />}
        {list.error && <ErrorState title={t('permits.error')} body={list.error} onRetry={list.reload} />}
        {!list.loading && !list.error && rows.length === 0 && !creating && (
          <EmptyState title={t('permits.empty.title')} body={t('permits.empty.body')} />
        )}

        {!list.loading && !list.error && (rows.length > 0 || creating) && (
          <div className="split split-items">
            <section className="panel">
              {rows.length === 0 ? (
                <div className="panel-body">
                  <EmptyState title={t('permits.empty.title')} body={t('permits.empty.body')} />
                </div>
              ) : (
              <>
              <div ref={phoneList}>
                <DataTable<PermitListRow>
                  caption={t('permits.title')}
                  rows={rows}
                  rowKey={(row) => row.id}
                  selectedKey={openId}
                  onRowClick={(row) => void open(row.id)}
                  columns={[
                    {
                      key: 'number',
                      label: t('permits.col.number'),
                      priority: 'primary',
                      render: (row) => (
                        <>
                          <span className="strong" dir="ltr">
                            {row.permitNo}
                          </span>
                          {row.matchedOn === 'pass' ? (
                            <div className="inline-note">{t('permits.matchedPass', { no: row.permitPassNo ?? '' })}</div>
                          ) : row.matchedOn === 'permit' ? (
                            <div className="inline-note">{t('permits.matchedPermit')}</div>
                          ) : null}
                        </>
                      ),
                    },
                    {
                      key: 'date',
                      label: t('permits.col.date'),
                      priority: 'secondary',
                      render: (row) => <span dir="ltr">{permitDateLabel(row)}</span>,
                    },
                    {
                      key: 'direction',
                      label: t('permits.col.direction'),
                      priority: 'extra',
                      render: (row) => directionLabel(row),
                    },
                    {
                      key: 'lines',
                      label: t('permits.col.lines'),
                      priority: 'extra',
                      numeric: true,
                      render: (row) => row.lineCount,
                    },
                    {
                      key: 'qty',
                      label: t('permits.col.qty'),
                      priority: 'secondary',
                      numeric: true,
                      render: (row) => <span dir="ltr">{formatQty(row.qtyTotal)}</span>,
                    },
                    {
                      key: 'status',
                      label: t('permits.col.status'),
                      priority: 'secondary',
                      render: (row) => (
                        <Pill tone={statusTone(row.status)}>{t(`permits.status.${row.status}`)}</Pill>
                      ),
                    },
                  ]}
                  rowActions={(row) => (
                    <Button variant="ghost" size="sm" type="button" onClick={() => void open(row.id)}>
                      {t('permits.open')}
                    </Button>
                  )}
                />
              </div>

              <div className="panel-body">
                <Pager
                  state={t('permits.pager.state', { page, pages: pageCount, total })}
                  page={page}
                  pageCount={pageCount}
                  onPrev={() => setPage((value) => Math.max(1, value - 1))}
                  onNext={() => setPage((value) => Math.min(pageCount, value + 1))}
                />
              </div>
              </>
              )}
            </section>

            <aside className="panel split-aside">

              {creating && (
                <div className="panel-body">
                  <h3 className="panel-title">{t('permits.createTitle')}</h3>
                  {createErrors !== null && (
                    <ErrorSummary title={t('permits.errSummary')} items={createErrors} />
                  )}
                  <Field
                    id="permit-no"
                    label={t('permits.col.number')}
                    error={attemptedCreate ? (createFields[0]?.message ?? null) : null}
                    required
                  >
                    {(control) => (
                      <TextInput
                        {...control}
                        dir="ltr"
                        value={newNo}
                        onChange={(event) => setNewNo(event.target.value)}
                        placeholder="1043"
                        inputMode="numeric"
                        enterKeyHint="next"
                      />
                    )}
                  </Field>
                  <Field
                    id="permit-date"
                    label={t('permits.form.date')}
                    error={attemptedCreate ? (createFields[1]?.message ?? null) : null}
                    required
                  >
                    {(control) => (
                      <span id={control.id}>
                        <DateField value={newDate} onChange={setNewDate} />
                      </span>
                    )}
                  </Field>
                  <Field id="permit-direction" label={t('permits.col.direction')}>
                    {(control) => (
                      <Select
                        {...control}
                        value={newDirection}
                        onChange={(event) => setNewDirection(event.target.value as PermitDirection)}
                        options={DIRECTIONS.map((value) => ({
                          value,
                          label: t(`permits.direction.${value}`),
                        }))}
                      />
                    )}
                  </Field>
                  <Field id="permit-destination" label={t('permits.form.destination')}>
                    {(control) => (
                      <Select
                        {...control}
                        value={newDestinationId}
                        onChange={(event) => setNewDestinationId(event.target.value)}
                        options={[
                          { value: '', label: t('permits.form.destinationNone') },
                          ...(destinations.data ?? []).map((destination: DestinationRecord) => ({
                            value: destination.id,
                            label: destination.nameAr,
                          })),
                        ]}
                      />
                    )}
                  </Field>
                  <Field id="permit-receiver" label={t('permits.form.receiver')}>
                    {(control) => (
                      <TextInput
                        {...control}
                        value={newReceiver}
                        onChange={(event) => setNewReceiver(event.target.value)}
                        enterKeyHint="done"
                      />
                    )}
                  </Field>
                  {problem !== null && <p className="form-error">{problem}</p>}
                  <div className="row-actions">
                    <Button variant="primary" type="button" loading={busy} onClick={() => void submitCreate()}>
                      {t('permits.form.create')}
                    </Button>
                    <Button variant="ghost" type="button" onClick={() => setCreating(false)}>
                      {t('common.cancel')}
                    </Button>
                  </div>
                </div>
              )}

              {!creating && detail === null && (
                <div className="panel-body">
                  <EmptyState title={t('permits.pick')} />
                </div>
              )}

              {!creating && detailProblem !== null && (
                <div className="panel-body">
                  <ErrorState title={t('permits.error')} body={detailProblem} onRetry={() => void open(openId ?? '')} />
                </div>
              )}

              {!creating && detail !== null && (
                <>
                  <div className="panel-head">
                    <span className="panel-title" dir="ltr">
                      {detail.permit.permitNo}
                    </span>
                    <Pill tone={statusTone(detail.permit.status)}>{t(`permits.status.${detail.permit.status}`)}</Pill>
                    {isReversed(detail.permit) && <Pill tone="bad">{t('permits.reversed.pill')}</Pill>}
                  </div>
                  <div className="panel-body">
                    {editing && (
                      <div className="permit-edit">
                        <h3 className="sub-title">{t('permits.edit.title')}</h3>
                        <label className="field">
                          <span>{t('permits.col.number')}</span>
                          <input dir="ltr" value={editNo} onChange={(event) => setEditNo(event.target.value)} />
                        </label>
                        <label className="field">
                          <span>{t('permits.form.date')}</span>
                          <DateField value={editDate} onChange={setEditDate} />
                        </label>
                        <label className="field">
                          <span>{t('permits.form.destination')}</span>
                          <select
                            value={editDestinationId}
                            onChange={(event) => setEditDestinationId(event.target.value)}
                          >
                            <option value="">{t('permits.form.destinationNone')}</option>
                            {(destinations.data ?? []).map((destination: DestinationRecord) => (
                              <option key={destination.id} value={destination.id}>
                                {destination.nameAr}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="field">
                          <span>{t('permits.form.receiver')}</span>
                          <input value={editReceiver} onChange={(event) => setEditReceiver(event.target.value)} />
                        </label>
                        <span className="inline-note">{t('permits.edit.hint')}</span>
                        {problem !== null && <p className="form-error">{problem}</p>}
                        <div className="row-actions">
                          <Button variant="primary" type="button" disabled={busy} onClick={() => void saveEdit()}>
                            {t('permits.edit.save')}
                          </Button>
                          <Button variant="ghost" type="button" disabled={busy} onClick={() => setEditing(false)}>
                            {t('common.cancel')}
                          </Button>
                        </div>
                      </div>
                    )}
                    {!editing && (
                    <dl className="kv">
                      <div>
                        <dt>{t('permits.col.date')}</dt>
                        <dd dir="ltr">{permitDateLabel(detail.permit)}</dd>
                      </div>
                      <div>
                        <dt>{t('permits.col.direction')}</dt>
                        <dd>{directionLabel(detail.permit)}</dd>
                      </div>
                      <div>
                        <dt>{t('permits.col.storekeeper')}</dt>
                        <dd>
                          {roleName(t, detail.permit.storekeepers[0] ?? detail.permit.storekeeperName ?? '—')}
                          {detail.permit.storekeepers.length > 1 && (
                            <span className="inline-note">
                              {' '}
                              {t('permits.alsoNamed', {
                                names: detail.permit.storekeepers.slice(1).join('، '),
                              })}
                            </span>
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt>{t('permits.col.destination')}</dt>
                        <dd>{detail.permit.destinationName ?? '—'}</dd>
                      </div>
                      <div>
                        <dt>{t('permits.col.receiver')}</dt>
                        <dd>{detail.permit.receiverName ?? '—'}</dd>
                      </div>
                      <div>
                        <dt>{t('permits.col.lines')}</dt>
                        <dd>
                          {t('permits.col.lineCount', { count: detail.permit.lineCount })} · <span dir="ltr">{formatQty(detail.permit.qtyTotal)}</span>
                        </dd>
                      </div>
                    </dl>
                    )}

                    {detail.permit.status === 'rejected' && (
                      <div className="permit-reason" role="note">
                        <strong>{t('permits.rejection.title')}</strong>
                        <p>{detail.permit.decisionReason ?? t('permits.rejection.none')}</p>
                        {detail.permit.decidedByName != null && (
                          <span className="inline-note">
                            {t('permits.rejection.by', { name: detail.permit.decidedByName })}
                            {detail.permit.decidedAt != null && (
                              <>
                                {' · '}
                                <span dir="ltr">{formatDate(detail.permit.decidedAt.slice(0, 10))}</span>
                              </>
                            )}
                          </span>
                        )}
                      </div>
                    )}

                    {canDecide && (detail.permit.status === 'pending' || detail.permit.status === 'conflict') && (
                      <div className="permit-reject">
                        {!rejecting ? (
                          <Button variant="ghost" size="sm" type="button"
                            disabled={busy}
                            onClick={() => setRejecting(true)}>
                            {t('permits.reject.button')}
                          </Button>
                        ) : (
                          <>
                            <label className="field">
                              <span>{t('permits.reject.title')}</span>
                              <textarea
                                rows={3}
                                maxLength={500}
                                autoFocus
                                value={rejectReason}
                                onChange={(event) => setRejectReason(event.target.value)}
                              />
                              <span className="inline-note">{t('permits.reject.hint')}</span>
                            </label>
                            <div className="row">
                              <Button variant="primary" size="sm" type="button"
                                disabled={busy || rejectReason.trim().length < 3}
                                onClick={() => void confirmReject()}>
                                {t('permits.reject.confirm')}
                              </Button>
                              <Button variant="ghost" size="sm" type="button"
                                disabled={busy}
                                onClick={() => {
                                  setRejecting(false)
                                  setRejectReason('')
                                }}>
                                {t('permits.reject.cancel')}
                              </Button>
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {/* What was undone after the decision. A permit keeps its own
                        status, because it was approved; the reversal is read from
                        the ledger, so this note cannot disagree with the stock. */}
                    {(detail.permit.reversedLines ?? 0) > 0 && (
                      <div className="permit-reason" role="note">
                        <strong>{t('permits.reversed.title')}</strong>
                        <p>
                          {t('permits.reversed.body', {
                            reversed: detail.permit.reversedLines,
                            total: detail.permit.lineCount,
                          })}
                        </p>
                        {detail.permit.reversalReason != null && <p>{detail.permit.reversalReason}</p>}
                        <span className="inline-note">
                          {detail.permit.reversedBy != null &&
                            t('permits.reversed.by', { name: roleName(t, detail.permit.reversedBy) })}
                          {detail.permit.reversedAt != null && (
                            <>
                              {' · '}
                              <span dir="ltr">{formatDate(detail.permit.reversedAt.slice(0, 10))}</span>
                            </>
                          )}
                        </span>
                      </div>
                    )}

                    {/* Correcting the document itself: the header while it is open,
                        and the removal of a draft the ledger never saw. Both are
                        refused by the server for anything that was decided. */}
                    {!editing && canWrite && (detail.permit.status === 'draft' || detail.permit.status === 'pending') && (
                      <div className="permit-correct">
                        <div className="row-actions">
                          <Button variant="ghost" size="sm" type="button" disabled={busy} onClick={startEdit}>
                            {t('permits.edit.open')}
                          </Button>
                          {!deleting &&
                            (detail.permit.status === 'draft' || detail.permit.lineCount === 0) && (
                              <Button variant="ghost" size="sm" type="button"
                                disabled={busy}
                                onClick={() => {
                                  setDeleting(true)
                                  setProblem(null)
                                }}>
                                {t('permits.remove.open')}
                              </Button>
                            )}
                        </div>
                        {deleting && (
                          <div className="permit-reject">
                            <strong>{t('permits.remove.title')}</strong>
                            <p className="inline-note">{t('permits.remove.body')}</p>
                            <div className="row">
                              <Button variant="danger" size="sm" type="button"
                                disabled={busy}
                                onClick={() => void confirmDelete()}>
                                {t('permits.remove.confirm')}
                              </Button>
                              <Button variant="ghost" size="sm" type="button"
                                disabled={busy}
                                onClick={() => setDeleting(false)}>
                                {t('permits.remove.cancel')}
                              </Button>
                            </div>
                          </div>
                        )}
                        {problem !== null && !deleting && <p className="form-error">{problem}</p>}
                      </div>
                    )}

                    {/* Undoing the whole document: every line reversed in one
                        transaction, with one reason. The admin's alone. */}
                    {canReverse && detail.permit.status === 'approved' && !isReversed(detail.permit) && (
                      <div className="permit-reject">
                        {!reversing ? (
                          <Button variant="ghost" size="sm" type="button"
                            disabled={busy}
                            onClick={() => {
                              setReversing(true)
                              setProblem(null)
                            }}>
                            {t('permits.reverse.open')}
                          </Button>
                        ) : (
                          <>
                            <label className="field">
                              <span>{t('permits.reverse.title')}</span>
                              <textarea
                                rows={3}
                                maxLength={500}
                                autoFocus
                                value={reverseReason}
                                onChange={(event) => setReverseReason(event.target.value)}
                              />
                              <span className="inline-note">{t('permits.reverse.hint')}</span>
                            </label>
                            <div className="row">
                              <Button variant="danger" size="sm" type="button"
                                disabled={busy || reverseReason.trim().length < 3}
                                onClick={() => void confirmReverse()}>
                                {t('permits.reverse.confirm')}
                              </Button>
                              <Button variant="ghost" size="sm" type="button"
                                disabled={busy}
                                onClick={() => {
                                  setReversing(false)
                                  setReverseReason('')
                                }}>
                                {t('permits.reverse.cancel')}
                              </Button>
                            </div>
                          </>
                        )}
                        {problem !== null && <p className="form-error">{problem}</p>}
                      </div>
                    )}

                    <div className="permit-note">
                      {canWrite ? (
                        <label className="field">
                          <span>{t('permits.note.label')}</span>
                          <textarea
                            rows={3}
                            maxLength={500}
                            value={noteDraft}
                            onChange={(event) => setNoteDraft(event.target.value)}
                            placeholder={t('permits.note.placeholder')}
                          />
                          <span className="inline-note">{t('permits.note.notPrinted')}</span>
                        </label>
                      ) : (
                        <>
                          <strong>{t('permits.note.label')}</strong>
                          <p>{detail.permit.notes ?? t('permits.note.empty')}</p>
                        </>
                      )}
                      {canWrite && (
                        <Button variant="ghost" size="sm" type="button"
                          disabled={busy || noteDraft.trim() === (detail.permit.notes ?? '')}
                          onClick={() => void saveNote()}>
                          {t('permits.note.save')}
                        </Button>
                      )}
                    </div>

                    {detail.lines.length > 0 && (
                      <ScrollBox>
                        <table className="data-table permits-lines table-spaced">
                          <thead>
                            <tr>
                              <th>{t('permits.col.chamber')}</th>
                              <th>{t('permits.col.item')}</th>
                              <th className="num">{t('permits.col.qty')}</th>
                              <th>{t('permits.col.date')}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {detail.lines.map((line) => (
                              <tr key={line.id} className="row-static">
                                <td dir="ltr">{line.chamberCode}</td>
                                <td>
                                  <div>{line.itemNameAr}</div>
                                  <div className="inline-note" dir="ltr">
                                    {line.itemCode}
                                  </div>
                                  <div className="inline-note">
                                    {t('permits.lineProduced', { date: line.productionDate ?? '—' })}
                                    {' · '}
                                    {t('permits.lineExpires', { date: line.expiryDate ?? '—' })}
                                  </div>
                                </td>
                                <td className="num" dir="ltr">
                                  {formatQty(line.qty)}
                                </td>
                                <td dir="ltr">
                                  {line.lineDate === null ? '—' : formatDate(line.lineDate)}
                                  {line.storekeeperName ? (
                                    <div className="inline-note" dir="rtl">
                                      {t('permits.lineBy', { name: roleName(t, line.storekeeperName) })}
                                    </div>
                                  ) : null}
                                  {/* The removal sits in the line's own last cell: a
                                      column of its own made the narrow drawer scroll. */}
                                  {canWrite && detail.permit.status === 'draft' && (
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-sm line-drop no-print"
                                      disabled={busy}
                                      onClick={() => void dropLine(line.id)}
                                    >
                                      {t('permits.removeLine')}
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </ScrollBox>
                    )}

                    {canWrite && detail.permit.status === 'draft' && (
                      <>
                        <h4 className="sub-title">{t('permits.addLine')}</h4>
                        {inbound || stockBatches.length > 0 ? (
                          <>
                            {/* The item first, then where it sits. A storekeeper who
                                has to guess a quantity blind is the complaint this
                                answers: the chambers that hold the item, each with
                                its own balance and its dates, are the choice. */}
                            <label className="field">
                              <span>{t('permits.pickItem')}</span>
                              <select
                                value={itemId}
                                onChange={(event) => {
                                  setItemId(event.target.value)
                                  setBatchId('')
                                  setQty('')
                                }}
                              >
                                <option value="">{t(inbound ? 'permits.pickItemHintIn' : 'permits.pickItemHint')}</option>
                                {itemChoices.map((option) => (
                                  <option key={option.id} value={option.id}>
                                    {option.name} — {option.code}
                                  </option>
                                ))}
                              </select>
                            </label>

                            {itemId !== '' && inbound && itemBatches.length === 0 && (
                              /* A chamber that never held the item has no batch, so
                                 it cannot be chosen here: the line needs a batch to
                                 post against. Say that instead of an empty table. */
                              <p className="inline-note" role="status">
                                {itemChambers.error !== null
                                  ? t('permits.batchesFailed')
                                  : t('permits.noChambersForItem')}
                              </p>
                            )}
                            {itemId !== '' && itemBatches.length > 0 && (
                              <ScrollBox>
                                <table className="data-table permits-lines pick-batches table-spaced">
                                  <thead>
                                    <tr>
                                      <th>{t('permits.col.chamber')}</th>
                                      <th className="col-production">{t('permits.col.production')}</th>
                                      <th>{t('permits.col.expiry')}</th>
                                      <th className="num">{t('permits.available')}</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {itemBatches.map((batch) => (
                                      <tr
                                        key={batch.batchId}
                                        className={batch.batchId === batchId ? 'is-picked row-pointer' : 'row-pointer'}
                                        onClick={() => {
                                          setBatchId(batch.batchId)
                                          setQty('')
                                        }}
                                      >
                                        <td>
                                          <label className="pick-cell">
                                            <input
                                              type="radio"
                                              name="permit-batch"
                                              checked={batch.batchId === batchId}
                                              onChange={() => {
                                                setBatchId(batch.batchId)
                                                setQty('')
                                              }}
                                            />
                                            <span dir="ltr">{batch.chamberName}</span>
                                          </label>
                                        </td>
                                        <td className="col-production" dir="ltr">
                                          {batch.productionDate === '' ? '—' : formatDate(batch.productionDate)}
                                        </td>
                                        <td dir="ltr">
                                          {batch.expiryDate === '' ? '—' : formatDate(batch.expiryDate)}
                                        </td>
                                        <td className="num" dir="ltr">
                                          <Qty value={remainingOnBatch(batch)} />
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </ScrollBox>
                            )}
                          </>
                        ) : (
                          /* An empty dropdown says nothing. The batch list only
                             carries batches whose balance is not zero (in stock,
                             or short), so a chamber whose stock has not been
                             imported yet looks the same as a broken screen: say
                             which it is. */
                          <p className="inline-note" role="status">
                            {batches.error !== null ? t('permits.batchesFailed') : t('permits.noBatches')}
                          </p>
                        )}
                        <div className="field-row">
                          <label className="field">
                            <span>{t('permits.col.qty')}</span>
                            <NumberInput dir="ltr" min={0} value={qty} onChange={setQty} />
                          </label>
                          <div className="field">
                            <span>{t('permits.available')}</span>
                            <strong dir="ltr">
                              {pickedBatch === undefined ? '—' : <Qty value={remainingOnBatch(pickedBatch)} />}
                            </strong>
                          </div>
                          <div className="field">
                            <span>{t('permits.col.date')}</span>
                            <strong dir="ltr">
                              {detail.permit.permitDate === null ? '—' : formatDate(detail.permit.permitDate)}
                            </strong>
                          </div>
                          <label className="field">
                            <span>{t('permits.col.direction')}</span>
                            <select
                              value={lineDirection}
                              onChange={(event) => setLineDirection(event.target.value as PermitDirection)}
                            >
                              {DIRECTIONS.map((value) => (
                                <option key={value} value={value}>
                                  {t(`permits.direction.${value}`)}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                        {lineDirection === 'outflow' && pickedBatch !== undefined && committedOnBatch(pickedBatch.batchId) > 0 && (
                          <p className="inline-note">
                            {t('permits.committedOnLine', {
                              committed: formatQty(committedOnBatch(pickedBatch.batchId)),
                            })}
                          </p>
                        )}
                        {problem !== null && <p className="form-error">{problem}</p>}
                        <div className="row-actions">
                          <Button variant="primary" type="button" disabled={busy} onClick={() => void submitLine()}>
                            {t('permits.form.addLine')}
                          </Button>
                        </div>
                      </>
                    )}

                    {detail.permit.status !== 'draft' && (
                      <p className="inline-note">{t('permits.locked')}</p>
                    )}

                    {/* A draft needs no save button: every line is written to the
                        server the moment it is added. What the screen was missing,
                        at any window width, is the two actions that finish the
                        document: send it on, and print it. */}
                    <div className="permit-bar no-print">
                      <div className="permit-bar-state">
                        <Pill tone={statusTone(detail.permit.status)}>
                          {t(`permits.status.${detail.permit.status}`)}
                        </Pill>
                        <span className="inline-note">
                          {t('permits.col.lineCount', { count: detail.permit.lineCount })} ·{' '}
                          <span dir="ltr">{formatQty(detail.permit.qtyTotal)}</span>
                        </span>
                      </div>
                      <div className="row-actions">
                        <Button variant="ghost" type="button"
                          disabled={printing}
                          onClick={() => {
                            setPrinting(true)
                            setProblem(null)
                            void downloadPermitPdf(detail.permit.id)
                              .catch((error: unknown) => {
                                setProblem(errorTextFor(error))
                              })
                              .finally(() => setPrinting(false))
                          }}>
                          {t('permits.print')}
                        </Button>
                        {/* The same permit for an inspector or a client who does
                            not read Arabic: one more click, not another screen. */}
                        <Button variant="ghost" type="button"
                          disabled={printing}
                          onClick={() => {
                            setPrinting(true)
                            setProblem(null)
                            void downloadPermitPdf(detail.permit.id, 'en')
                              .catch((error: unknown) => {
                                setProblem(errorTextFor(error))
                              })
                              .finally(() => setPrinting(false))
                          }}>
                          {t('permits.printEn')}
                        </Button>
                        {canWrite && detail.permit.status === 'draft' && (
                          <Button variant="primary" type="button"
                            disabled={busy || detail.lines.length === 0}
                            onClick={() => void sendPermit()}>
                            {t('permits.send')}
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </aside>
          </div>
        )}
        </div>
      </div>
    </div>
  )
}
