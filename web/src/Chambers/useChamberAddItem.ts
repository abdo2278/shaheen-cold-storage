/**
 * A new batch in a chamber: an item the warehouse already knows, or — for an
 * admin — a new item and its first cartons in one go.
 *
 * Nothing is ever written straight into a balance: the item goes through
 * POST /items and the stock through a batch with an opening quantity, which is the
 * one path that writes a real inbound movement. The ledger stays the only place
 * stock comes from.
 */
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createBatch, createItem, fetchItemOptions } from '../api'
import { useQuery } from '../query'
import { useToast } from '../ui'
import { LOOKUP } from '../query-keys'
import { errorTextFor } from '../error-messages'
import { todayIso } from './helpers'
import type { ChamberList } from './useChamberList'

export function useChamberAddItem({ list, canManage }: { list: ChamberList; canManage: boolean }) {
  const { t } = useTranslation()
  const { show } = useToast()

  const [addCode, setAddCode] = useState('')
  const [addName, setAddName] = useState('')
  const [addCategory, setAddCategory] = useState('')
  const [addExisting, setAddExisting] = useState('')
  const [itemSearch, setItemSearch] = useState('')
  const [addMonths, setAddMonths] = useState('12')
  const [addProduction, setAddProduction] = useState(todayIso())
  const [addCartons, setAddCartons] = useState('')
  const [addProblem, setAddProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  /**
   * One press, one request.
   *
   * `busy` disables the button, but a state update lands after the click that
   * started it, so two fast presses could both enter this function and send the
   * same batch twice. A ref is set before the first await and cleared in the
   * `finally`, which closes that window. The server refuses the duplicate
   * anyway (the chamber, item and production date are unique); this is the
   * second lock, at the point the user is actually pressing.
   */
  const submitting = useRef(false)

  const itemOptions = useQuery(LOOKUP.items, useCallback(() => fetchItemOptions(), []))
  /* The list he picks from: every item the warehouse already knows, narrowed by
     what he types, so adding a second batch to an existing item is one choice. */
  const itemChoices = (itemOptions.data ?? []).filter((option) => {
    const needle = itemSearch.trim().toLowerCase()
    if (needle === '') return true
    return option.nameAr.toLowerCase().includes(needle) || option.code.toLowerCase().includes(needle)
  })

  function openAddItem() {
    setAddCode('')
    setAddName('')
    setAddCategory('')
    setAddMonths('12')
    setAddProduction(todayIso())
    setAddCartons('')
    setAddExisting('')
    setItemSearch('')
    setAddProblem(null)
    list.setMode('addItem')
  }

  async function submitAddItem() {
    if (submitting.current) return
    const open = list.open
    if (open === null) return
    // An existing item needs only its batch: the item record already carries the
    // shelf life the expiry is computed from.
    const existing = addExisting !== ''
    if (existing) {
      if (addCartons.trim() === '') {
        setAddProblem(t('chambers.addItem.existingMissing'))
        return
      }
    } else if (addCode.trim() === '' || addName.trim() === '' || addCategory === '' || addCartons.trim() === '') {
      setAddProblem(t('chambers.addItem.missing'))
      return
    }
    submitting.current = true
    setBusy(true)
    setAddProblem(null)
    let created: { id: string; code: string } | null = null
    try {
      let itemId = addExisting
      if (!existing) {
        const made = await createItem({
          code: addCode.trim().toUpperCase(),
          nameAr: addName.trim(),
          categoryId: addCategory,
          shelfLifeMonths: Number(addMonths),
          effectiveFrom: addProduction,
        })
        created = { id: made.item.id, code: made.item.code }
        itemId = made.item.id
      }
      await createBatch({
        warehouseId: open.id,
        itemId,
        productionDate: addProduction,
        openingQty: Number(addCartons),
      })
      list.setMode('detail')
      list.reloadAll()
    } catch (error) {
      // The batch for this item and production date is already there: either this
      // same press landed and the reply was lost on the way back, or it was
      // recorded from another screen. Nothing was added twice, and the chamber is
      // the truth, so it opens and he can read the balance himself (2026-12-26:
      // he pressed again after «حصل خطأ في السيرفر» and needed to know whether the
      // 5000 cartons had gone in once or twice).
      if (codeOf(error) === 'BATCH_EXISTS') {
        list.setMode('detail')
        list.reloadAll()
        show(t('chambers.addItem.alreadyThere'), { tone: 'neutral', durationMs: 8000 })
        return
      }

      // A new item was created and its batch was not. Keep the item and turn the
      // form into "add a batch to this item", so the retry writes the cartons
      // instead of failing on a code that now exists, and no item is left in the
      // register with nothing behind it.
      if (created !== null) {
        setAddExisting(created.id)
        setAddCode('')
        setAddName('')
        setAddCategory('')
        itemOptions.reload()
      }

      const message = errorTextFor(error)
      setAddProblem(
        created === null ? message : t('chambers.addItem.itemOnly', { code: created.code, error: message }),
      )
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return {
    addCode,
    setAddCode,
    addName,
    setAddName,
    addCategory,
    setAddCategory,
    addExisting,
    setAddExisting,
    itemSearch,
    setItemSearch,
    addMonths,
    setAddMonths,
    addProduction,
    setAddProduction,
    addCartons,
    setAddCartons,
    addProblem,
    busy,
    itemChoices,
    canManage,
    openAddItem,
    submitAddItem,
  }
}

/** The server's code for a refusal, when it sent one. */
function codeOf(failure: unknown): string | null {
  const code = (failure as { code?: unknown }).code
  return typeof code === 'string' ? code : null
}

export type ChamberAddItem = ReturnType<typeof useChamberAddItem>
