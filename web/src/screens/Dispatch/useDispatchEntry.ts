/**
 * The line being written: which batch, how many cartons, and the draft it goes
 * into.
 *
 * The stepper and the chips write into the same field, so there is one quantity
 * on the screen and no second place for it to disagree with itself.
 */
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { markWork } from '../../idle-lock'
import { matchItems } from '../../permit-keys'
import {
  formatQty,
  parseQty,
  sanitiseQtyInput,
  STEP,
  type DraftLine,
} from './helpers'
import type { DispatchRefs } from './types'
import type { DispatchStock } from './useDispatchStock'

export function useDispatchEntry({ stock, refs }: { stock: DispatchStock; refs: DispatchRefs }) {
  const { t } = useTranslation()
  const [qtyText, setQtyText] = useState('')
  const qty = parseQty(qtyText)
  const [lines, setLines] = useState<DraftLine[]>([])
  // Lines typed and not yet sent are work the idle lock must wait for.
  useEffect(() => {
    markWork('dispatch', lines.length > 0)
    return () => markWork('dispatch', false)
  }, [lines.length])

  /* --- The keyboard entry row -------------------------------------------
     A clerk types thirty lines without the mouse, so the screen keeps one
     entry row: the item field, then the quantity, and Enter on a complete line
     writes it and comes back to the item field. The wizard steps the mouse
     uses are the same steps this row walks, so the two cannot disagree. */
  const [itemQuery, setItemQuery] = useState('')
  const [itemCursor, setItemCursor] = useState(0)
  const [lineCursor, setLineCursor] = useState(0)
  /* Which item on the chamber or batch step the keyboard is pointing at. Those
     steps are lists of buttons, and a clerk who never touches the mouse still
     has to answer them. */
  const [stepCursor, setStepCursor] = useState(0)
  /** A line that was started and not finished, named when he presses Ctrl+Enter. */
  const [incomplete, setIncomplete] = useState('')

  const { batch, chamber, itemId, setItemId, setChamberId, setBatch, autoChamberFor, autoBatchFor } = stock

  const available = batch?.availableQty ?? 0
  // A batch already on a line has that much spoken for, so the next line against
  // it starts from what is left.
  const alreadyOnBatch =
    batch === null ? 0 : lines.filter((line) => line.batchId === batch.batchId).reduce((sum, line) => sum + line.qty, 0)
  const batchRoom = Math.max(available - alreadyOnBatch, 0)
  const overBatch = batch !== null && qty > batchRoom
  const overChamber = chamber !== null && qty > chamber.qty
  const overBalance = overBatch || overChamber
  const lineTotal = lines.reduce((sum, line) => sum + line.qty, 0)
  const dispatchTotal = lineTotal + (batch === null ? 0 : qty)

  // The stepper and the chips write into the same field, so there is one quantity
  // on the screen and no second place for it to disagree with itself.
  function setQuantity(next: number) {
    const ceiling = chamber === null ? batchRoom : Math.min(batchRoom, chamber.qty)
    const clamped = Math.min(Math.max(next, 0), ceiling)
    setQtyText(clamped === 0 ? '' : formatQty(clamped))
  }

  function addLine() {
    if (batch === null || !canAddLine) return
    setLines((current) => [
      ...current,
      {
        batchId: batch.batchId,
        chamberId: stock.chamberId ?? undefined,
        chamberName: batch.chamberName,
        chamberNameEn: batch.chamberNameEn,
        qty,
        itemCode: batch.itemCode,
        itemName: batch.itemName,
        itemNameEn: batch.itemNameEn,
        expiryDate: batch.expiryDate,
        batch,
      },
    ])
    setQtyText('')
    setIncomplete('')
    // The batch and the quantity belong to the line just written; the item does
    // not, because the next line usually comes from the same product. The cursor
    // goes back to the item field on the same screen, so nothing flashes past.
    setItemId(null)
    setChamberId(null)
    setBatch(null)
    setItemQuery('')
    autoChamberFor.current = null
    autoBatchFor.current = null
    window.setTimeout(() => refs.item.current?.focus(), 0)
  }

  function removeLine(index: number) {
    setLines((current) => current.filter((_, position) => position !== index))
  }

  /** Drop the line being written and leave the draft's lines alone. */
  function clearEntry() {
    setItemId(null)
    setChamberId(null)
    setBatch(null)
    setQtyText('')
    setItemQuery('')
    setIncomplete('')
    autoChamberFor.current = null
    autoBatchFor.current = null
  }

  function backToItems() {
    // The lines already in the draft are not this button's business: changing the
    // item used to empty them, which lost a permit's lines without a word.
    clearEntry()
  }

  /** F2: put the line the cursor is on back into the entry row. */
  function editLine(index: number) {
    const line = lines[index]
    if (line === undefined) return
    setLines((current) => current.filter((_, position) => position !== index))
    if (line.batch !== undefined) {
      setItemId(line.batch.itemId)
      setChamberId(line.chamberId ?? null)
      setBatch(line.batch)
      setQtyText(formatQty(line.qty))
      refs.qty.current?.focus()
    }
    setIncomplete('')
  }

  const typed = itemQuery.trim().toLowerCase()
  const matches = useMemo(() => matchItems(stock.items, typed), [stock.items, typed])

  useEffect(() => {
    setItemCursor(0)
  }, [typed])

  useEffect(() => {
    if (itemId !== null && batch === null) {
      window.setTimeout(() => refs.stepScreen.current?.focus(), 0)
    }
  }, [itemId, stock.chamberId, batch, refs.stepScreen])

  useEffect(() => {
    // Only the cursor resets here. The refs are filled by the step's own render
    // and must not be cleared after it, or Enter has nothing to press.
    setStepCursor(0)
  }, [itemId, stock.chamberId])

  // The cursor starts in the item field whenever the entry row is empty, which
  // is where a clerk's hands already are when the screen opens.
  useEffect(() => {
    if (stock.load !== 'ready') return
    if (itemId === null) refs.item.current?.focus()
  }, [stock.load, itemId, lines.length, refs.item])

  useEffect(() => {
    if (stock.load !== 'ready') return
    if (itemId === null && lines.length > 0) refs.item.current?.focus()
  }, [stock.load, itemId, lines.length, refs.item])

  useEffect(() => {
    if (batch !== null) refs.qty.current?.focus()
    else if (itemId !== null) refs.item.current?.focus()
  }, [batch, itemId, refs.qty, refs.item])

  const canAddLine = batch !== null && qty > 0 && !overBalance

  return {
    qtyText,
    setQtyText,
    qty,
    lines,
    setLines,
    itemQuery,
    setItemQuery,
    itemCursor,
    setItemCursor,
    lineCursor,
    setLineCursor,
    stepCursor,
    setStepCursor,
    incomplete,
    setIncomplete,
    typed,
    matches,
    available,
    alreadyOnBatch,
    batchRoom,
    overBatch,
    overChamber,
    overBalance,
    lineTotal,
    dispatchTotal,
    canAddLine,
    setQuantity,
    addLine,
    removeLine,
    clearEntry,
    backToItems,
    editLine,
    sanitiseQtyInput,
    t,
  }
}

export type DispatchEntry = ReturnType<typeof useDispatchEntry>
