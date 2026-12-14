/**
 * The pieces every desk screen is made of.
 *
 * Direction B keeps them in one place so a screen is layout, not restyling: a
 * page header that carries the title, the subtitle and the primary action; a
 * status pill; the loading, empty and error states, all the same shape so a
 * screen never jumps when one replaces another; and one hook that owns the
 * fetch, the retry and the "not for your role" answer.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Forbidden } from './api'

/** DD-MM-YYYY, built by hand: in an Arabic line the hyphens are neutral and an
 * ISO date comes back reversed. U+2066/U+2069 pin it left-to-right. */
export function formatDate(iso?: string | null): string {
  if (!iso) return ''
  const [year, month, day] = iso.slice(0, 10).split('-')
  if (!year || !month || !day) return iso
  return `\u2066${day}-${month}-${year}\u2069`
}

/**
 * Today in Cairo, as YYYY-MM-DD.
 *
 * `new Date().toISOString().slice(0, 10)` is the UTC day, which is still
 * yesterday for the two hours after Cairo midnight: a report opened then asked
 * the server for the wrong day without saying so.
 */
export function cairoToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

/** A Cairo calendar date this many days before today. */
export function cairoDaysAgo(days: number): string {
  return cairoToday(new Date(Date.now() - days * 86_400_000))
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return ''
  const when = new Date(iso)
  if (Number.isNaN(when.getTime())) return iso
  const day = String(when.getDate()).padStart(2, '0')
  const month = String(when.getMonth() + 1).padStart(2, '0')
  const year = when.getFullYear()
  const hh = String(when.getHours()).padStart(2, '0')
  const mm = String(when.getMinutes()).padStart(2, '0')
  return `\u2066${day}-${month}-${year} ${hh}:${mm}\u2069`
}

export function hoursSince(iso: string): number {
  const then = Date.parse(iso)
  if (Number.isNaN(then)) return 0
  return Math.max(0, Math.round((Date.now() - then) / 3_600_000))
}

export function PageHeader({
  title,
  sub,
  children,
}: {
  title: string
  sub?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="page-head">
      <div className="page-head-main">
        <h1 className="page-title">{title}</h1>
        {sub !== undefined && <p className="page-sub">{sub}</p>}
      </div>
      {children !== undefined && <div className="page-actions">{children}</div>}
    </div>
  )
}

export type Tone = 'ok' | 'warn' | 'bad' | 'neutral'

export function Pill({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  const cls = tone === 'ok' ? 'pill pill-ok' : tone === 'warn' ? 'pill pill-queued' : tone === 'bad' ? 'pill pill-off' : 'pill'
  return <span className={cls}>{children}</span>
}

export function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="list" aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="skeleton" />
      ))}
    </div>
  )
}

export function EmptyState({ title, body }: { title: string; body?: string }) {
  return (
    <div className="empty">
      <div className="empty-title">{title}</div>
      {body !== undefined && <p className="muted">{body}</p>}
    </div>
  )
}

/**
 * What the operator sees when a call fails.
 *
 * A proxy or a wrong base URL answers with a whole HTML document; showing that
 * verbatim is noise, so a payload that looks like markup keeps only the status
 * line and a plain sentence.
 */
function readableError(body: string, fallback: string): string {
  const looksLikeMarkup = /<\w|<!doctype/i.test(body)
  if (looksLikeMarkup) {
    const status = body.split('<')[0].trim()
    return status ? `${status} · ${fallback}` : fallback
  }
  return body.length > 240 ? `${body.slice(0, 240)}…` : body
}

export function ErrorState({ title, body, onRetry }: { title: string; body?: string; onRetry?: () => void }) {
  const { t } = useTranslation()
  return (
    <div className="error-state">
      <div className="error-title">{title}</div>
      {body !== undefined && <p className="muted">{readableError(body, t('common.errorServer'))}</p>}
      {onRetry && (
        <button type="button" className="btn btn-ghost" onClick={onRetry}>
          {t('common.retry')}
        </button>
      )}
    </div>
  )
}

export function ForbiddenNotice() {
  const { t } = useTranslation()
  return <EmptyState title={t('admin.forbidden')} />
}

export interface AsyncState<T> {
  data: T | null
  loading: boolean
  error: string | null
  forbidden: boolean
  reload: () => void
}

