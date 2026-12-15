/**
 * The dispatch screen: the withdrawal, in the order the storekeeper thinks —
 * the item, the chamber he is walking to, the batch inside it, how many
 * cartons, and the permit and destination on the paper.
 *
 * Cold-room rules that shaped this file (plan section 4.10, and the note that
 * these are acceptance criteria and not styling suggestions):
 *  - every control is at least 64x64 px, because a glove is not a fingertip;
 *  - the permit number is the only thing typed: quantity is stepped with two big
 *    buttons and the destination is picked from a short list;
 *  - the tap budget is five taps from opening the app to a recorded dispatch
 *    (batch, quantity up, quantity up, permit field, submit);
 *  - contrast is 7:1 or better, because the chamber has glare and a fogged visor.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { normalizePermitNo } from '../permit-no'
import i18next from 'i18next'
import { decideKey, matchItems, missingLine, wrapCursor } from '../permit-keys'
import { readDispatchSnapshot, saveDispatchSnapshot, snapshotClock } from '../snapshot'
import { markWork } from '../idle-lock'
import { fetchBatchesFor, fetchBatchRecords, fetchDestinations, type BatchRecord, type BatchView, type DestinationRecord } from '../api'
import type { OutboxItem } from '../outbox'
import { newClientUuid } from '../outbox'
import { asShot, refusalText } from './shared'

/** Today in the phone's own calendar, as the date the permit carries. */
function localToday(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}
function formatDate(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-')
  if (!year || !month || !day) return iso
  // The two hyphens are neutral characters, so inside an Arabic line the bidi
  // algorithm is free to lay the three number groups out right to left and
  // "01-11-2026" comes back as "2026-11-01" - a different date to read. The
  // isolate marks pin the whole date to left-to-right, so it reads DD-MM-YYYY on
  // both languages. U+2066 starts an isolate, U+2069 ends it.
  return `\u2066${day}-${month}-${year}\u2069`
}

/**
 * Whole days from today to an expiry date, in the phone's own calendar.
 *
 * Counted from the date strings rather than from a timestamp, so a batch that
 * expires today reads 0 whatever the hour is.
 */
function daysTo(iso: string): number {
  const expiry = Date.parse(`${iso.slice(0, 10)}T00:00:00`)
  if (Number.isNaN(expiry)) return 0
  const today = new Date()
  const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  return Math.round((expiry - midnight) / 86_400_000)
}

/** What is left of a batch, in the same words the rest of the app uses. */
function leftLabel(t: (key: string, opts?: Record<string, unknown>) => string, iso: string): string {
  const days = daysTo(iso)
  if (days <= 0) return t('bandValue.expired')
  return t('dispatch.daysLeft', { count: days })
}

/** The same three tones the batches screen uses, so one band looks like one thing. */
function bandPill(band: string): string {
  if (band === 'expired' || band === 'red') return 'pill pill-off'
  if (band === 'yellow' || band === 'orange') return 'pill pill-queued'
  return 'pill pill-ok'
}

/** Whole hours since a timestamp, for the storekeeper's "waiting N hours" line. */
/** The plan's approval threshold; the server enforces the real one from settings. */
// Only a fallback: the real number is approval.cartonThreshold from settings,
// carried to the form on the session, so the pill and the server cannot disagree.
const CARTON_THRESHOLD = 25

/**
 * What the queue holds for a dispatch the screen just recorded. 'sent' means the
 * item left the queue because the server took it; nothing else is a success.
 */
type OutboxOutcome = 'sent' | 'queued' | 'failed' | 'conflict'

/** The last receiver name typed on this phone, so a repeat trip is not retyped. */
const RECEIVER_KEY = 'shaheen.receiver'
/** The destination picked last, so the next trip to the same customer is one tap. */
const DESTINATION_KEY = 'shaheen.destination'

/**
 * Cartons per tap. 20 is a compromise: the plan's tap budget is five taps from
 * the app opening to a recorded dispatch, and at 10 a 60-carton trip costs six.
 * The real step should be set from the per-trip counts the storekeepers record
 * in the first month.
 */
const STEP = 20
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩'
const SEPARATORS = ['٫', ',', '.']

function parseQty(text: string): number {
  const normalised = text.replace(/[٫,]/g, '.')
  const value = Number(normalised)
  if (!Number.isFinite(value) || value <= 0) return 0
  return Math.round(value * 1000) / 1000
}

