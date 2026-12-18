/**
 * A new صنف, typed by hand: the code, the two names, the category, and the shelf
 * life the first version starts from.
 *
 * Create is here because the owner asked to add an item himself: without it the
 * list only ever holds what the workbook import brought in. A half-typed item
 * survives a refresh, because the catalogue is filled in between other jobs.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createItem, type ItemRecord } from '../api'
import { useToast } from '../ui'
import { errorTextFor } from '../error-messages'
import { dateIssue, focusFirstInvalidSoon } from '../validation'
import { clearDraft, useDraft } from '../use-draft'
import { useUnsavedGuard } from '../history-guards'
import { CODE, todayIso } from './helpers'

export interface ItemCreateOptions {
  /** Read the list again once the item exists. */
  reload: () => void
  /** Open the item that was just written. */
  openEdit: (item: ItemRecord) => void
  /** A new item starts with no other item on screen. */
  resetDetail: () => void
  /** The first category, so the form opens on a valid choice. */
  firstCategoryId: string
}

export function useItemCreate({ reload, openEdit, resetDetail, firstCategoryId }: ItemCreateOptions) {
  const { t } = useTranslation()
  const { show } = useToast()

  const [creating, setCreating] = useState(false)
  useUnsavedGuard(creating)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [newCode, setNewCode] = useState('')
  const [newNameAr, setNewNameAr] = useState('')
  const [newNameEn, setNewNameEn] = useState('')
  const [newCategoryId, setNewCategoryId] = useState('')
  const [newMonths, setNewMonths] = useState('12')
  const [newFrom, setNewFrom] = useState(todayIso)
  const [attemptedCreate, setAttemptedCreate] = useState(false)

  useDraft(
    'items.new',
    {
      code: newCode,
      nameAr: newNameAr,
      nameEn: newNameEn,
      categoryId: newCategoryId,
      months: newMonths,
      from: newFrom,
    },
    (draft) => {
      setCreating(true)
      setNewCode(draft.code)
      setNewNameAr(draft.nameAr)
      setNewNameEn(draft.nameEn)
      setNewCategoryId(draft.categoryId)
      setNewMonths(draft.months)
      setNewFrom(draft.from)
    },
  )

  /**
   * The create form's own refusals, so each message sits under its field and the
   * summary at the top links to it. They are computed on every render and only
   * shown after the first attempt: a form that turns red while it is still being
   * filled in is a form that argues with the person using it.
   */
  const createFields = [
    {
      field: 'item-code',
      label: t('items.form.code'),
      message: CODE.test(newCode.trim().toUpperCase()) ? null : t('items.badCode'),
    },
    {
      field: 'item-name-ar',
      label: t('items.form.nameAr'),
      message: newNameAr.trim() === '' ? t('items.badName') : null,
    },
    {
      field: 'item-category',
      label: t('items.form.category'),
      message: newCategoryId === '' ? t('items.badCategory') : null,
    },
    {
      field: 'item-months',
      label: t('items.shelf.months'),
      message:
        Number.isInteger(Number(newMonths)) && Number(newMonths) >= 1 && Number(newMonths) <= 60
          ? null
          : t('items.badMonths'),
    },
    {
      field: 'item-from',
      label: t('items.shelf.effectiveFrom'),
      message: dateIssue(newFrom, { required: true }) === null ? null : t('items.badFrom'),
    },
  ]
  const createShown = (key: 'code' | 'nameAr' | 'category' | 'months' | 'from'): string | null => {
    if (!attemptedCreate) return null
    const id = {
      code: 'item-code',
      nameAr: 'item-name-ar',
      category: 'item-category',
      months: 'item-months',
      from: 'item-from',
    }[key]
    return createFields.find((entry) => entry.field === id)?.message ?? null
  }
  const createErrors =
    attemptedCreate && createFields.some((entry) => entry.message !== null)
      ? createFields
          .filter((entry) => entry.message !== null)
          .map((entry) => ({ field: entry.field, label: entry.label, message: entry.message as string }))
      : null

  function startCreate() {
    resetDetail()
    setAttemptedCreate(false)
    setCreating(true)
    setProblem(null)
    setNewCode('')
    setNewNameAr('')
    setNewNameEn('')
    setNewCategoryId(firstCategoryId)
    setNewMonths('12')
    setNewFrom(todayIso())
  }

  function close() {
    setCreating(false)
  }

  async function submitCreate() {
    setAttemptedCreate(true)
    const code = newCode.trim().toUpperCase()
    if (createFields.some((entry) => entry.message !== null)) {
      focusFirstInvalidSoon()
      return
    }
    const shelfLife = Number(newMonths)

    setBusy(true)
    setProblem(null)
    try {
      const created = await createItem({
        code,
        nameAr: newNameAr.trim(),
        nameEn: newNameEn.trim() === '' ? undefined : newNameEn.trim(),
        categoryId: newCategoryId,
        shelfLifeMonths: shelfLife,
        effectiveFrom: newFrom,
      })
      setCreating(false)
      clearDraft('items.new')
      reload()
      show(t('items.created', { name: created.item.nameAr }))
      openEdit(created.item)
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
    busy,
    problem,
    setProblem,
    newCode,
    setNewCode,
    newNameAr,
    setNewNameAr,
    newNameEn,
    setNewNameEn,
    newCategoryId,
    setNewCategoryId,
    newMonths,
    setNewMonths,
    newFrom,
    setNewFrom,
    attemptedCreate,
    createShown,
    createErrors,
    submitCreate,
  }
}

export type ItemCreate = ReturnType<typeof useItemCreate>
