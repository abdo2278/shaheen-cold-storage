/**
 * One item, open: its name and category, its shelf life with the version in force
 * and the history behind it, where it sits right now, and what it has done.
 *
 * A shelf-life change never rewrites a batch that already exists: the panel posts
 * a new version with the date it starts from and the reason for it, and the list
 * keeps showing the version in force today.
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  addShelfLife,
  fetchBatchRecords,
  fetchItemDetail,
  fetchItemMovements,
  updateItem,
  type ItemMovementRow,
  type ItemRecord,
  type ShelfLifeVersion,
} from '../api'
import { useToast } from '../ui'
import { errorTextFor } from '../error-messages'
import { todayIso } from './helpers'

export type Holding = {
  warehouseId: string
  warehouseCode: string
  qty: number
  batches: number
  nearestExpiry: string | null
}

export interface ItemDetailOptions {
  /** Read the list again after anything that changes a row of it. */
  reload: () => void
  /** Opening an item puts the create form away. */
  closeCreate?: () => void
}

export function useItemDetail({ reload, closeCreate }: ItemDetailOptions) {
  const { t } = useTranslation()
  const { show } = useToast()

  const [selected, setSelected] = useState<ItemRecord | null>(null)
  const [versions, setVersions] = useState<ShelfLifeVersion[]>([])
  const [holdings, setHoldings] = useState<Holding[]>([])
  const [ledger, setLedger] = useState<ItemMovementRow[]>([])
  // The room shows the last few movements; the item page has the whole ledger.
  const [ledgerLimit, setLedgerLimit] = useState(8)
  const [confirmOff, setConfirmOff] = useState(false)
  const [offProblem, setOffProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const [nameAr, setNameAr] = useState('')
  const [nameEn, setNameEn] = useState('')
  const [editCategoryId, setEditCategoryId] = useState('')
  const [minQty, setMinQty] = useState('')
  const [months, setMonths] = useState('')
  const [from, setFrom] = useState(todayIso)
  const [reason, setReason] = useState('')

  const selectedId = selected?.id ?? null

  // Where the item is right now, and what it has done: two reads that already
  // exist on the server, asked per item rather than per screen.
  useEffect(() => {
    if (selectedId === null) {
      setHoldings([])
      setLedger([])
      return
    }
    let live = true
    fetchBatchRecords({ itemId: selectedId })
      .then((records) => {
        if (!live) return
        const byChamber = new Map<string, Holding>()
        for (const record of records) {
          const current =
            byChamber.get(record.warehouseId) ?? {
              warehouseId: record.warehouseId,
              warehouseCode: record.warehouseCode,
              qty: 0,
              batches: 0,
              nearestExpiry: null,
            }
          current.qty += record.qtyOnHand
          current.batches += 1
          if (
            record.expiryDate !== '' &&
            (current.nearestExpiry === null || record.expiryDate < current.nearestExpiry)
          ) {
            current.nearestExpiry = record.expiryDate
          }
          byChamber.set(record.warehouseId, current)
        }
        setHoldings([...byChamber.values()].sort((a, b) => b.qty - a.qty))
      })
      .catch(() => {
        if (live) setHoldings([])
      })
    fetchItemMovements(selectedId, ledgerLimit)
      .then((movements) => {
        if (live) setLedger(movements)
      })
      .catch(() => {
        if (live) setLedger([])
      })
    return () => {
      live = false
    }
  }, [selectedId, ledgerLimit])

  const openEdit = useCallback(
    async (item: ItemRecord) => {
      closeCreate?.()
      setSelected(item)
      setNameAr(item.nameAr)
      setNameEn(item.nameEn ?? '')
      setEditCategoryId(item.categoryId)
      setMinQty(item.minQty === null || item.minQty === undefined ? '' : String(item.minQty))
      setMonths(item.shelfLifeMonths === null ? '' : String(item.shelfLifeMonths))
      setFrom(todayIso())
      setReason('')
      setProblem(null)
      setVersions([])
      try {
        const detail = await fetchItemDetail(item.id)
        setVersions(detail.shelfLife)
      } catch {
        // The versions are history, not the form: a failed read leaves the form usable.
      }
    },
    [closeCreate],
  )

  /** Back to the list, with nothing of the item left on screen. */
  function close() {
    setSelected(null)
    setVersions([])
    setProblem(null)
  }

  async function stopItem() {
    if (selected === null) return
    setBusy(true)
    setOffProblem(null)
    try {
      await updateItem(selected.id, { isActive: false })
      setConfirmOff(false)
      setSelected({ ...selected, isActive: false })
      show(t('items.off.stopped'))
      reload()
    } catch (error) {
      setOffProblem(errorTextFor(error))
    } finally {
      setBusy(false)
    }
  }

  async function restoreItem() {
    if (selected === null) return
    setBusy(true)
    setOffProblem(null)
    try {
      await updateItem(selected.id, { isActive: true })
      setSelected({ ...selected, isActive: true })
      show(t('items.off.restored'))
      reload()
    } catch (error) {
      setProblem(errorTextFor(error))
    } finally {
      setBusy(false)
    }
  }

  async function submitEdit() {
    if (selected === null) return
    const nextNameAr = nameAr.trim()
    if (nextNameAr === '') {
      setProblem(t('items.badName'))
      return
    }
    const nextNameEn = nameEn.trim() === '' ? null : nameEn.trim()
    const nextMin = minQty.trim() === '' ? null : Number(minQty)
    const minChanged = nextMin !== (selected.minQty ?? null)
    const nameChanged =
      nextNameAr !== selected.nameAr || nextNameEn !== selected.nameEn || editCategoryId !== selected.categoryId
    const nextMonths = Number(months)
    const monthsChanged = months.trim() !== '' && nextMonths !== selected.shelfLifeMonths

    if (!nameChanged && !monthsChanged && !minChanged) {
      show(t('items.nothing'))
      setProblem(null)
      return
    }
    if (monthsChanged && !Number.isInteger(nextMonths)) {
      setProblem(t('items.badMonths'))
      return
    }
    if (monthsChanged && (nextMonths < 1 || nextMonths > 60)) {
      setProblem(t('items.badMonths'))
      return
    }
    if (monthsChanged && reason.trim().length < 3) {
      setProblem(t('items.reasonNeeded'))
      return
    }
    if (minChanged && nextMin !== null && (!Number.isInteger(nextMin) || nextMin < 0)) {
      setProblem(t('items.badMin'))
      return
    }

    setBusy(true)
    setProblem(null)
    try {
      if (nameChanged || minChanged) {
        await updateItem(selected.id, {
          nameAr: nextNameAr,
          nameEn: nextNameEn,
          categoryId: editCategoryId,
          minQty: nextMin,
        })
      }
      if (monthsChanged) {
        const nextVersions = await addShelfLife(selected.id, {
          months: nextMonths,
          effectiveFrom: from,
          reason: reason.trim(),
        })
        setVersions(nextVersions)
        setReason('')
      }
      const detail = await fetchItemDetail(selected.id)
      setSelected(detail.item)
      setVersions(detail.shelfLife)
      reload()
      show(t('items.saved'))
    } catch (failure) {
      setProblem(errorTextFor(failure))
    } finally {
      setBusy(false)
    }
  }

  return {
    selected,
    setSelected,
    versions,
    holdings,
    ledger,
    ledgerLimit,
    setLedgerLimit,
    confirmOff,
    setConfirmOff,
    offProblem,
    setOffProblem,
    busy,
    problem,
    setProblem,
    nameAr,
    setNameAr,
    nameEn,
    setNameEn,
    editCategoryId,
    setEditCategoryId,
    minQty,
    setMinQty,
    months,
    setMonths,
    from,
    setFrom,
    reason,
    setReason,
    openEdit,
    close,
    stopItem,
    restoreItem,
    submitEdit,
  }
}

export type ItemDetail = ReturnType<typeof useItemDetail>
