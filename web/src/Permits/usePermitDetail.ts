/**
 * One permit, open: the header, its lines, and every action on it.
 *
 * The document is the server's, so each action answers by reading it again
 * rather than by guessing the new shape here: a line added, a header corrected,
 * a draft sent on, a whole permit reversed. The only state kept is what is being
 * typed and which confirmation is open.
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  addPermitLine,
  ApiError,
  deletePermit,
  downloadPermitPdf,
  fetchItemBatches,
  fetchItems,
  fetchPermit,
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
} from '../api'
import { useQuery, afterWrite } from '../query'
import { LOOKUP, keysFor } from '../query-keys'
import { errorTextFor } from '../error-messages'
import { focusFirstInvalidSoon, quantityIssue } from '../validation'
import { useToast } from '../ui'
import { directionLabel, todayIso } from './helpers'
import { usePermitPicker } from './usePermitPicker'

export interface PermitDetailOptions {
  reload: () => void
  batches: ReturnType<typeof useQuery<BatchView[]>>
  /** A permit the search box asked to open, by id. */
  focusPermitId?: string | null
  onFocusConsumed?: () => void
  /** The permit now on screen, so the shell can put its id in the address. */
  onOpened?: (id: string) => void
  /** Back to the list: the record leaves the address with the screen. */
  onClosed?: () => void
  /** Opening a permit puts the create form away. */
  closeCreate?: () => void
}

export function usePermitDetail({
  reload,
  batches,
  focusPermitId = null,
  onFocusConsumed,
  onOpened,
  onClosed,
  closeCreate,
}: PermitDetailOptions) {
  const { t } = useTranslation()
  const { show } = useToast()

  const [openId, setOpenId] = useState<string | null>(null)
  const [detail, setDetail] = useState<{ permit: PermitRecord; lines: PermitLine[] } | null>(null)
  const [detailProblem, setDetailProblem] = useState<string | null>(null)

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

  const [itemId, setItemId] = useState('')
  const [batchId, setBatchId] = useState('')
  const [qty, setQty] = useState('')
  const [lineDirection, setLineDirection] = useState<PermitDirection>('outflow')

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
      closeCreate?.()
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
    [onOpened, closeCreate],
  )

  /** Back to the list, with nothing of the permit left on screen. */
  function close() {
    setOpenId(null)
    setDetail(null)
    setDetailProblem(null)
    setProblem(null)
    onClosed?.()
  }

  // A permit picked from the search box opens itself, once, and then the screen
  // is the screen again: the id is handed back so a second visit to the tab does
  // not reopen a permit he closed.
  useEffect(() => {
    if (focusPermitId === null || focusPermitId === '') return
    void open(focusPermitId)
    onFocusConsumed?.()
  }, [focusPermitId, open, onFocusConsumed])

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
      reload()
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
      reload()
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
      reload()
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
      reload()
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
      reload()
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
      reload()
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
      reload()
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
      reload()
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

  /** The PDF, in Arabic or in English, from the server's own page. */
  function print(language?: 'en') {
    if (detail === null) return
    setPrinting(true)
    setProblem(null)
    void downloadPermitPdf(detail.permit.id, language)
      .catch((error: unknown) => {
        setProblem(errorTextFor(error))
      })
      .finally(() => setPrinting(false))
  }

  const { stockBatches, itemChoices, itemBatches, pickedBatch, committedOnBatch, remainingOnBatch } =
    usePermitPicker({
      lines: detail?.lines,
      batches: batches.data ?? [],
      catalogue: catalogue.data ?? [],
      itemChambers: itemChambers.data ?? [],
      inbound,
      itemId,
      batchId,
      lineDirection,
    })

  /** "صادر + وارد" when the lines disagree, one direction when they do not. */
  function permitDirection(record: PermitRecord): string {
    return directionLabel(t, record)
  }

  /* Unsaved typing on this screen is work the idle lock must wait for. */
  const unsavedNote = detail !== null && noteDraft.trim() !== (detail.permit.notes ?? '')
  const unsavedHeader =
    editing && detail !== null && (editNo !== detail.permit.permitNo || editDate !== (detail.permit.permitDate ?? todayIso()))
  const unsaved =
    unsavedNote || unsavedHeader || rejecting || deleting || reversing || reverseReason.trim() !== ''

  return {
    openId,
    detail,
    detailProblem,
    open,
    close,
    busy,
    setBusy,
    problem,
    setProblem,
    printing,
    print,
    noteDraft,
    setNoteDraft,
    saveNote,
    rejecting,
    setRejecting,
    rejectReason,
    setRejectReason,
    confirmReject,
    editing,
    setEditing,
    editNo,
    setEditNo,
    editDate,
    setEditDate,
    editDestinationId,
    setEditDestinationId,
    editReceiver,
    setEditReceiver,
    startEdit,
    saveEdit,
    deleting,
    setDeleting,
    confirmDelete,
    reversing,
    setReversing,
    reverseReason,
    setReverseReason,
    confirmReverse,
    sendPermit,
    dropLine,
    submitLine,
    itemId,
    setItemId,
    batchId,
    setBatchId,
    qty,
    setQty,
    lineDirection,
    setLineDirection,
    inbound,
    itemChoices,
    itemBatches,
    itemChambersFailed: itemChambers.error !== null,
    directionLabel: permitDirection,
    pickedBatch,
    committedOnBatch,
    remainingOnBatch,
    stockBatches,
    unsaved,
  }
}

export type PermitDetail = ReturnType<typeof usePermitDetail>
