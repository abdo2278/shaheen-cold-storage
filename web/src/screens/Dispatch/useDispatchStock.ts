/**
 * What the screen reads: every batch that holds stock, the destination list, and
 * the batch list of the chamber he is standing in.
 *
 * No answer is not an empty store: the last read is better than a list that looks
 * empty, so a failed read falls back to the saved snapshot and the screen says how
 * old it is.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  fetchBatchesFor,
  fetchBatchRecords,
  fetchDestinations,
  type BatchRecord,
  type BatchView,
  type DestinationRecord,
} from '../../api'
import { readDispatchSnapshot, saveDispatchSnapshot } from '../../snapshot'
import { asShot } from '../shared'
import type { StockChamber, StockItem } from './helpers'

export function useDispatchStock({
  initialItemId = null,
  onInitialConsumed,
}: {
  /** The صنف a barcode resolved to, chosen before the screen opened. */
  initialItemId?: string | null
  onInitialConsumed?: () => void
}) {
  const [records, setRecords] = useState<BatchRecord[]>([])
  const [load, setLoad] = useState<'loading' | 'ready' | 'error'>('loading')
  /** When the numbers on screen were read, when they came from the saved copy
   *  rather than the network. Null means they are live. */
  const [snapshotAt, setSnapshotAt] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [destinations, setDestinations] = useState<DestinationRecord[]>([])

  const [itemId, setItemId] = useState<string | null>(null)
  const [chamberId, setChamberId] = useState<string | null>(null)
  const [batch, setBatch] = useState<BatchView | null>(null)
  const [chamberBatches, setChamberBatches] = useState<BatchView[]>([])

  /* The two auto-advances (one chamber, one batch) are a convenience for the
     first pass, and they must never fight the person: each fires once per
     arrival at its step, and the تغيير buttons re-arm it. Without the guard,
     تغيير set the batch to null and the effect picked the only batch straight
     back, so the button looked dead (owner, 2026-12-14). */
  const autoChamberFor = useRef<string | null>(null)
  const autoBatchFor = useRef<string | null>(null)

  useEffect(() => {
    let live = true
    setLoad('loading')
    fetchBatchRecords({ hasStock: true })
      .then(asShot)
      .then((rows) => {
        if (!live) return
        setRecords(rows)
        setSnapshotAt(null)
        saveDispatchSnapshot(rows)
        setLoad('ready')
        // Screenshot affordance, like the fixtures in demo.ts: with ?mock=1&batch=1
        // the first item that has stock is chosen, so the dispatch screen can be
        // looked at without a database and without a click. Nothing in the running
        // app reads it.
        if (new URLSearchParams(window.location.search).has('batch') && rows.length > 0) {
          setItemId(rows[0]!.itemId)
          setChamberId(rows[0]!.warehouseId)
        }
        if (initialItemId !== null) {
          const held = rows.find((row) => row.itemId === initialItemId)
          if (held !== undefined) {
            setItemId(held.itemId)
            setChamberId(held.warehouseId)
          }
          onInitialConsumed?.()
        }
      })
      .catch(() => {
        if (!live) return
        // No answer: the last read is better than an empty list that looks like
        // an empty store, and the screen says how old it is.
        const saved = readDispatchSnapshot()
        if (saved === null) {
          setLoad('error')
          return
        }
        setRecords(saved.rows)
        setSnapshotAt(saved.at)
        setLoad('ready')
      })
    return () => {
      live = false
    }
  }, [attempt, initialItemId, onInitialConsumed])

  // The destination list is read once when the screen opens. If it cannot be
  // read the select is simply empty and the dispatch still records: a customer
  // list is not worth blocking the floor for.
  useEffect(() => {
    let live = true
    fetchDestinations(true)
      .then((rows) => {
        if (live) setDestinations(rows)
      })
      .catch(() => {
        if (live) setDestinations([])
      })
    return () => {
      live = false
    }
  }, [attempt])

  const items = useMemo<StockItem[]>(() => {
    const map = new Map<string, StockItem & { chamberIds: Set<string> }>()
    for (const record of records) {
      const held =
        map.get(record.itemId) ??
        {
          itemId: record.itemId,
          itemCode: record.itemCode,
          itemName: record.itemNameAr,
          itemNameEn: record.itemNameEn ?? record.itemNameAr,
          qty: 0,
          chambers: 0,
          chamberIds: new Set<string>(),
        }
      held.qty += record.qtyOnHand
      held.chamberIds.add(record.warehouseId)
      map.set(record.itemId, held)
    }
    return [...map.values()]
      .map((held) => ({
        itemId: held.itemId,
        itemCode: held.itemCode,
        itemName: held.itemName,
        itemNameEn: held.itemNameEn,
        qty: held.qty,
        chambers: held.chamberIds.size,
      }))
      .sort((a, b) => a.itemName.localeCompare(b.itemName, 'ar'))
  }, [records])

  const chambers = useMemo<StockChamber[]>(() => {
    if (itemId === null) return []
    const map = new Map<string, StockChamber>()
    for (const record of records) {
      if (record.itemId !== itemId) continue
      const held =
        map.get(record.warehouseId) ??
        {
          warehouseId: record.warehouseId,
          warehouseCode: record.warehouseCode,
          qty: 0,
          batches: 0,
          nearest: null,
        }
      held.qty += record.qtyOnHand
      held.batches += 1
      if (held.nearest === null || record.expiryDate < held.nearest) held.nearest = record.expiryDate
      map.set(record.warehouseId, held)
    }
    return [...map.values()].sort((a, b) => b.qty - a.qty)
  }, [records, itemId])

  const item = items.find((candidate) => candidate.itemId === itemId) ?? null
  const chamber = chambers.find((candidate) => candidate.warehouseId === chamberId) ?? null

  useEffect(() => {
    if (itemId === null || chamberId === null) {
      setChamberBatches([])
      return
    }
    let live = true
    fetchBatchesFor(itemId, chamberId)
      .then(asShot)
      .then((rows) => {
        if (!live) return
        // The order is the server's (newest batch first), because this owner's
        // rule is that nothing orders by age. What was missing was not the order
        // but the information: each line now says how long that batch has left.
        setChamberBatches(rows)
        // One batch in the chamber is not a choice: pick it, so tapping a
        // chamber lands on the form. ?batch=1 does the same for a screenshot.
        const jump = new URLSearchParams(window.location.search).has('batch')
        if (rows.length > 0 && (rows.length === 1 || jump)) setBatch(rows[0]!)
      })
      .catch(() => {
        if (live) setChamberBatches([])
      })
    return () => {
      live = false
    }
  }, [itemId, chamberId, attempt])

  // One chamber and one batch are not choices: picking the item lands the cursor
  // in the quantity, which is the next thing he would have typed anyway. Once
  // per arrival, so تغيير is not undone by the same rule.
  useEffect(() => {
    if (itemId === null || chamberId !== null) return
    if (chambers.length !== 1) return
    if (autoChamberFor.current === itemId) return
    autoChamberFor.current = itemId
    setChamberId(chambers[0]!.warehouseId)
  }, [itemId, chamberId, chambers])

  useEffect(() => {
    if (chamberId === null || batch !== null) return
    if (chamberBatches.length !== 1) return
    const key = `${itemId ?? ''}:${chamberId}`
    if (autoBatchFor.current === key) return
    autoBatchFor.current = key
    setBatch(chamberBatches[0]!)
  }, [itemId, chamberId, batch, chamberBatches])

  function pickItem(option: StockItem) {
    setItemId(option.itemId)
    setChamberId(null)
    setBatch(null)
    // A new item is a new pass through the steps, so both auto-advances arm again.
    autoChamberFor.current = null
    autoBatchFor.current = null
  }

  /** A batch chosen by hand is a settled step, so تغيير is not undone by the
   *  auto-advance that fills a single-batch chamber. */
  function pickBatch(option: BatchView) {
    setBatch(option)
    autoBatchFor.current = `${itemId ?? ''}:${chamberId ?? ''}`
  }

  function backToChambers() {
    setChamberId(null)
    setBatch(null)
    autoBatchFor.current = null
  }

  return {
    records,
    load,
    snapshotAt,
    attempt,
    setAttempt,
    destinations,
    itemId,
    setItemId,
    chamberId,
    setChamberId,
    batch,
    setBatch,
    chamberBatches,
    items,
    chambers,
    item,
    chamber,
    autoChamberFor,
    autoBatchFor,
    pickItem,
    pickBatch,
    backToChambers,
  }
}

export type DispatchStock = ReturnType<typeof useDispatchStock>
