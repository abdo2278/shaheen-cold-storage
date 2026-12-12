/**
 * The phone app's three screens (plan section 8): dispatch, outbox, approvals,
 * plus the conflict screen that a rejected offline dispatch lands on.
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
/** Today in the phone's own calendar, as the date the permit carries. */
function localToday(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

import { LangToggle } from './LangToggle'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { decideKey, matchItems, missingLine, wrapCursor } from './permit-keys'
import { createOutbox, newClientUuid, openIdbStore, type OutboxItem } from './outbox'
import { readDispatchSnapshot, saveDispatchSnapshot, snapshotClock } from './snapshot'
import {
  decide,
  fetchBatches,
  fetchBatchRecords,
  fetchBatchesFor,
  fetchDestinations,
  type DestinationRecord,
  type BatchRecord,
  fetchPendingApprovals,
  getAccessToken,
  isMock,
  logout,
  me,
  refreshSession,
  sendSubmission,
  type BatchView,
  type Me,
  type PendingApproval,
  PasswordChangeRequired,
} from './api'
import { demoConflict, demoOutbox } from './demo'
import { AdminAudit, AdminQueue } from './Admin'
import { AdminReports } from './Reports'
import { useCompanyLogo } from './use-logo'
import { Destinations } from './Destinations'
import { Viewer } from './Viewer'
import { Counts } from './Counts'
import { Backups } from './Backups'
import { Overview } from './Overview'
import { Settings } from './Settings'
import { Users } from './Users'
import { Login } from './Login'
import { ChangePassword } from './ChangePassword'
import { AccountPassword } from './AccountPassword'
import { IdleLock } from './IdleLock'
import { markWork } from './idle-lock'
import { Bell } from './Bell'
import { Search } from './Search'
import { Scan } from './Scan'
import { Chambers } from './Chambers'
import { ItemDetail } from './ItemDetail'
import { Items } from './Items'
import { Permits } from './Permits'
import { Batches } from './Batches'
import { Import } from './Import'
import { Movements } from './Movements'

/**
 * Two skins of one design language, not two designs: the same layout, spacing and
 * type, with a light and a dark set of colours. The choice is remembered on the
 * device, and the app opens light unless the system asks for dark, so it looks the
 * same every morning until someone flips the switch in the header.
 */
type Skin = 'light' | 'dark'

const SKIN_KEY = 'shaheen.skin'

function useSkin(): [Skin, () => void] {
  const [skin, setSkin] = useState<Skin>(() => {
    const saved = window.localStorage.getItem(SKIN_KEY)
    if (saved === 'dark' || saved === 'light') return saved
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  })

  useEffect(() => {
    document.documentElement.dataset.skin = skin
    window.localStorage.setItem(SKIN_KEY, skin)
  }, [skin])

  return [skin, () => setSkin((current) => (current === 'dark' ? 'light' : 'dark'))]
}

type Tab =
  | 'dispatch'
  | 'outbox'
  | 'approvals'
  | 'overview'
  | 'queue'
  | 'reports'
  | 'audit'
  | 'viewer'
  | 'chambers'
  | 'items'
  // One item opened from the list, a search hit or the chamber screen.
  // Not in the nav: it is a page you arrive at, not a place to stand.
  | 'item'
  | 'permits'
  | 'batches'
  | 'import'
  | 'movements'
  | 'users'
  | 'counts'
  | 'backups'
  | 'settings'
  | 'destinations'
  // Your own password: a page you arrive at from the foot of the screen, not a nav place.
  | 'account'

/**
 * Which screens the desk nav offers, and the capability each one needs. The
 * matrix in src/lib/capabilities.ts is the authority; this list only decides
 * what to draw, and a screen the server would refuse is never drawn.
 */
const DESK_TABS: Array<{ id: Tab; capability: string }> = [
  // The dispatch screen is the storekeeper's own screen, so it is a desk tab as
  // well as a phone tab: without it nothing in the top row is current while he
  // is standing on it, and a newcomer cannot tell which screen he is on.
  { id: 'dispatch', capability: 'submission.create' },
  // The queue is next because it is the one screen that says whether what he
  // recorded actually reached the ledger. It used to exist only in the phone tab
  // bar, so at desk width a refused dispatch had no screen at all.
  { id: 'outbox', capability: 'submission.create' },
  { id: 'overview', capability: 'masterdata.read' },
  { id: 'queue', capability: 'approval.decide' },
  { id: 'reports', capability: 'masterdata.read' },
  { id: 'viewer', capability: 'masterdata.read' },
  { id: 'chambers', capability: 'masterdata.read' },
  { id: 'items', capability: 'masterdata.read' },
  { id: 'permits', capability: 'masterdata.read' },
  { id: 'batches', capability: 'masterdata.read' },
  { id: 'import', capability: 'import.run' },
  { id: 'movements', capability: 'movement.create' },
  { id: 'audit', capability: 'audit.read' },
  { id: 'users', capability: 'users.read' },
  { id: 'counts', capability: 'count.post' },
  { id: 'backups', capability: 'backup.read' },
  { id: 'settings', capability: 'settings.read' },
  // الوجهات: the list the dispatch forms pick from. It is the admin's screen
  // because he is the one who keeps the list, and `destination.manage` is his
  // alone in the matrix; a storekeeper still reads the list on the form itself.
  { id: 'destinations', capability: 'destination.manage' },
]

/**
 * The desk bar in one row.
 *
 * Seventeen tabs wrapped onto two rows, and a tab that moved to the second row
 * was a tab he stopped seeing. The screens that are opened every day stay where
 * they were - صرف, الانتظار, نظرة عامة, قائمة الموافقات - and the rest sit under
 * four menus. A menu is only drawn when it still holds a screen this role may
 * open, so grouping can never hand anyone a screen the matrix refuses, and a
 * storekeeper's bar is the same set of screens it was before, one row shorter.
 */
const NAV_GROUPS: Array<{ id: string; label: string; tabs: Tab[] }> = [
  {
    id: 'stock',
    label: 'navGroup.stock',
    tabs: ['viewer', 'chambers', 'items', 'batches', 'counts'],
  },
  {
    id: 'movement',
    label: 'navGroup.movement',
    tabs: ['permits', 'movements', 'import', 'destinations'],
  },
  { id: 'reports', label: 'navGroup.reports', tabs: ['reports', 'audit'] },
  { id: 'admin', label: 'navGroup.admin', tabs: ['users', 'backups', 'settings'] },
]

/** The screens that keep their own tab, in the order they appear. */
const DIRECT_TABS: Tab[] = ['dispatch', 'outbox', 'overview', 'queue']

const PHONE_TABS: Array<{ id: Tab; capability: string }> = [
  { id: 'dispatch', capability: 'submission.create' },
  { id: 'outbox', capability: 'submission.create' },
  { id: 'approvals', capability: 'approval.decide' },
  { id: 'reports', capability: 'masterdata.read' },
]

/** The desk layout is the wide one; the phone layout is everything narrower. */
function useIsDesk(): boolean {
  const [desk, setDesk] = useState(() => window.matchMedia('(min-width: 900px)').matches)
  useEffect(() => {
    const query = window.matchMedia('(min-width: 900px)')
    const update = () => setDesk(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return desk
}

/**
 * A date as DD-MM-YYYY, built from the ISO string rather than left to the bidi
 * algorithm. In a right-to-left row an ISO date renders reversed, which happens
 * to read correctly today but depends on the phone's rendering, not on the code.
 * A storekeeper reading a batch row must see the same characters on every phone.
 */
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
function hoursSince(iso: string): number {
  const then = Date.parse(iso)
  if (Number.isNaN(then)) return 0
  return Math.max(0, Math.round((Date.now() - then) / 3_600_000))
}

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

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [])
  return online
}

function useOutbox() {
  const outboxRef = useRef<ReturnType<typeof createOutbox> | null>(null)
  const [items, setItems] = useState<OutboxItem[]>([])
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let cancelled = false
    void openIdbStore().then((store) => {
      if (cancelled) return
      outboxRef.current = createOutbox(store)
      setReady(true)
      void outboxRef.current.list().then(setItems)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const refresh = useCallback(async () => {
    if (!outboxRef.current) return
    setItems(await outboxRef.current.list())
  }, [])

  const enqueue = useCallback(
    async (payload: Record<string, unknown>) => {
      if (!outboxRef.current) return null
      const item = await outboxRef.current.enqueue(payload)
      await refresh()
      return item
    },
    [refresh],
  )

  const flush = useCallback(async () => {
    if (!outboxRef.current) return
    await outboxRef.current.flush(sendSubmission)
    await refresh()
  }, [refresh])

  const drop = useCallback(
    async (clientUuid: string) => {
      if (!outboxRef.current) return
      await outboxRef.current.store.delete(clientUuid)
      await refresh()
    },
    [refresh],
  )

  /**
   * Record one dispatch and, when there is a network, send it before answering.
   *
   * The answer is what the queue holds afterwards, not what was hoped for: the
   * screen is allowed to say "تم التسجيل" only when the item is gone because the
   * server took it. Without this, a refused dispatch cleared the form and showed
   * a tick while nothing had reached the ledger (2026-12-10).
   */
  const submit = useCallback(
    async (payload: Record<string, unknown>): Promise<{ status: OutboxOutcome; item: OutboxItem | null }> => {
      if (!outboxRef.current) return { status: 'queued', item: null }
      const item = await outboxRef.current.enqueue(payload)
      if (!navigator.onLine) {
        await refresh()
        return { status: 'queued', item }
      }
      await outboxRef.current.flush(sendSubmission)
      const after = (await outboxRef.current.list()).find((candidate) => candidate.clientUuid === item.clientUuid)
      await refresh()
      if (after === undefined) return { status: 'sent', item }
      if (after.status === 'conflict') return { status: 'conflict', item: after }
      if (after.status === 'failed') return { status: 'failed', item: after }
      return { status: 'queued', item: after }
    },
    [refresh],
  )

  return { items, ready, enqueue, flush, drop, refresh, submit }
}


// ---------------------------------------------------------------------------
// Quantities are decimal, not whole cartons.
//
// The owner corrected the plan on 2026-12-08: a carton is not always whole in this
// business, so a storekeeper has to be able to write 12.5 or 0.25. The field beside
// the stepper takes digits and one decimal separator, in Latin or Arabic-Indic
// digits, and nothing else: no letters, no minus sign, no second separator, and at
// most three decimals, which is the precision the ledger stores.
// ---------------------------------------------------------------------------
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

function StatusBar({
  online,
  queued,
  failed,
  onOpenOutbox,
}: {
  online: boolean
  queued: number
  /** Items the server refused. They stay in the queue until someone acts on them. */
  failed: number
  onOpenOutbox: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="statusbar" role="status">
      <span className={online ? 'pill pill-ok' : 'pill pill-off'}>
        {online ? t('status.online') : t('status.offline')}
      </span>
      {/* The count used to be a span: a storekeeper could see that a dispatch had
          not gone through and had no way to open the queue and read why. It is a
          button now, on every width. */}
      {queued > 0 && (
        <button
          type="button"
          className={failed > 0 ? 'pill pill-off pill-queued pill-failed' : 'pill pill-queued'}
          onClick={onOpenOutbox}
          title={t('status.openOutbox')}
        >
          {failed > 0 ? t('status.failed', { count: failed }) : t('status.queued', { count: queued })}
        </button>
      )}
    </div>
  )
}

/**
 * Day, month and time of day for a queued dispatch. Built by hand for the same
 * reason as formatDate: toLocaleString('ar-EG') switches to Arabic-Indic digits
 * and its own field order, so one timestamp read differently from the dates on
 * the dispatch card. One numeral system and one order across the app.
 */
function formatStamp(iso: string): string {
  const when = new Date(iso)
  if (Number.isNaN(when.getTime())) return iso
  const day = String(when.getDate()).padStart(2, '0')
  const month = String(when.getMonth() + 1).padStart(2, '0')
  const hh = String(when.getHours()).padStart(2, '0')
  const mm = String(when.getMinutes()).padStart(2, '0')
  return `\u2066${day}-${month} ${hh}:${mm}\u2069`
}

/**
 * Screenshot affordances, in the same spirit as demo.ts and the ?tab= switch: the
 * running app never sets these. They exist so the loading and error states can be
 * photographed without a slow network or a stopped server.
 */
function asShot<T>(value: T): Promise<T> {
  const query = new URLSearchParams(window.location.search)
  if (query.has('fail')) return Promise.reject(new Error('screenshot: forced failure'))
  if (query.has('slow')) return new Promise<T>(() => undefined)
  return Promise.resolve(value)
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
function DispatchScreen({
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
    const outcome = await onSubmit({
      permitNo: permit.trim(),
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
    if (name !== '') window.localStorage.setItem(RECEIVER_KEY, name)
    if (destinationId !== '') window.localStorage.setItem(DESTINATION_KEY, destinationId)
    setLines([])
    setQtyText('')
    setPermit('')
    // A conflict replaces the screen with the decision card, so nothing is said
    // here; anything else is reported on the button and in the queue.
    if (outcome.status === 'conflict') {
      setSaved('none')
      return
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
    setItemId(null)
    setChamberId(null)
    setBatch(null)
    setQtyText('')
    setLines([])
  }

  function backToChambers() {
    setChamberId(null)
    setBatch(null)
    setQtyText('')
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
  // in the quantity, which is the next thing he would have typed anyway.
  useEffect(() => {
    if (itemId !== null && chamberId === null && chambers.length === 1) setChamberId(chambers[0]!.warehouseId)
  }, [itemId, chamberId, chambers])

  useEffect(() => {
    if (chamberId !== null && batch === null && chamberBatches.length === 1) setBatch(chamberBatches[0]!)
  }, [chamberId, batch, chamberBatches])

  useEffect(() => {
    if (batch !== null) qtyRef.current?.focus()
    else if (itemId !== null) itemRef.current?.focus()
  }, [batch, itemId])

  function pickItem(option: StockItem) {
    setItemId(option.itemId)
    setChamberId(null)
    setBatch(null)
    setQtyText('')
    setItemQuery('')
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
                onClick={() => setBatch(option)}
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
        <div className="row-between batch-head">
          <div className="value-lg">{arabic ? batch.itemName : batch.itemNameEn}</div>
          <button type="button" className="tap tap-secondary tap-small" onClick={() => setBatch(null)}>
            {t('dispatch.changeBatch')}
          </button>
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
        <div className="row-between">
          <span className="label">
            {t('dispatch.cartons')}{' '}
            <span className="inline-note">{t('dispatch.ofBatch', { qty: formatQty(batchRoom) })}</span>
          </span>
          <span className={needsApproval ? 'pill pill-queued' : 'pill pill-ok'}>
            {needsApproval ? t('dispatch.approval') : t('dispatch.auto')}
          </span>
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
            <output className="qty" aria-live="polite">
              {qty === 0 ? '0' : formatQty(qty)}
            </output>
            <button
              type="button"
              className="tap tap-stepper"
              aria-label={t('dispatch.more')}
              onClick={() => setQuantity(qty + STEP)}
            >
              +
            </button>
          </div>
          <div className="qty-side">
            <label className="qty-field">
              <span className="label">{t('dispatch.decimal')}</span>
              <input
                ref={qtyRef}
                className="tap tap-input qty-decimal"
                type="text"
                dir="ltr"
                inputMode="decimal"
                autoComplete="off"
                value={qtyText}
                placeholder="0"
                aria-label={t('dispatch.decimal')}
                onChange={(event) => setQtyText(sanitiseQtyInput(event.target.value))}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return
                  event.preventDefault()
                  if (canAddLine) addLine()
                  else setIncomplete(overBalance && qty > 0 ? t('dispatch.incompleteOver') : t('dispatch.incompleteQty'))
                }}
              />
            </label>
            <div className="chips">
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
        </div>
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

function ConflictScreen({ item, onReduce, onCancel }: { item: OutboxItem; onReduce: (qty: number) => void; onCancel: () => void }) {
  const { t } = useTranslation()
  const detail = item.conflictDetail ?? {}
  /* The dispatch endpoint answers with `requested` and `available` beside the
     batch it is about (src/modules/submissions/service.ts). This screen read
     `requestedQty` and `currentQty`, the shape the older single-batch submission
     used, so every dispatch conflict showed المطلوب 0 and الحالي 0 — a storekeeper
     told the stock had changed to nothing, about a batch that had hundreds of
     cartons (owner, 2026-12-12). Both spellings are read now, and when neither
     number is in the answer the screen says the balance could not be read instead
     of printing a zero it does not know. */
  const known = (value: unknown): number | null => {
    const number = Number(value)
    return value === undefined || value === null || Number.isNaN(number) ? null : number
  }
  const requested = known(detail.requestedQty) ?? known(detail.requested) ?? payloadTotals(item.payload).qty
  const current = known(detail.currentQty) ?? known(detail.available)
  const reasonKey = String(detail.reason ?? detail.code ?? 'BATCH_CHANGED')

  return (
    <div className="screen">
      <h1 className="danger">{t('conflict.title')}</h1>
      <p className="muted">{t('conflict.body')}</p>

      <div className="card">
        <div className="row-between">
          <span className="label">{t('conflict.requested')}</span>
          <span className="value-lg">{requested}</span>
        </div>
        <div className="row-between">
          <span className="label">{t('conflict.current')}</span>
          <span className="value-lg">{current ?? t('conflict.unknown')}</span>
        </div>
        <div className="row-between">
          <span className="label">{t('conflict.reason')}</span>
          <span>{t(`conflict.reasons.${reasonKey}`)}</span>
        </div>
      </div>

      <button
        type="button"
        className="tap tap-primary"
        disabled={current === null || current <= 0}
        onClick={() => onReduce(current ?? 0)}
      >
        {t('conflict.reduce')}
      </button>
      <button type="button" className="tap tap-secondary" onClick={() => onReduce(requested)}>
        {t('conflict.refresh')}
      </button>
      <button type="button" className="tap tap-danger" onClick={onCancel}>
        {t('conflict.cancel')}
      </button>
    </div>
  )
}

/** Why the server refused a dispatch, in the language on screen. */
function refusalText(
  item: OutboxItem,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  if (item.lastCode !== undefined) {
    const known = t(`err.${item.lastCode}`, { defaultValue: '' })
    if (known !== '') return known
  }
  return t('err.generic')
}

/**
 * What a queued dispatch holds, in the two numbers the storekeeper thinks in.
 * The payload carries one entry per line and no top-level qty, so reading
 * `payload.qty` put "undefined" on this card for every multi-line dispatch.
 */
function payloadTotals(payload: Record<string, unknown>): { qty: number; lines: number } {
  const lines = Array.isArray(payload.lines) ? (payload.lines as Array<{ qty?: unknown }>) : []
  if (lines.length > 0) {
    return {
      qty: lines.reduce((sum, line) => sum + Number(line.qty ?? 0), 0),
      lines: lines.length,
    }
  }
  return { qty: Number(payload.qty ?? 0), lines: 1 }
}

function OutboxScreen({
  items,
  online,
  onFlush,
  onDrop,
}: {
  items: OutboxItem[]
  online: boolean
  onFlush: () => Promise<void>
  onDrop: (id: string) => Promise<void>
}) {
  const { t } = useTranslation()
  const stuck = items.filter((item) => item.status === 'failed' || item.status === 'conflict').length
  return (
    <div className="screen">
      <h1>{t('nav.outbox')}</h1>

      {items.length === 0 && (
        <div className="empty">
          <div className="empty-title">{t('outbox.empty')}</div>
          <p>{t('outbox.emptyHint')}</p>
        </div>
      )}

      {items.length > 0 && <p className="muted">{t('outbox.help')}</p>}
      {stuck > 0 && <p className="pill pill-off">{t('outbox.stuck', { count: stuck })}</p>}

      {items.length > 0 && (
        <button type="button" className="tap tap-primary" disabled={!online} onClick={() => void onFlush()}>
          {t('outbox.sendAll')} ({items.length})
        </button>
      )}

      <ul className="list">
        {items.map((item) => {
          const totals = payloadTotals(item.payload)
          const stuckHere = item.status === 'failed' || item.status === 'conflict'
          return (
            <li key={item.clientUuid} className="card">
              <div className="row-between">
                <span className="value-lg" dir="ltr">
                  {String(item.payload.permitNo)}
                </span>
                <span className="value-lg">{totals.qty}</span>
              </div>
              <div className="row-between">
                <span className="muted">{t('outbox.lines', { count: totals.lines })}</span>
                <span className={`pill pill-${stuckHere ? 'off' : item.status === 'queued' ? 'queued' : 'ok'}`}>
                  {t(`outbox.status.${item.status}`)}
                </span>
              </div>
              <div className="muted">{formatStamp(item.createdAt)}</div>
              {item.status === 'failed' && (
                <>
                  <p className="muted">{refusalText(item, t)}</p>
                  <p className="muted">{t('outbox.failedHint')}</p>
                </>
              )}
              <div className="row-actions">
                {item.status !== 'conflict' && (
                  <button
                    type="button"
                    className="tap tap-primary"
                    disabled={!online}
                    onClick={() => void onFlush()}
                  >
                    {t('outbox.retry')}
                  </button>
                )}
                <button type="button" className="tap tap-danger" onClick={() => void onDrop(item.clientUuid)}>
                  {t('outbox.delete')}
                </button>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function ApprovalsScreen() {
  const { t } = useTranslation()
  const [rows, setRows] = useState<PendingApproval[]>([])
  const [load, setLoad] = useState<'loading' | 'ready' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)
  // ?done=approve / ?done=reject hold the confirmation for a screenshot.
  const [done, setDone] = useState<string | null>(() => {
    const asked = new URLSearchParams(window.location.search).get('done')
    return asked === 'approve' || asked === 'reject' ? (asked === 'approve' ? 'approvals.approved' : 'approvals.rejected') : null
  })
  useEffect(() => {
    let live = true
    setLoad('loading')
    fetchPendingApprovals()
      .then(asShot)
      .then((next) => {
        if (!live) return
        setRows(next)
        setLoad('ready')
      })
      .catch(() => {
        if (live) setLoad('error')
      })
    return () => {
      live = false
    }
  }, [attempt])
  useEffect(() => {
    if (!done || new URLSearchParams(window.location.search).has('done')) return
    const timer = window.setTimeout(() => setDone(null), 2800)
    return () => window.clearTimeout(timer)
  }, [done])
  async function act(kind: 'permit' | 'submission', id: string, action: 'approve' | 'reject') {
    await decide(kind, id, action)
    setRows((current) => current.filter((row) => row.id !== id))
    setDone(action === 'approve' ? 'approvals.approved' : 'approvals.rejected')
  }
  return (
    <div className="screen">
      <h1>{t('approvals.title')}</h1>

      {load === 'loading' && (
        <>
          <p className="muted">{t('approvals.loading')}</p>
          <div className="list" aria-hidden="true">
            <div className="skeleton" />
            <div className="skeleton" />
          </div>
        </>
      )}

      {load === 'error' && (
        <div className="error-state">
          <div className="error-title">{t('approvals.errorTitle')}</div>
          <p>{t('approvals.errorBody')}</p>
          <button type="button" className="tap tap-secondary" onClick={() => setAttempt((n) => n + 1)}>
            {t('approvals.retry')}
          </button>
        </div>
      )}

      {/* One line, in the same slot the summary uses, so the confirmation never
          covers a card and nothing on the screen jumps when it appears. */}
      {load === 'ready' && done && <p className="done-line">{`\u2713 ${t(done)}`}</p>}
      {load === 'ready' && !done && rows.length > 0 && (
        <p className="muted">
          {t('approvals.summary', {
            count: rows.length,
            hours: Math.max(...rows.map((row) => hoursSince(row.createdAt))),
          })}
        </p>
      )}

      {load === 'ready' && rows.length === 0 && (
        <div className="empty">
          <div className="empty-title">{t('approvals.empty')}</div>
          <p>{t('approvals.emptyHint')}</p>
        </div>
      )}
      <ul className="list">
        {rows.map((row) => (
          <li key={row.id} className="card">
            <div className="row-between">
              <span className="value-lg" dir="ltr">
                {row.kind === 'permit' ? row.permitNo : row.batchCode}
              </span>
              <span className="value-lg">{row.qty}</span>
            </div>
            <div className="muted">
              {row.kind === 'permit' ? `${t('approvals.lines', { count: row.lines })} · ` : ''}
              {row.requestedBy} · {t('approvals.waiting', { hours: hoursSince(row.createdAt) })}
            </div>
            <div className="row-actions">
              <button type="button" className="tap tap-primary" onClick={() => void act(row.kind, row.id, 'approve')}>
                {t('approvals.approve')}
              </button>
              <button type="button" className="tap tap-danger" onClick={() => void act(row.kind, row.id, 'reject')}>
                {t('approvals.reject')}
              </button>
            </div>
          </li>
        ))}
      </ul>

    </div>
  )
}

export default function App() {
  const { t } = useTranslation()
  const online = useOnline()
  const outbox = useOutbox()
  const desk = useIsDesk()

  // The session is restored once, before anything else is drawn: the refresh
  // cookie if there is one, and the access token this tab is already holding.
  const [skin, toggleSkin] = useSkin()
  const [session, setSession] = useState<Me | null>(null)
  // The company's own mark in the header. It waits for the session: the first
  // fetch at mount happens before anyone is signed in, and a 401 there used to
  // leave the header with the app's tile for the whole visit (2026-12-12).
  const logo = useCompanyLogo(session !== null)
  const [booting, setBooting] = useState(true)
  // Set while the account still has its temporary password. The username is only
  // known when this tab signed in; after a reload it is null and the screen
  // sends the user back to sign in once the password is changed.
  const [forced, setForced] = useState<{ username: string | null; current: string } | null>(() =>
    new URLSearchParams(window.location.search).has('forced') ? { username: 'demo', current: '' } : null,
  )
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let live = true
    async function restore() {
      try {
        if (isMock()) {
          const demo = await me()
          if (live && !new URLSearchParams(window.location.search).has('forced')) setSession(demo)
          return
        }
        const refreshed = await refreshSession().catch((problem) => {
          if (problem instanceof PasswordChangeRequired && live) setForced({ username: null, current: '' })
          return null
        })
        if (refreshed) {
          if (live) setSession(refreshed)
          return
        }
        if (getAccessToken()) {
          const current = await me().catch((problem) => {
            if (problem instanceof PasswordChangeRequired && live) setForced({ username: null, current: '' })
            return null
          })
          if (live) setSession(current)
        }
      } finally {
        if (live) setBooting(false)
      }
    }
    void restore()
    return () => {
      live = false
    }
  }, [])

  // ?tab= lets a screenshot (or a bookmark the office keeps) open on one screen.
  // Set when the chamber detail asks for one item to open on the items screen.
  const [editItemId, setEditItemId] = useState<string | null>(null)
  // A scanned code, waiting for the dispatch screen to take it.
  const [scannedItemId, setScannedItemId] = useState<string | null>(null)
  const [scanOpen, setScanOpen] = useState(false)
  /** The batch an expiry row asked to open, handed to the stock screen. */
  const [batchFocus, setBatchFocus] = useState<{ itemId: string; expiryDate: string } | null>(null)
  /** A permit the search box asked to open, by id. */
  const [permitFocus, setPermitFocus] = useState<string | null>(null)
  /** The item the detail page is showing, by id. */
  const [itemPageFocus, setItemPageFocus] = useState<string | null>(null)
  /** Which desk menu is open, if any. One at a time; Esc and a click away close it. */
  const [openMenu, setOpenMenu] = useState<string | null>(null)
  const navRef = useRef<HTMLElement | null>(null)

  // A menu closes when the press lands anywhere outside the bar, so a click on
  // the page behind it never leaves a menu hanging open.
  useEffect(() => {
    if (openMenu === null) return
    function away(event: MouseEvent) {
      if (navRef.current !== null && !navRef.current.contains(event.target as Node)) setOpenMenu(null)
    }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [openMenu])

  const [tab, setTab] = useState<Tab>(() => {
    const asked = new URLSearchParams(window.location.search).get('tab')
    const known: Tab[] = [
      'dispatch',
      'outbox',
      'approvals',
      'overview',
      'queue',
      'reports',
      'audit',
      'viewer',
      'chambers',
      'items',
      'item',
      'permits',
      'batches',
      'import',
      'movements',
      'users',
      'counts',
      'backups',
      'settings',
      'destinations',
      'account',
    ]
    return known.includes(asked as Tab) ? (asked as Tab) : 'dispatch'
  })

  // The conflict screen replaces the tabs until the storekeeper has decided, so a
  // stale dispatch can never be forgotten behind another screen. ?screen=conflict
  // renders it from the fixture for screenshots only.
  const query = new URLSearchParams(window.location.search)
  const conflict = useMemo(
    () => outbox.items.find((item) => item.status === 'conflict') ?? (query.has('screen') ? demoConflict : null),
    [outbox.items],
  )
  const queued = useMemo(() => outbox.items.filter((item) => item.status !== 'done').length, [outbox.items])
  /** What the server refused: these never leave the queue on their own. */
  const failed = useMemo(() => outbox.items.filter((item) => item.status === 'failed').length, [outbox.items])

  // Send anything left from a previous session as soon as the app opens with a
  // network, so a dispatch recorded in the chamber does not wait for a tap.
  useEffect(() => {
    if (online && outbox.ready && queued > 0) void outbox.flush()
  }, [online, outbox.ready]) // eslint-disable-line react-hooks/exhaustive-deps

  async function reduceTo(qty: number) {
    if (!conflict) return
    await outbox.drop(conflict.clientUuid)
    await outbox.enqueue({ ...conflict.payload, qty })
    await outbox.flush()
  }

  if (booting) {
    return (
      <div className="login">
        <div className="login-card">
          <p className="muted" style={{ margin: 0 }}>
            {t('common.loading')}
          </p>
        </div>
      </div>
    )
  }

  if (!session && forced) {
    return (
      <ChangePassword
        username={forced.username}
        initialCurrent={forced.current}
        onSignedIn={(next) => {
          setForced(null)
          setSession(next)
        }}
        onBack={(changed) => {
          setForced(null)
          setNotice(changed ? t('forcePw.done') : '')
        }}
      />
    )
  }
  if (!session) {
    return (
      <Login
        onSignedIn={setSession}
        onMustChange={(username, current) => setForced({ username, current })}
        notice={notice}
      />
    )
  }

  const allowed = DESK_TABS.filter((entry) => session.capabilities.includes(entry.capability))
  /* A tab a role cannot use is not drawn at all. A storekeeper used to get an
     approvals tab that answered with a network error, which reads as "the app
     is broken" rather than "this is not your job". */
  const phoneTabs = PHONE_TABS.filter((entry) => session.capabilities.includes(entry.capability))
  const reachable = new Set<Tab>([...phoneTabs.map((entry) => entry.id), ...allowed.map((entry) => entry.id)])
  /* A screen is drawn only when the matrix allows it, exactly as before; the
     grouping only decides which row it sits in. */
  const direct = DIRECT_TABS.filter((id) => reachable.has(id))
  const menus = NAV_GROUPS.map((group) => ({
    id: group.id,
    label: group.label,
    tabs: group.tabs.filter((id) => reachable.has(id)),
  })).filter((group) => group.tabs.length > 0)
  // The item page is reachable for anyone who may read master data; it draws no
  // nav entry of its own, so it is added here rather than to DESK_TABS.
  if (session.capabilities.includes('masterdata.read')) reachable.add('item')
  // Everyone may change their own password.
  reachable.add('account')
  const activeTab: Tab = reachable.has(tab) ? tab : (allowed[0]?.id ?? 'dispatch')

  return (
    <div className={desk ? 'app app-desk' : 'app'}>
      <header className="topbar">
        <div className="topbar-in">
          <div className="brand">
            {logo === null ? (
              <span className="brand-mark">ش</span>
            ) : (
              <img className="brand-mark brand-logo" src={logo} alt="" />
            )}
            <div style={{ minWidth: 0 }}>
              <div className="app-name app-name-full">{t('app.name')}</div>
              <div className="app-name app-name-short">{t('app.short')}</div>
              <div className="app-sub">{t('app.subtitle')}</div>
            </div>
          </div>
          <div className="topbar-end">
            {/* The search box belongs to the frame, not to a screen: a permit
                number is looked for from wherever he happens to be standing. */}
            <Search
              onPick={(hit) => {
                if ('permitNo' in hit) {
                  setPermitFocus(hit.id)
                  setTab('permits')
                } else if ('categoryName' in hit) {
                  // An item hit opens the item, not the edit form: a search is
                  // how a storekeeper looks a product up, not how he changes it.
                  setItemPageFocus(hit.id)
                  setTab('item')
                } else {
                  setBatchFocus({ itemId: hit.itemId, expiryDate: hit.expiryDate })
                  setTab('batches')
                }
              }}
            />
            {isMock() && <span className="pill demo-pill">{t('shell.demo')}</span>}
            <button
              type="button"
              className="btn btn-ghost btn-sm scan-btn"
              aria-label={t('scan.title')}
              onClick={() => setScanOpen(true)}
            >
              <span className="scan-btn-mark" aria-hidden="true">
                ▣
              </span>
              <span className="scan-btn-text">{t('scan.short')}</span>
            </button>
            <Bell
              onGo={(notice) => {
                // The server says which screen a notice belongs to; the shell
                // follows it and falls back to the older rule if the link is
                // missing or names a screen this role cannot open.
                const linked = new URLSearchParams((notice.href ?? '').split('?')[1] ?? '').get('tab')
                const fallback: Tab =
                  notice.source === 'expiring' || notice.source === 'negative_balance' ? 'batches' : 'items'
                const target = (linked !== null ? linked : fallback) as Tab
                setTab(reachable.has(target) ? target : activeTab)
              }}
            />
            <LangToggle />
            <button
              type="button"
              className="btn btn-ghost btn-sm skin-toggle"
              onClick={toggleSkin}
              aria-label={t('shell.skin.switch')}
              title={t('shell.skin.switch')}
            >
              <span aria-hidden="true">{skin === 'dark' ? '\u263e' : '\u2600'}</span>
            </button>
            <StatusBar online={online} queued={queued} failed={failed} onOpenOutbox={() => setTab('outbox')} />
            {session.role === 'storekeeper' && (
              // A storekeeper only ever sees the chambers assigned to him, so the
              // shell says which one that is. Without it the missing chambers read
              // as missing data; with it they read as someone else's work.
              <span
                className={`chamber-chip${session.warehouses.length === 0 ? ' chamber-chip-none' : ''}`}
                title={
                  session.warehouses.length === 0
                    ? t('shell.noChamber')
                    : t('shell.chamber', { names: session.warehouses.map((chamber) => chamber.nameAr).join('، ') })
                }
              >
                {/* The text sits in its own box: ellipsis on a flex container does
                    nothing, so the chip grew the bar and the phone page scrolled
                    sideways instead of shortening the names. A phone shows the
                    chamber codes (C1، C2) rather than the first half of the first
                    name, which ellipsized into "عنبرك: … 1". */}
                {session.warehouses.length === 0 ? (
                  <span className="chamber-chip-text">{t('shell.noChamber')}</span>
                ) : (
                  <>
                    <span className="chamber-chip-text chamber-chip-full">
                      {t('shell.chamber', { names: session.warehouses.map((chamber) => chamber.nameAr).join('، ') })}
                    </span>
                    <span className="chamber-chip-text chamber-chip-codes">
                      {/* Codes alone on the phone: "عنبرك: C1، C2" in 70px reads as
                          "عنبرك: …", which says nothing. The chip's title carries
                          the names, and the desk shows them in full. */}
                      {session.warehouses.map((chamber) => chamber.code).join('، ')}
                    </span>
                  </>
                )}
              </span>
            )}
            <span className="who">{t('shell.signedInAs', { name: session.user.fullName })}</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                void logout().then(() => setSession(null))
              }}
            >
              {t('shell.logout')}
            </button>
          </div>
        </div>
        <nav
          className="navtabs"
          aria-label={t('app.name')}
          ref={navRef}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setOpenMenu(null)
          }}
        >
          {direct.map((id) => (
            <button
              key={id}
              type="button"
              className="navtab"
              aria-current={id === activeTab || (activeTab === 'item' && id === 'items') ? 'page' : undefined}
              onClick={() => {
                setOpenMenu(null)
                setTab(id)
              }}
            >
              {t(`nav.${id}`)}
            </button>
          ))}
          {menus.map((menu) => {
            // The menu holds the screen he is on: say which one, so the bar
            // still answers "where am I" without opening anything.
            const here = menu.tabs.find((id) => id === activeTab)
            const isOpen = openMenu === menu.id
            return (
              <div className="navgroup" key={menu.id}>
                <button
                  type="button"
                  className="navtab navtab-group"
                  aria-haspopup="menu"
                  aria-expanded={isOpen}
                  aria-current={here !== undefined ? 'page' : undefined}
                  onClick={() => setOpenMenu(isOpen ? null : menu.id)}
                >
                  {t(menu.label)}
                  {here !== undefined && (
                    <span className="navtab-here"> · {t(`nav.${here}`)}</span>
                  )}
                  <span className="navtab-caret" aria-hidden="true">
                    {isOpen ? '\u25b4' : '\u25be'}
                  </span>
                </button>
                {isOpen && (
                  <div className="navmenu" role="menu" aria-label={t(menu.label)}>
                    {menu.tabs.map((id) => (
                      <button
                        key={id}
                        type="button"
                        role="menuitem"
                        className="navmenu-item"
                        aria-current={id === activeTab ? 'page' : undefined}
                        onClick={() => {
                          setOpenMenu(null)
                          setTab(id)
                        }}
                      >
                        {t(`nav.${id}`)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </nav>
      </header>

      {scanOpen && (
        <Scan
          onClose={() => setScanOpen(false)}
          onDispatch={(item) => {
            // A scan that ends in a movement: the dispatch screen opens with the
            // صنف already chosen, so the next thing typed is the quantity.
            setScannedItemId(item.id)
            setScanOpen(false)
            setTab('dispatch')
          }}
          onOpenItem={(item) => {
            setEditItemId(item.id)
            setScanOpen(false)
            setTab('items')
          }}
        />
      )}

      <main className="content">
        {conflict ? (
          <ConflictScreen item={conflict} onReduce={(qty) => void reduceTo(qty)} onCancel={() => void outbox.drop(conflict.clientUuid)} />
        ) : activeTab === 'dispatch' ? (
          <DispatchScreen
            onSubmit={outbox.submit}
            onOpenOutbox={() => setTab('outbox')}
            cartonThreshold={session.cartonThreshold ?? CARTON_THRESHOLD}
            initialItemId={scannedItemId}
            onInitialConsumed={() => setScannedItemId(null)}
          />
        ) : activeTab === 'outbox' ? (
          <OutboxScreen
            items={outbox.items.length > 0 || !query.has('demo') ? outbox.items : demoOutbox}
            online={online}
            onFlush={outbox.flush}
            onDrop={outbox.drop}
          />
        ) : activeTab === 'approvals' ? (
          <ApprovalsScreen />
        ) : activeTab === 'overview' ? (
          <Overview canApprove={session.capabilities.includes('approval.decide')} />
        ) : activeTab === 'queue' ? (
          <AdminQueue />
        ) : activeTab === 'reports' ? (
          <AdminReports
            capabilities={session.capabilities}
            onOpenBatch={(target) => {
              setBatchFocus(target)
              setTab('batches')
            }}
            onOpenPermit={(id) => {
              setPermitFocus(id)
              setTab('permits')
            }}
          />
        ) : activeTab === 'audit' ? (
          <AdminAudit />
        ) : activeTab === 'chambers' ? (
          <Chambers
            canManage={session.capabilities.includes('masterdata.manage')}
            canReceive={session.capabilities.includes('batch.create')}
            canAdjust={session.capabilities.includes('adjustment.post')}
            canReverse={session.capabilities.includes('movement.reverse')}
            onEditItem={(itemId) => {
              setEditItemId(itemId)
              setTab('items')
            }}
          />
        ) : activeTab === 'items' ? (
          <Items
            canManage={session.capabilities.includes('masterdata.manage')}
            focusItemId={editItemId}
            onFocusConsumed={() => setEditItemId(null)}
            onOpenItem={(itemId) => {
              setItemPageFocus(itemId)
              setTab('item')
            }}
          />
        ) : activeTab === 'item' ? (
          <ItemDetail
            itemId={itemPageFocus ?? ''}
            onBack={() => setTab('items')}
            onOpenPermit={(id) => {
              setPermitFocus(id)
              setTab('permits')
            }}
          />
        ) : activeTab === 'permits' ? (
          <Permits
            canWrite={session.capabilities.includes('submission.create')}
            canDecide={session.capabilities.includes('approval.decide')}
            canReverse={session.capabilities.includes('movement.reverse')}
            focusPermitId={permitFocus}
            onFocusConsumed={() => setPermitFocus(null)}
          />
        ) : activeTab === 'batches' ? (
          <Batches
            focus={batchFocus}
            onFocusConsumed={() => setBatchFocus(null)}
            canCorrect={session.capabilities.includes('masterdata.manage')}
            onOpenPermit={(id) => {
              setPermitFocus(id)
              setTab('permits')
            }}
          />
        ) : activeTab === 'import' ? (
          <Import canRun={session.capabilities.includes('import.run')} />
        ) : activeTab === 'movements' ? (
          <Movements
            canCreate={session.capabilities.includes('movement.create')}
            canPrint={session.capabilities.includes('movement.create')}
            canAdjust={session.capabilities.includes('adjustment.post')}
            canReverse={session.capabilities.includes('movement.reverse')}
            canCount={session.capabilities.includes('count.post')}
          />
        ) : activeTab === 'counts' ? (
          <Counts canCount={session.capabilities.includes('count.post')} />
        ) : activeTab === 'backups' ? (
          <Backups />
        ) : activeTab === 'users' ? (
          <Users />
        ) : activeTab === 'settings' ? (
          <Settings onOpenAccount={() => setTab('account')} />
        ) : activeTab === 'destinations' ? (
          <Destinations />
        ) : activeTab === 'account' ? (
          <AccountPassword />
        ) : (
          <Viewer />
        )}
      </main>

      <IdleLock
        minutes={session.idleLockMinutes ?? 30}
        onSignOut={() => {
          void logout().then(() => setSession(null))
        }}
      />

      <nav className="tabbar">
        {/*
          Four tabs, because four fit a phone. The desk screens are in the top
          row on a wide screen; on the phone they stay reachable by ?tab= and by
          the nav a wider screen shows.
        */}
        {phoneTabs.map(({ id: name }) => (
          <button
            key={name}
            type="button"
            className={activeTab === name ? 'tab tab-active' : 'tab'}
            onClick={() => setTab(name)}
          >
            {t(`nav.${name}`)}
            {name === 'outbox' && queued > 0 && <span className="tab-count">{queued}</span>}
          </button>
        ))}
      </nav>
    </div>
  )
              }
