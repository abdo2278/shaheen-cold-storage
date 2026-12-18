/**
 * A permit being written: the header, its own two refusals, and the draft that
 * survives a refresh.
 *
 * A phone that locks in the middle of a dispatch and comes back to an empty form
 * costs the storekeeper the whole header, and the paper it was copied from is on
 * the desk, so the header is kept on the device until the permit exists.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createPermit, type PermitDirection } from '../api'
import { afterWrite } from '../query'
import { keysFor } from '../query-keys'
import { errorTextFor } from '../error-messages'
import { dateIssue, focusFirstInvalidSoon } from '../validation'
import { clearDraft, useDraft } from '../use-draft'
import { useUnsavedGuard } from '../history-guards'
import { useToast } from '../ui'
import { todayIso } from './helpers'

export interface PermitCreateOptions {
  /** Read the register again after the permit exists. */
  reload: () => void
  /** Open the permit that was just written. */
  open: (id: string) => void
  /** A new permit starts with no other permit on screen. */
  resetDetail: () => void
}

export function usePermitCreate({ reload, open, resetDetail }: PermitCreateOptions) {
  const { t } = useTranslation()
  const { show } = useToast()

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
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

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

  function startCreate() {
    resetDetail()
    setCreating(true)
    setProblem(null)
    setNewNo('')
    setNewDate(todayIso())
    setNewDirection('outflow')
    setNewReceiver('')
    setNewDestinationId('')
  }

  function close() {
    setCreating(false)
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
      reload()
      show(t('permits.created', { no: created.permit.permitNo }))
      afterWrite('permit.create', keysFor('permit.create'))
      open(created.permit.id)
    } catch (failure) {
      setProblem(errorTextFor(failure))
    } finally {
      setBusy(false)
    }
  }

  return {
    creating,
    setCreating,
    startCreate,
    close,
    newNo,
    setNewNo,
    newDate,
    setNewDate,
    newDirection,
    setNewDirection,
    newReceiver,
    setNewReceiver,
    newDestinationId,
    setNewDestinationId,
    attemptedCreate,
    createFields,
    createErrors,
    submitCreate,
    busy,
    problem,
    setProblem,
  }
}

export type PermitCreate = ReturnType<typeof usePermitCreate>
