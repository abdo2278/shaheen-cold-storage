/**
 * Correcting stock in a chamber: an adjustment against one batch with a reason,
 * and the reversal of a movement that should not have happened.
 *
 * Both are the admin's, and both ask for a reason before they post, because the
 * ledger keeps them forever.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchBatchesFor, postAdjustment, reverseMovement, type BatchView, type ChamberItem, type ChamberMovement } from '../api'
import { errorTextFor } from '../error-messages'
import { todayIso } from './helpers'
import type { ChamberList } from './useChamberList'

export function useChamberAdjust({ list }: { list: ChamberList }) {
  const { t } = useTranslation()

  const [adjustItem, setAdjustItem] = useState<ChamberItem | null>(null)
  const [adjustBatches, setAdjustBatches] = useState<BatchView[]>([])
  const [adjustBatchId, setAdjustBatchId] = useState('')
  const [adjustDelta, setAdjustDelta] = useState('')
  const [adjustReason, setAdjustReason] = useState('')
  const [reverseTarget, setReverseTarget] = useState<ChamberMovement | null>(null)
  const [reverseReason, setReverseReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  async function startAdjust(item: ChamberItem) {
    setAdjustItem(item)
    setAdjustBatchId('')
    setAdjustDelta('')
    setAdjustReason('')
    setProblem(null)
    list.setMode('adjust')
    if (list.open === null) return
    try {
      setAdjustBatches(await fetchBatchesFor(item.itemId, list.open.id))
    } catch (failure) {
      setProblem(errorTextFor(failure))
    }
  }

  async function submitAdjust() {
    if (adjustBatchId === '' || adjustDelta === '' || adjustReason.trim().length < 3) {
      setProblem(t('chambers.adjust.missing'))
      return
    }
    setBusy(true)
    setProblem(null)
    try {
      await postAdjustment({
        batchId: adjustBatchId,
        qtyDelta: Number(adjustDelta),
        reason: adjustReason.trim(),
        movementDate: todayIso(),
      })
      list.setMode('detail')
      list.reloadAll()
    } catch (failure) {
      setProblem(errorTextFor(failure))
    } finally {
      setBusy(false)
    }
  }

  function startReverse(movement: ChamberMovement) {
    setReverseTarget(movement)
    setReverseReason('')
    setProblem(null)
    list.setMode('reverse')
  }

  async function submitReverse() {
    if (reverseTarget === null || reverseReason.trim().length < 3) {
      setProblem(t('chambers.adjust.missing'))
      return
    }
    setBusy(true)
    setProblem(null)
    try {
      await reverseMovement(reverseTarget.id, reverseReason.trim())
      list.setMode('detail')
      setReverseReason('')
      list.reloadAll()
    } catch (failure) {
      setProblem(errorTextFor(failure))
    } finally {
      setBusy(false)
    }
  }

  return {
    adjustItem,
    adjustBatches,
    adjustBatchId,
    setAdjustBatchId,
    adjustDelta,
    setAdjustDelta,
    adjustReason,
    setAdjustReason,
    reverseTarget,
    reverseReason,
    setReverseReason,
    busy,
    problem,
    setProblem,
    startAdjust,
    submitAdjust,
    startReverse,
    submitReverse,
  }
}

export type ChamberAdjust = ReturnType<typeof useChamberAdjust>