/** One fetch, one retry, one forbidden answer. `load` must be stable. */
export function useAsync<T>(load: () => Promise<T>): AsyncState<T> {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [forbidden, setForbidden] = useState(false)
  const [tick, setTick] = useState(0)

  const reload = useCallback(() => setTick((value) => value + 1), [])

  useEffect(() => {
    let live = true
    setLoading(true)
    setError(null)
    load()
      .then((value) => {
        if (!live) return
        setData(value)
        setForbidden(false)
      })
      .catch((problem: unknown) => {
        if (!live) return
        if (problem instanceof Forbidden) setForbidden(true)
        else setError(problem instanceof Error ? problem.message : String(problem))
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [load, tick])

  return { data, loading, error, forbidden, reload }
}

/** A copy button that confirms in place, 100ms check then back. */
/** The page control every list uses: previous, where you are, next. The screen
 *  formats its own state line, because each list counts something different. */
export function Pager({
  state,
  page,
  pageCount,
  onPrev,
  onNext,
}: {
  state: string
  page: number
  pageCount: number
  onPrev: () => void
  onNext: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="pager" role="navigation" aria-label={t('pager.label')}>
      <button type="button" className="btn btn-ghost" disabled={page <= 1} onClick={onPrev}>
        {t('pager.prev')}
      </button>
      <span className="pager-state">{state}</span>
      <button type="button" className="btn btn-ghost" disabled={page >= pageCount} onClick={onNext}>
        {t('pager.next')}
      </button>
    </div>
  )
}

export function CopyButton({ value }: { value: string }) {
  const { t } = useTranslation()
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      className="btn btn-ghost btn-sm"
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(() => {
          setDone(true)
          window.setTimeout(() => setDone(false), 1400)
        })
      }}
    >
      {done ? `\u2713 ${t('common.copied')}` : t('common.copy')}
    </button>
  )
}

/** A whole count prints whole: 240 cartons is "240", not "240.000". A real
 * fraction keeps up to three decimals, because a carton is not always whole. */
export function formatQty(value: number | string): string {
  const n = Number(value)
  if (!Number.isFinite(n)) return String(value)
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(3)))
}

/**
 * A quantity that is allowed to be negative.
 *
 * The owner's rule: a dispatch larger than the chamber held is recorded, not
 * refused, so a balance can read below zero until he corrects it himself. The
 * warning therefore carries a word, not only a colour: at a glance a bare minus
 * sign reads as an ordinary figure.
 */
export function Qty({ value }: { value: number | string }) {
  const { t } = useTranslation()
  const number = Number(value)
  const text = formatQty(value)
  if (!Number.isFinite(number) || number >= 0) return <span dir="ltr">{text}</span>
  return (
    <span className="qty-negative" title={t('common.negativeQtyHint')}>
      <span dir="ltr">{text}</span>
      <span className="qty-negative-flag">{t('common.negativeQty')}</span>
    </span>
  )
}

/**
 * An item in a table: the name and the code together.
 *
 * The owner's complaint on the المخزون screen: the الصنف column printed EX-001
 * and nothing else, so a row said nothing a person on the floor could read. The
 * code is how the office files an item and the name is how the store knows it,
 * so every table that names an item shows both, through this one cell, instead
 * of each screen choosing. When the name is missing or is the code itself, the
 * code stands alone rather than repeating.
 */
export function ItemCell({
  code,
  name,
  onOpen,
}: {
  code?: string | null
  name?: string | null
  /** Where the item's own page is. When given, the whole cell is the tap target:
   *  the owner wants to reach the item from the stock table to edit it. */
  onOpen?: () => void
}) {
  const itemCode = (code ?? '').trim()
  const itemName = (name ?? '').trim()
  const body =
    itemName === '' || itemName === itemCode ? (
      <span dir="ltr">{itemCode}</span>
    ) : itemCode === '' ? (
      <span>{itemName}</span>
    ) : (
      <span className="item-cell">
        <span>{itemName}</span>
        <span className="inline-note" dir="ltr">
          {itemCode}
        </span>
      </span>
    )
  if (onOpen === undefined) return body
  return (
    <button type="button" className="item-cell-link" onClick={onOpen}>
      {body}
    </button>
  )
}

/** The role column shows the Arabic role name; only an unfamiliar value is
 * printed as it came. */
export function roleName(t: ReturnType<typeof useTranslation>['t'], value: string): string {
  if (value !== 'admin' && value !== 'storekeeper' && value !== 'viewer') return value
  return t(`shell.role.${value}`, { defaultValue: value })
}

/**
 * A password field with its own show/hide control.
 *
 * The control sits inside the field on the trailing edge of the page's own
 * direction: the right in English, the left in Arabic. Space is reserved for it
 * on both sides of the value, so pressing it changes nothing about the layout,
 * and the value starts hidden: the screen only ever reveals what the person
 * typed there themselves.
 */
