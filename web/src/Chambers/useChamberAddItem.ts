/**
 * A new batch in a chamber: an item the warehouse already knows, or — for an
 * admin — a new item and its first cartons in one go.
 *
 * Nothing is ever written straight into a balance: the item goes through
 * POST /items and the stock through a batch with an opening quantity, which is the
 * one path that writes a real inbound movement. The ledger stays the only place
 * stock comes from.
 */
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createBatch, createItem, fetchItemOptions } from '../api'
import { useQuery } from '../query'
import { LOOKUP } from '../query-keys'
import { errorTextFor } from '../error-messages'
import { todayIso } from './helpers'
import type { ChamberList } from './useChamberList'

export function useChamberAddItem({ list, canManage }: { list: ChamberList; canManage: boolean }) {
  const { t } = useTranslation()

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
    setBusy(true)
    setAddProblem(null)
    let createdCode = ''
    try {
      let itemId = addExisting
      if (!existing) {
        const created = await createItem({
          code: addCode.trim().toUpperCase(),
          nameAr: addName.trim(),
          categoryId: addCategory,
          shelfLifeMonths: Number(addMonths),
          effectiveFrom: addProduction,
        })
        createdCode = created.item.code
        itemId = created.item.id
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
      const message = errorTextFor(error)
      setAddProblem(
        createdCode === '' ? message : t('chambers.addItem.itemOnly', { code: createdCode, error: message }),
      )
    } finally {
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

export type ChamberAddItem = ReturnType<typeof useChamberAddItem>