function sanitiseQtyInput(raw: string): string {
  let out = ''
  let seenSeparator = false
  let decimals = 0
  for (const char of raw) {
    const arabicIndex = ARABIC_DIGITS.indexOf(char)
    const digit = arabicIndex >= 0 ? String(arabicIndex) : char
    if (digit >= '0' && digit <= '9') {
      if (seenSeparator) {
        if (decimals >= 3) continue
        decimals += 1
      }
      out += digit
    } else if (!seenSeparator && SEPARATORS.includes(char)) {
      seenSeparator = true
      out += char
    }
  }
  return out
}

function formatQty(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(3)))
}
type StockItem = {
  itemId: string
  itemCode: string
  itemName: string
  itemNameEn: string
  qty: number
  chambers: number
}

/**
 * One line of the dispatch being written: a batch, and how much of it leaves.
 * A dispatch that takes the same item from two chambers is two lines on one
 * permit, and one decision.
 */
type DraftLine = {
  batchId: string
  chamberName: string
  chamberNameEn: string
  qty: number
  /* What the grid shows on the row, and what F2 needs to put the line back in
     the entry row. Optional so a line built before this change still draws. */
  chamberId?: string
  itemCode?: string
  itemName?: string
  itemNameEn?: string
  expiryDate?: string
  /* The batch itself, so F2 can restore the row he is editing without asking
     the server for something the screen already has. */
  batch?: BatchView
}

type StockChamber = {
  warehouseId: string
  warehouseCode: string
  qty: number
  batches: number
  nearest: string | null
}

/**
 * The withdrawal, in the order the storekeeper thinks: the item, then the
 * chamber he is walking to, then the batch inside it.
 *
 * The chamber step exists because one item sits in several chambers and the
 * paper permit says where it comes from. Before this, the screen opened on a
 * flat list of batches with no chamber on them, so two rows of the same item
 * were indistinguishable until one was tapped.
 */
