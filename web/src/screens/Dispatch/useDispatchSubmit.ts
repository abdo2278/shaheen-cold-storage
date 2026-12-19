/**
 * The header of the dispatch and the send itself: the destination, the receiver,
 * the permit number, and what the queue said afterwards.
 *
 * Nothing is cleared until the answer is in. The fields used to be emptied before
 * the outcome was known, so a conflict or a refusal left him with an empty form
 * and a permit number he had to retype (owner, 2026-12-14).
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { normalizePermitNo } from '../../permit-no'
import { createBusyGuard } from '../../once'
import { createFormUuid } from './form-uuid'
import { newClientUuid } from '../../outbox'
import { refusalText } from '../shared'
import { uploadPermitAttachment } from '../../api'
import { compressPermitPhoto, type CompressedPhoto } from '../../lib/compress-image'
import { DESTINATION_KEY, localToday, RECEIVER_KEY, type OutboxOutcome } from './helpers'
import type { DispatchEntry } from './useDispatchEntry'
import type { DispatchStock } from './useDispatchStock'

export function useDispatchSubmit({
  stock,
  entry,
  onSubmit,
}: {
  stock: DispatchStock
  entry: DispatchEntry
  /**
   * Queues the dispatch and, when there is a network, sends it before answering.
   * The answer is what the queue holds afterwards, so the button can never claim
   * a dispatch that the server refused.
   */
  onSubmit: (
    payload: Record<string, unknown>,
  ) => Promise<{ status: OutboxOutcome; item: { payload: unknown } | null; permitId?: string | null }>
}) {
  const { t } = useTranslation()
  const [permit, setPermit] = useState('')
  // The header of a dispatch is the destination and the receiver. The receiver
  // is a person, so it stays a name he types; the destination is a place, so it
  // is picked from the admin's list and sent as an id, which is what lets the
  // report say how much went to one customer. Both are remembered on the device,
  // so a repeat trip is not retyped.
  const [receiver, setReceiver] = useState(() => window.localStorage.getItem(RECEIVER_KEY) ?? '')
  const [destinationId, setDestinationId] = useState(() => window.localStorage.getItem(DESTINATION_KEY) ?? '')
  const [saved, setSaved] = useState<'none' | 'queued' | 'sent' | 'failed'>('none')
  /** The send is in flight: the button is disabled and says so. */
  const [sending, setSending] = useState(false)
  /* Two guards, for two different mistakes. The busy guard drops a second press
     while the first is still waiting for the server; the uuid ref keeps one
     client uuid for this form, so even a press that slipped past the guard
     returns the permit already recorded instead of writing a second one (the
     server treats the uuid as the idempotency key). */
  const guard = useRef(createBusyGuard())
  const formUuid = useRef(createFormUuid(newClientUuid))
  /** Why the server refused, in Arabic, when it did. */
  const [failure, setFailure] = useState('')
  /** Optional compressed photo of the paper permit. */
  const [photo, setPhoto] = useState<CompressedPhoto | null>(null)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoError, setPhotoError] = useState('')

  useEffect(() => {
    return () => {
      if (photo !== null) URL.revokeObjectURL(photo.previewUrl)
    }
  }, [photo])

  async function pickPhoto(file: File | null): Promise<void> {
    if (file === null) return
    setPhotoBusy(true)
    setPhotoError('')
    try {
      const compressed = await compressPermitPhoto(file)
      setPhoto((previous) => {
        if (previous !== null) URL.revokeObjectURL(previous.previewUrl)
        return compressed
      })
    } catch {
      setPhotoError(t('dispatch.photoError'))
    } finally {
      setPhotoBusy(false)
    }
  }

  function clearPhoto(): void {
    setPhoto((previous) => {
      if (previous !== null) URL.revokeObjectURL(previous.previewUrl)
      return null
    })
    setPhotoError('')
  }

  // ?sent=1 holds the confirmation on the button long enough to photograph it.
  const holdSent = new URLSearchParams(window.location.search).has('sent')
  useEffect(() => {
    if (holdSent) setSaved('sent')
  }, [holdSent])
  useEffect(() => {
    // The confirmation lives on the button itself for a moment, then the button
    // goes back to being the button. Nothing floats over the form, so nothing the
    // storekeeper is reading or about to tap is ever covered.
    if (saved !== 'sent' || holdSent) return
    const timer = window.setTimeout(() => setSaved((current) => (current === 'sent' ? 'none' : current)), 2800)
    return () => window.clearTimeout(timer)
  }, [saved, holdSent])

  const { batch, setBatch, setAttempt } = stock
  const { lines, setLines, qty, setQtyText, overBalance } = entry
  const canSubmit = (lines.length > 0 || (batch !== null && qty > 0)) && permit.trim().length >= 3 && !overBalance

  async function submit() {
    if (!canSubmit || guard.current.busy) return
    await guard.current.run(send)
  }

  async function send(): Promise<void> {
    const all = [...lines]
    if (batch !== null && qty > 0) {
      all.push({ batchId: batch.batchId, chamberName: batch.chamberName, chamberNameEn: batch.chamberNameEn, qty })
    }
    if (all.length === 0) return
    const name = receiver.trim()
    const permitNo = normalizePermitNo(permit)
    // A new صادر permit names where it went and who took it. The server accepts
    // them as optional, so a permit recorded without them looked complete on the
    // floor and could not be traced afterwards (owner, 2026-12-14).
    if (destinationId === '') {
      setFailure(t('dispatch.destinationRequired'))
      setSaved('none')
      return
    }
    if (name === '') {
      setFailure(t('dispatch.receiverRequired'))
      setSaved('none')
      return
    }
    // One uuid for this form until it lands: a second press on a slow connection
    // used to make a second uuid, which is a second permit on the ledger.
    const uuid = formUuid.current.get()
    setSending(true)
    let outcome: Awaited<ReturnType<typeof onSubmit>>
    try {
      outcome = await onSubmit({
        permitNo,
        // The day the صرف was made, not the day the phone gets an answer: a
        // dispatch queued at 11pm belongs to that day even if it syncs at 1am.
        permitDate: localToday(),
        // The API's own field names. The screen used to send `destination` and
        // `receiver`, which the strict dispatch schema refuses outright, so every
        // dispatch from the floor was refused and the form still cleared.
        ...(name === '' ? {} : { receiverName: name }),
        ...(destinationId === '' ? {} : { destinationId }),
        lines: all.map((line) => ({ batchId: line.batchId, qty: line.qty })),
        // The phone makes the id: a resend after a dropped answer returns the first
        // permit instead of writing the same movements twice.
        clientUuid: uuid,
      })
    } finally {
      setSending(false)
    }
    if (outcome.status === 'conflict') {
      setSaved('none')
      return
    }
    if (outcome.status === 'sent' && photo !== null && outcome.permitId != null) {
      const fileToUpload = photo.file
      const targetPermitId = outcome.permitId
      // Best-effort upload after the permit itself is safely recorded.
      void uploadPermitAttachment(targetPermitId, fileToUpload).catch(() => {
        /* The permit is already saved; the photo can still be attached from the Permits screen. */
      })
    }
    if (outcome.status === 'sent' || outcome.status === 'queued') {
      if (name !== '') window.localStorage.setItem(RECEIVER_KEY, name)
      if (destinationId !== '') window.localStorage.setItem(DESTINATION_KEY, destinationId)
      setLines([])
      setQtyText('')
      setPermit('')
      clearPhoto()
      // The form is empty, so the next dispatch is a new document: a new uuid.
      formUuid.current.reset()
    }
    if (outcome.status === 'sent') {
      setFailure('')
      setSaved('sent')
      // What he just dispatched is gone from the balance, so the item list and
      // the batch in front of him must be re-read: المتاح sat on the old number
      // until the page was reloaded.
      setAttempt((current) => current + 1)
      setBatch(null)
      return
    }
    if (outcome.status === 'queued') {
      setFailure('')
      setSaved('queued')
      return
    }
    setFailure(outcome.item === null ? t('err.generic') : refusalText(outcome.item as never, t))
    setSaved('failed')
  }

  return {
    permit,
    setPermit,
    receiver,
    setReceiver,
    destinationId,
    setDestinationId,
    saved,
    setSaved,
    sending,
    failure,
    setFailure,
    canSubmit,
    submit,
    photo,
    photoBusy,
    photoError,
    pickPhoto,
    clearPhoto,
  }
}

export type DispatchSubmit = ReturnType<typeof useDispatchSubmit>