export function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  required,
  note,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  autoComplete?: string
  required?: boolean
  note?: string
}) {
  const { t } = useTranslation()
  const [shown, setShown] = useState(false)
  const action = shown ? t('common.hidePassword') : t('common.showPassword')
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <span className="pw-wrap">
        <input
          id={id}
          type={shown ? 'text' : 'password'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          dir="ltr"
          required={required}
        />
        <button
          type="button"
          className="pw-eye"
          aria-controls={id}
          aria-label={action}
          title={action}
          onClick={() => setShown((was) => !was)}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
            <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M1.9 12S5.6 5.6 12 5.6 22.1 12 22.1 12 18.4 18.4 12 18.4 1.9 12 1.9 12Z" />
              <circle cx="12" cy="12" r="3.1" />
              {shown && <path d="M4.2 4.2 19.8 19.8" />}
            </g>
          </svg>
        </button>
      </span>
      {note !== undefined && <span className="inline-note">{note}</span>}
    </div>
  )
}

function isoToDisplay(iso: string): string {
  if (!iso) return ''
  const [year, month, day] = iso.slice(0, 10).split('-')
  return day && month && year ? `${day}-${month}-${year}` : ''
}

function displayToIso(text: string): string | null {
  const match = text.trim().match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/)
  if (!match) return null
  const day = Number(match[1])
  const month = Number(match[2])
  const year = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900) return null
  // 31-02 is the shape of a date and not a date; the calendar would have
  // refused it, and so does this.
  const when = new Date(Date.UTC(year, month - 1, day))
  if (when.getUTCFullYear() !== year || when.getUTCMonth() !== month - 1 || when.getUTCDate() !== day) return null
  return `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`
}

/**
 * A date field that says DD-MM-YYYY, always.
 *
 * A native <input type="date"> follows the browser's locale, so the same field
 * read 12/01/2026 on one machine and 01-12-2026 in the table beside it. Here the
 * visible field is text: it shows DD-MM-YYYY, accepts a typed DD-MM-YYYY, and
 * keeps the calendar for anyone who would rather pick. The picker is still the
 * browser's own, hidden, and what it returns is written back in DD-MM-YYYY.
 *
 * The value in and out is ISO (YYYY-MM-DD), because that is what the server
 * takes and what every other screen passes around.
 */
export function DateField({
  value,
  onChange,
  label,
  className,
}: {
  value: string
  onChange: (iso: string) => void
  label?: string
  className?: string
}) {
  const { t } = useTranslation()
  const [text, setText] = useState(isoToDisplay(value))
  const [bad, setBad] = useState(false)
  const picker = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    setText(isoToDisplay(value))
    setBad(false)
  }, [value])

  return (
    <span className={className === undefined ? 'datefield' : `datefield ${className}`}>
      <input
        dir="ltr"
        inputMode="numeric"
        placeholder="DD-MM-YYYY"
        aria-label={label}
        aria-invalid={bad ? true : undefined}
        className="datefield-text"
        value={text}
        onChange={(event) => {
          const next = event.target.value
          setText(next)
          if (next.trim() === '') {
            setBad(false)
            onChange('')
            return
          }
          const iso = displayToIso(next)
          // Half-typed text is not an error yet; it is when he leaves the field.
          setBad(iso === null && /^\d{1,2}-\d{1,2}-\d{4}$/.test(next.trim()))
          if (iso !== null) onChange(iso)
        }}
        onBlur={() => {
          const iso = displayToIso(text)
          setText(isoToDisplay(iso ?? value))
          setBad(iso === null && text.trim() !== '')
        }}
      />
      <button
        type="button"
        className="datefield-cal"
        aria-label={t('common.pickDate')}
        title={t('common.pickDate')}
        onClick={() => {
          const element = picker.current
          if (element === null) return
          // showPicker is the only way to open the calendar without also
          // drawing the browser's own field; where it is missing, a click on
          // the hidden field still opens it on most browsers.
          if (typeof element.showPicker === 'function') {
            try {
              element.showPicker()
              return
            } catch {
              /* falls through to click */
            }
          }
          element.click()
        }}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <rect x="3" y="5" width="18" height="16" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M3 10h18M8 3v4M16 3v4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
      <input
        ref={picker}
        type="date"
        className="datefield-picker"
        tabIndex={-1}
        aria-hidden="true"
        value={value}
        onChange={(event) => {
          // The picker hands back ISO; the visible field shows it as DD-MM-YYYY.
          onChange(event.target.value)
        }}
      />
      {bad && <span className="datefield-bad">{t('common.badDate')}</span>}
    </span>
  )
}