export function DispatchScreen({
  onSubmit,
  onOpenOutbox,
  cartonThreshold,
  initialItemId = null,
  onInitialConsumed,
}: {
  /**
   * Queues the dispatch and, when there is a network, sends it before answering.
   * The answer is what the queue holds afterwards, so the button can never claim
   * a dispatch that the server refused.
   */
  onSubmit: (payload: Record<string, unknown>) => Promise<{ status: OutboxOutcome; item: OutboxItem | null }>
  onOpenOutbox: () => void
  cartonThreshold: number
  /** The صنف a barcode resolved to, chosen before the screen opened. */
  initialItemId?: string | null
  onInitialConsumed?: () => void
}) {
  const { t, i18n } = useTranslation()
  const arabic = i18n.language === 'ar'
  const [records, setRecords] = useState<BatchRecord[]>([])
  const [load, setLoad] = useState<'loading' | 'ready' | 'error'>('loading')
  /** When the numbers on screen were read, when they came from the saved copy
   *  rather than the network. Null means they are live. */
  const [snapshotAt, setSnapshotAt] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [itemId, setItemId] = useState<string | null>(null)
  const [chamberId, setChamberId] = useState<string | null>(null)
  const [batch, setBatch] = useState<BatchView | null>(null)
  const [chamberBatches, setChamberBatches] = useState<BatchView[]>([])
  const [qtyText, setQtyText] = useState('')
  const qty = parseQty(qtyText)
  const [lines, setLines] = useState<DraftLine[]>([])
  // Lines typed and not yet sent are work the idle lock must wait for.
  useEffect(() => {
    markWork('dispatch', lines.length > 0)
    return () => markWork('dispatch', false)
  }, [lines.length])
  const [permit, setPermit] = useState('')
  // The header of a dispatch is the destination and the receiver. The receiver
  // is a person, so it stays a name he types; the destination is a place, so it
  // is picked from the admin's list and sent as an id, which is what lets the
  // report say how much went to one customer. Both are remembered on the device,
  // so a repeat trip is not retyped.
  const [receiver, setReceiver] = useState(() => window.localStorage.getItem(RECEIVER_KEY) ?? '')
  const [destinations, setDestinations] = useState<DestinationRecord[]>([])
  const [destinationId, setDestinationId] = useState(() => window.localStorage.getItem(DESTINATION_KEY) ?? '')
  const [saved, setSaved] = useState<'none' | 'queued' | 'sent' | 'failed'>('none')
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
  const stepRefs = useRef<Array<HTMLButtonElement | null>>([])
  /* The chamber and batch steps are plain lists, so the screen itself takes the
     focus when one of them is showing: without that, a key pressed there has no
     element inside the screen to bubble through and the arrows do nothing. */
  const stepScreenRef = useRef<HTMLDivElement | null>(null)
  /** A line that was started and not finished, named when he presses Ctrl+Enter. */
  const [incomplete, setIncomplete] = useState('')
  /* The two auto-advances (one chamber, one batch) are a convenience for the
     first pass, and they must never fight the person: each fires once per
     arrival at its step, and the تغيير buttons re-arm it. Without the guard,
     تغيير set the batch to null and the effect picked the only batch straight
     back, so the button looked dead (owner, 2026-12-14). */
  const autoChamberFor = useRef<string | null>(null)
  const autoBatchFor = useRef<string | null>(null)
  const itemRef = useRef<HTMLInputElement | null>(null)
  const qtyRef = useRef<HTMLInputElement | null>(null)
  const destinationRef = useRef<HTMLSelectElement | null>(null)
  /** Why the server refused, in Arabic, when it did. */
  const [failure, setFailure] = useState('')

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
  // The threshold is on what leaves the warehouse, so it reads the permit's total,
  // not the line in front of him.
  const needsApproval = dispatchTotal > cartonThreshold
  const canAddLine = batch !== null && qty > 0 && !overBalance
  const canSubmit = (lines.length > 0 || (batch !== null && qty > 0)) && permit.trim().length >= 3 && !overBalance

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
        chamberId: chamberId ?? undefined,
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
    window.setTimeout(() => itemRef.current?.focus(), 0)
  }

  function removeLine(index: number) {
    setLines((current) => current.filter((_, position) => position !== index))
  }

  async function submit() {
    if (!canSubmit) return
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
    const outcome = await onSubmit({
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
      clientUuid: newClientUuid(),
    })
    // Nothing is cleared until the answer is in. The fields used to be emptied
    // here, before the outcome was known, so a conflict or a refusal left him
    // with an empty form and a permit number he had to retype (owner, 2026-12-14).
    if (outcome.status === 'conflict') {
      setSaved('none')
      return
    }
    if (outcome.status === 'sent' || outcome.status === 'queued') {
      if (name !== '') window.localStorage.setItem(RECEIVER_KEY, name)
      if (destinationId !== '') window.localStorage.setItem(DESTINATION_KEY, destinationId)
      setLines([])
      setQtyText('')
      setPermit('')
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
    setFailure(outcome.item === null ? t('err.generic') : refusalText(outcome.item, t))
    setSaved('failed')
  }

  function backToItems() {
    // The lines already in the draft are not this button's business: changing the
    // item used to empty them, which lost a permit's lines without a word.
    clearEntry()
  }

  function backToChambers() {
    setChamberId(null)
    setBatch(null)
    setQtyText('')
    autoBatchFor.current = null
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

  /* --- The entry row's keyboard model -------------------------------------
     Item field: type a code or the first letters of a name, arrow keys move,
     Enter picks. Quantity: Enter on a complete line writes it and comes back
     to the item field. F2 edits the line the cursor is on, Delete removes it,
     Ctrl+Enter saves, Ctrl+H reaches the header, Esc comes back to the lines.
     None of it is required: every control here still answers a click. */
  const typed = itemQuery.trim().toLowerCase()
  const matches = useMemo(() => matchItems(items, typed), [items, typed])

  useEffect(() => {
    setItemCursor(0)
  }, [typed])

  useEffect(() => {
    if (itemId !== null && batch === null) {
      window.setTimeout(() => stepScreenRef.current?.focus(), 0)
    }
  }, [itemId, chamberId, batch])

  useEffect(() => {
    // Only the cursor resets here. The refs are filled by the step's own render
    // and must not be cleared after it, or Enter has nothing to press.
    setStepCursor(0)
  }, [itemId, chamberId])

  // The cursor starts in the item field whenever the entry row is empty, which
  // is where a clerk's hands already are when the screen opens.
  useEffect(() => {
    if (load !== 'ready') return
    if (itemId === null) itemRef.current?.focus()
  }, [load, itemId, lines.length])

  useEffect(() => {
    if (load !== 'ready') return
    if (itemId === null && lines.length > 0) itemRef.current?.focus()
  }, [load, itemId, lines.length])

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

  useEffect(() => {
    if (batch !== null) qtyRef.current?.focus()
    else if (itemId !== null) itemRef.current?.focus()
  }, [batch, itemId])

  /** A batch chosen by hand is a settled step, so تغيير is not undone by the
   *  auto-advance that fills a single-batch chamber. */
  function pickBatch(option: BatchView) {
    setBatch(option)
    autoBatchFor.current = `${itemId ?? ''}:${chamberId ?? ''}`
  }

  function pickItem(option: StockItem) {
    setItemId(option.itemId)
    setChamberId(null)
    setBatch(null)
    setQtyText('')
    setItemQuery('')
    // A new item is a new pass through the steps, so both auto-advances arm again.
    autoChamberFor.current = null
    autoBatchFor.current = null
  }

  /** Why Ctrl+Enter cannot save yet, in the clerk's words; '' when it can. */
  function missingPiece(): string {
    const why = missingLine({ hasBatch: batch !== null, qty, qtyTyped: qtyText.trim() !== '', over: overBalance })
    if (why === 'over') return t('dispatch.incompleteOver')
    if (why === 'qty') return t('dispatch.incompleteQty')
    if (why === 'item') return t('dispatch.incompleteItem')
    if (permit.trim().length < 3) return t('dispatch.incompletePermit')
    return ''
  }

  function saveByKeyboard() {
    const missing = missingPiece()
    if (missing !== '') {
      setIncomplete(missing)
      return
    }
    setIncomplete('')
    void submit()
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
      qtyRef.current?.focus()
    }
    setIncomplete('')
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement
    const live =
      itemId !== null && batch === null
        ? stepRefs.current.filter(
            (element): element is HTMLButtonElement => element !== null && element !== undefined && element.isConnected,
          )
        : []
    const action = decideKey({
      key: event.key,
      ctrl: event.ctrlKey,
      shift: event.shiftKey,
      inText: target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA',
      onItemField: target === itemRef.current,
      itemBoxEmpty: itemQuery.trim() === '',
      lineCount: lines.length,
      stepRows: live.length,
    })
    if (action === 'none') return
    event.preventDefault()
    switch (action) {
      case 'save':
        saveByKeyboard()
        return
      case 'header':
        destinationRef.current?.focus()
        return
      case 'toItemField':
        itemRef.current?.focus()
        return
      case 'editLine':
        editLine(lineCursor)
        return
      case 'removeLine': {
        const index = Math.min(lineCursor, lines.length - 1)
        removeLine(index)
        setLineCursor(Math.max(0, index - 1))
        return
      }
      case 'stepNext':
        setStepCursor((current) => wrapCursor(current, live.length, 1))
        return
      case 'stepPrev':
        setStepCursor((current) => wrapCursor(current, live.length, -1))
        return
      case 'stepChoose':
        live[Math.min(stepCursor, live.length - 1)]?.click()
        return
      case 'lineNext':
        setLineCursor((current) => Math.min(current + 1, lines.length - 1))
        return
      case 'linePrev':
        setLineCursor((current) => Math.max(current - 1, 0))
        return
    }
  }

  if (load !== 'ready' || records.length === 0) {
    return (
      <div className="screen screen-dispatch">
        <h1>{t('dispatch.title')}</h1>

        {load === 'loading' && (
          <>
            <p className="muted">{t('dispatch.loading')}</p>
            <div className="list" aria-hidden="true">
              <div className="skeleton" />
              <div className="skeleton" />
              <div className="skeleton" />
            </div>
          </>
        )}

        {snapshotAt !== null && (
          /* The numbers are the last read, not now. He has to be able to see that
             before he dispatches against them. */
          <div className="notice" role="status">
            {t('dispatch.snapshot', { time: snapshotClock(snapshotAt) })}
          </div>
        )}

        {load === 'error' && (
          <div className="error-state">
            <div className="error-title">{t('dispatch.errorTitle')}</div>
            <p>{t('dispatch.errorBody')}</p>
            <p>{t('dispatch.noSnapshot')}</p>
            <button type="button" className="tap tap-secondary" onClick={() => setAttempt((n) => n + 1)}>
              {t('dispatch.retry')}
            </button>
          </div>
        )}

        {load === 'ready' && (
          <div className="empty">
            <div className="empty-title">{t('dispatch.none')}</div>
            <p>{t('dispatch.noneHint')}</p>
          </div>
        )}
      </div>
    )
  }

  /* The item field: the cursor opens here, a code or the first letters of a name
     narrows the list, the arrow keys move through it and Enter picks. It is drawn
     on the item step and again on the form step, so a clerk who has just written
     a line does not have to leave the screen to start the next one. */
  const itemField = (showAll: boolean) => (
    <>
      <input
        id="dispatch-item-field"
        ref={itemRef}
        className="tap tap-input dispatch-item-input"
        type="text"
        autoComplete="off"
        dir="auto"
        placeholder={t('dispatch.itemPlaceholder')}
        aria-label={t('dispatch.itemPlaceholder')}
        aria-expanded={matches.length > 0}
        aria-controls="dispatch-item-matches"
        value={itemQuery}
        onChange={(event) => setItemQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && matches.length > 0) {
            event.preventDefault()
            setItemCursor((current) => (current + 1) % matches.length)
            return
          }
          if (event.key === 'ArrowUp' && matches.length > 0) {
            event.preventDefault()
            setItemCursor((current) => (current - 1 + matches.length) % matches.length)
            return
          }
          if (event.key === 'Enter' && matches.length > 0) {
            event.preventDefault()
            const option = matches[Math.min(itemCursor, matches.length - 1)]
            if (option !== undefined) pickItem(option)
          }
        }}
      />
      {matches.length > 0 && (
        <ul className="list dispatch-matches" id="dispatch-item-matches" role="listbox">
          {matches.map((option, index) => (
            <li key={option.itemId} role="option" aria-selected={index === itemCursor}>
              <button
                type="button"
                className={
                  index === itemCursor
                    ? 'tap tap-secondary batch-row dispatch-match is-current'
                    : 'tap tap-secondary batch-row dispatch-match'
                }
                onClick={() => pickItem(option)}
              >
                <span className="batch-name">{arabic ? option.itemName : option.itemNameEn}</span>
                <span className="batch-meta">
                  <span dir="ltr">{option.itemCode}</span> · {t('dispatch.chambersCount', { count: option.chambers })}
                </span>
                <span className="batch-qty">
                  {formatQty(option.qty)} {t('dispatch.cartons')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {typed !== '' && matches.length === 0 && <p className="muted">{t('search.nothing')}</p>}
      {showAll && typed === '' && (
        <ul className="list">
          {items.map((option) => (
            <li key={option.itemId}>
              <button type="button" className="tap tap-secondary batch-row" onClick={() => pickItem(option)}>
                <span className="batch-name">{arabic ? option.itemName : option.itemNameEn}</span>
                <span className="batch-meta">
                  <span dir="ltr">{option.itemCode}</span> · {t('dispatch.chambersCount', { count: option.chambers })}
                </span>
                <span className="batch-qty">
                  {formatQty(option.qty)} {t('dispatch.cartons')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )

  /* The numbers on this screen are the last read, not now: he has to see that
     before he dispatches against them (owner, 2026-12-12). */
  const snapshotNote =
    snapshotAt === null ? null : (
      <div className="notice" role="status">
        {t('dispatch.snapshot', { time: snapshotClock(snapshotAt) })}
      </div>
    )

  if (itemId === null && lines.length === 0) {
    return (
      <div className="screen screen-dispatch" onKeyDown={onKeyDown}>
        <h1>{t('dispatch.title')}</h1>
        {snapshotNote}
        <p className="muted">{t('dispatch.chooseItem')}</p>
        {itemField(true)}
      </div>
    )
  }

  if (itemId !== null && chamberId === null && batch === null) {
    return (
      <div className="screen screen-dispatch" ref={stepScreenRef} tabIndex={-1} onKeyDown={onKeyDown}>
        <h1>{t('dispatch.title')}</h1>
        <div className="row-between batch-head">
          <div className="value-lg">{item === null ? '' : arabic ? item.itemName : item.itemNameEn}</div>
          <button type="button" className="tap tap-secondary tap-small" onClick={backToItems}>
            {t('dispatch.changeItem')}
          </button>
        </div>
        {chambers.length === 0 ? (
          <div className="empty">
            <div className="empty-title">{t('dispatch.none')}</div>
            <p>{t('dispatch.noneHint')}</p>
          </div>
        ) : (
          <>
            <p className="muted">{t('dispatch.chooseChamber')}</p>
            <ul className="list">
              {chambers.map((option, index) => (
                <li key={option.warehouseId}>
                  <button
                    type="button"
                    ref={(element) => {
                      stepRefs.current[index] = element
                    }}
                    className={
                      index === stepCursor
                        ? 'tap tap-secondary batch-row dispatch-match is-current'
                        : 'tap tap-secondary batch-row dispatch-match'
                    }
                    onClick={() => {
                      setChamberId(option.warehouseId)
                      setBatch(null)
                      // A chamber he chose himself may auto-advance once more.
                      autoBatchFor.current = null
                    }}
                  >
                    <span className="batch-name">
                      {t('dispatch.chamber')} <span dir="ltr">{option.warehouseCode}</span>
                    </span>
                    <span className="batch-meta">
                      {t('dispatch.batchesCount', { count: option.batches })}
                      {option.nearest === null ? null : (
                        <>
                          {' · '}
                          {t('dispatch.expires')} <span className="stamp">{formatDate(option.nearest)}</span>
                        </>
                      )}
                    </span>
                    <span className="batch-qty">
                      {formatQty(option.qty)} {t('dispatch.cartons')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    )
  }

  if (itemId !== null && batch === null) {
    return (
      <div className="screen screen-dispatch" ref={stepScreenRef} tabIndex={-1} onKeyDown={onKeyDown}>
        <h1>{t('dispatch.title')}</h1>
        <div className="row-between batch-head">
          <div className="value-lg">
            {t('dispatch.chamber')} <span dir="ltr">{chamber?.warehouseCode ?? ''}</span>
          </div>
          <button type="button" className="tap tap-secondary tap-small" onClick={backToChambers}>
            {t('dispatch.changeChamber')}
          </button>
        </div>
        <p className="muted">{t('dispatch.chooseBatch')}</p>
        <ul className="list">
          {chamberBatches.map((option, index) => (
            <li key={option.batchId}>
              <button
                type="button"
                ref={(element) => {
                  stepRefs.current[index] = element
                }}
                className={
                  index === stepCursor
                    ? 'tap tap-secondary batch-row dispatch-match is-current'
                    : 'tap tap-secondary batch-row dispatch-match'
                }
                onClick={() => pickBatch(option)}
              >
                <span className="batch-name">
                  {t('dispatch.produced')} <span className="stamp">{formatDate(option.productionDate)}</span>
                </span>
                <span className="batch-meta">
                  {t('dispatch.expires')} <span className="stamp">{formatDate(option.expiryDate)}</span>{' '}
                  <span className="nowrap">{leftLabel(t, option.expiryDate)}</span>
                </span>
                <span className={bandPill(option.band ?? 'ok')}>{t(`bandValue.${option.band ?? 'ok'}`, { defaultValue: option.band ?? 'ok' })}</span>
                <span className="batch-qty">
                  {formatQty(option.availableQty)} {t('dispatch.cartons')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    )
  }

  return (
    <div className="screen screen-dispatch" onKeyDown={onKeyDown}>
      <h1>{t('dispatch.title')}</h1>

      {/* A line started and not finished is named here, in the words of the
          thing that is missing, instead of being saved or quietly dropped. */}
      {incomplete !== '' && (
        <div className="pill pill-off dispatch-incomplete" role="alert">
          {incomplete}
        </div>
      )}

      <div className="card dispatch-entry">
        <label className="label" htmlFor="dispatch-item-field">
          {t('dispatch.nextLine')}
        </label>
        {itemField(false)}
      </div>

      {batch !== null && (
        <div className="card">
        {/* One compact block: the item, where it is, its two dates and what is
            left. Three separate rows here pushed the quantity block under the
            footer on a 640-tall phone, which is a real Android size. */}
        <div className="batch-head">
          <div className="batch-head-main">
            <div className="value-lg">{arabic ? batch.itemName : batch.itemNameEn}</div>
          </div>
          {/* The two things he can do to this line, beside the name they act on. */}
          <div className="batch-head-actions">
            <button type="button" className="tap tap-secondary tap-small" onClick={() => setBatch(null)}>
              {t('dispatch.changeBatch')}
            </button>
            <button type="button" className="tap tap-secondary tap-small" onClick={clearEntry}>
              {t('dispatch.remove')}
            </button>
          </div>
        </div>
        <div className="meta-line muted">
          <span>
            {t('dispatch.chamber')} {arabic ? batch.chamberName : batch.chamberNameEn}
          </span>
          <span>
            {t('dispatch.produced')} <span className="stamp">{formatDate(batch.productionDate)}</span>
          </span>
          <span>
            {t('dispatch.expires')} <span className="stamp">{formatDate(batch.expiryDate)}</span>{' '}
            <span className="nowrap">{leftLabel(t, batch.expiryDate)}</span>
          </span>
          {/* The chamber total is a fact about the chamber, so it belongs on this
              line and not as a second big figure over the quantity box: two
              figures read as one limit, and the bigger one was the chamber's. */}
          {chamber !== null && (
            <span>{t('dispatch.chamberTotal', { qty: formatQty(chamber.qty) })}</span>
          )}
          <span className={bandPill(batch.band ?? 'ok')}>
            {t(`bandValue.${batch.band ?? 'ok'}`, { defaultValue: batch.band ?? 'ok' })}
          </span>
        </div>
        <div className="row-between">
          <span className="label">{t('dispatch.available')}</span>
          <span className="value-lg">{formatQty(batch.availableQty)}</span>
        </div>
        </div>
      )}

      {lines.length > 0 && (
        <div className="card">
          <div className="row-between">
            <span className="label">{t('dispatch.lines')}</span>
            <span className="value-lg">{formatQty(lineTotal)}</span>
          </div>
          <div className="lines-grid" role="table" aria-label={t('dispatch.lines')}>
            <div className="lines-row lines-head" role="row">
              <span role="columnheader">{t('dispatch.colLine')}</span>
              <span role="columnheader">{t('dispatch.colCode')}</span>
              <span role="columnheader">{t('dispatch.colItem')}</span>
              <span role="columnheader">{t('dispatch.chamber')}</span>
              <span role="columnheader">{t('dispatch.colExpiry')}</span>
              <span role="columnheader">{t('dispatch.cartons')}</span>
              <span role="columnheader" aria-label={t('dispatch.remove')} />
            </div>
            {lines.map((line, index) => (
              <div
                key={`${line.batchId}-${index}`}
                role="row"
                tabIndex={-1}
                aria-current={index === lineCursor ? 'true' : undefined}
                className={index === lineCursor ? 'lines-row is-current' : 'lines-row'}
                onClick={() => setLineCursor(index)}
              >
                <span className="line-num" role="cell">
                  <span dir="ltr">{index + 1}</span>
                </span>
                <span className="line-code" role="cell" dir="ltr">
                  {line.itemCode ?? ''}
                </span>
                <span className="line-item" role="cell">
                  {arabic ? line.itemName ?? '' : line.itemNameEn ?? ''}
                </span>
                <span role="cell">{arabic ? line.chamberName : line.chamberNameEn}</span>
                <span className="stamp" role="cell">
                  {line.expiryDate === undefined ? '' : formatDate(line.expiryDate)}
                </span>
                <span className="line-qty" role="cell">
                  {formatQty(line.qty)}
                </span>
                <button
                  type="button"
                  className="tap tap-secondary tap-small"
                  aria-label={t('dispatch.remove')}
                  onClick={(event) => {
                    event.stopPropagation()
                    removeLine(index)
                    setLineCursor((current) => (current >= index ? Math.max(0, current - 1) : current))
                  }}
                >
                  {t('dispatch.remove')}
                </button>
              </div>
            ))}
          </div>
          <p className="muted">{t('dispatch.lineHint')}</p>
        </div>
      )}

      {batch !== null && (
      <div className="card">
        {/* One quantity, one place to put it: the figure in the middle of the
            stepper is the field. The quick steps sit under it, and the sentence
            under them says what will happen to this line when it is recorded. */}
        <div className="qty-head">
          <span className="label">{t('dispatch.cartons')}</span>
          <span className="inline-note">{t('dispatch.ofBatch', { qty: formatQty(batchRoom) })}</span>
        </div>
        {overChamber && chamber !== null && (
          <div className="pill pill-off">{t('dispatch.overChamber', { qty: formatQty(chamber.qty) })}</div>
        )}
        {overBatch && !overChamber && <div className="pill pill-off">{t('dispatch.over')}</div>}
        <div className="qty-row">
          <div className="stepper">
            <button
              type="button"
              className="tap tap-stepper"
              aria-label={t('dispatch.less')}
              onClick={() => setQuantity(qty - STEP)}
            >
              −
            </button>
            <input
              ref={qtyRef}
              className="qty qty-input"
              type="text"
              dir="ltr"
              inputMode="decimal"
              autoComplete="off"
              value={qtyText}
              placeholder="0"
              aria-label={t('dispatch.cartons')}
              onChange={(event) => setQtyText(sanitiseQtyInput(event.target.value))}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return
                event.preventDefault()
                if (canAddLine) addLine()
                else setIncomplete(overBalance && qty > 0 ? t('dispatch.incompleteOver') : t('dispatch.incompleteQty'))
              }}
            />
            <button
              type="button"
              className="tap tap-stepper"
              aria-label={t('dispatch.more')}
              onClick={() => setQuantity(qty + STEP)}
            >
              +
            </button>
          </div>
          <div className="chips qty-chips">
            <button type="button" className="tap tap-chip" onClick={() => setQuantity(qty + 1)}>
              +1
            </button>
            <button type="button" className="tap tap-chip" onClick={() => setQuantity(qty + 10)}>
              +10
            </button>
            <button type="button" className="tap tap-chip" onClick={() => setQuantity(qty + 0.5)}>
              {t('dispatch.half')}
            </button>
          </div>
        </div>
        <p className={needsApproval ? 'qty-note qty-note-warn' : 'qty-note'}>
          {needsApproval ? t('dispatch.approval') : t('dispatch.auto')}
        </p>
      </div>
      )}

      <button type="button" className="tap tap-secondary" disabled={!canAddLine} onClick={addLine}>
        {t('dispatch.addLine')}
      </button>

      {lines.length > 0 && (
        <div className="card">
          <div className="row-between">
            <span className="label">{t('dispatch.total')}</span>
            <span className="value-lg">{formatQty(dispatchTotal)}</span>
          </div>
        </div>
      )}

      <label className="card">
        <span className="label">{t('dispatch.destination')}</span>
        <select
          ref={destinationRef}
          className="tap tap-input"
          value={destinationId}
          onChange={(event) => setDestinationId(event.target.value)}
        >
          <option value="">{t('dispatch.destinationNone')}</option>
          {destinations.map((destination) => (
            <option key={destination.id} value={destination.id}>
              {arabic ? destination.nameAr : (destination.nameEn ?? destination.nameAr)}
            </option>
          ))}
        </select>
      </label>

      <label className="card">
        <span className="label">{t('dispatch.receiver')}</span>
        <input
          className="tap tap-input"
          inputMode="text"
          autoComplete="off"
          placeholder={t('dispatch.receiverHint')}
          value={receiver}
          onChange={(event) => setReceiver(event.target.value)}
        />
      </label>

      <label className="card">
        <span className="label">{t('dispatch.permit')}</span>
        <input
          className="tap tap-input"
          inputMode="text"
          autoComplete="off"
          placeholder={t('dispatch.permitHint')}
          value={permit}
          onChange={(event) => setPermit(event.target.value)}
        />
      </label>

      {/* The form is taller than a phone screen, so the primary action lives in a
          bar pinned above the tab bar: always in reach of a gloved thumb, and the
          cards scroll underneath it. */}
      <div className="actionbar">
        {saved === 'queued' && <p className="pill pill-queued">{t('dispatch.queuedOffline')}</p>}
        {saved === 'failed' && (
          <div className="pill pill-off dispatch-failed" role="alert">
            <span>
              {t('dispatch.notRecorded')}
              {failure !== '' ? ` · ${failure}` : ''}
            </span>
            <button type="button" className="link-btn" onClick={onOpenOutbox}>
              {t('dispatch.openOutbox')}
            </button>
          </div>
        )}
        <button
          type="button"
          className={saved === 'sent' ? 'tap tap-primary submit-sticky is-done' : 'tap tap-primary submit-sticky'}
          disabled={!canSubmit}
          onClick={() => void submit()}
        >
          {saved === 'sent' ? `\u2713 ${t('dispatch.recorded')}` : t('dispatch.submit')}
        </button>
      </div>
    </div>
  )
}
