/**
 * The shapes a screen is built from: the page header, a card, a section of a
 * form, the three answers a list can give (loading is `Skeleton` in ui.tsx), a
 * status pill and a tab strip.
 *
 * `PageHeader`, `Pill` and `ErrorState` used to live in ui.tsx; they moved here
 * and ui.tsx re-exports them, so every existing import still works.
 */
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from './button'
import { focusField } from '../validation'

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

/** A pill by another name: a state word next to a value. */
export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <Pill tone={tone}>{children}</Pill>
}

export function Card({
  title,
  actions,
  children,
}: {
  title?: string
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="card">
      {(title !== undefined || actions !== undefined) && (
        <div className="card-head">
          {title !== undefined && <h2 className="card-title">{title}</h2>}
          {actions !== undefined && <div className="card-actions">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  )
}

/** One titled group of fields inside a long form. */
export function FormSection({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="form-section">
      <h2 className="form-section-title">{title}</h2>
      {hint !== undefined && <p className="muted">{hint}</p>}
      <div className="form-grid">{children}</div>
    </section>
  )
}

/**
 * A screen with nothing on it, and the way out.
 *
 * Two different nothings, and the screen has to say which one it is: nothing has
 * been recorded yet (so the fix is to add the first one), or nothing matched what
 * was typed (so the fix is to widen the search). `action` is the button that does
 * that, and it is the point of the block: a dead end with a shrug is the screen
 * people leave.
 */
export function EmptyState({
  title,
  body,
  action,
}: {
  title: string
  body?: string
  action?: ReactNode
}) {
  return (
    <div className="empty">
      <div className="empty-title">{title}</div>
      {body !== undefined && <p className="muted">{body}</p>}
      {action !== undefined && <div className="empty-action">{action}</div>}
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
export function readableError(body: string, fallback: string): string {
  const looksLikeMarkup = /<\w|<!doctype/i.test(body)
  if (looksLikeMarkup) {
    const status = body.split('<')[0].trim()
    return status ? `${status} · ${fallback}` : fallback
  }
  return body.length > 240 ? `${body.slice(0, 240)}…` : body
}

/** One field the form refused, named the way the field is named. */
export interface ErrorSummaryItem {
  /** The control's id, so the link lands on the field itself. */
  field: string
  label: string
  message: string
}

/**
 * The list of what is wrong, at the top of a long form.
 *
 * A form taller than the screen hides its first field's message below the fold,
 * so the summary is what the reader sees after pressing the button: one line per
 * field, each a link that puts the cursor in it. It is `role="alert"`, so it is
 * read out when it appears rather than only when the reader reaches it.
 */
export function ErrorSummary({ title, items }: { title: string; items: ErrorSummaryItem[] }) {
  if (items.length === 0) return null
  return (
    <div className="error-summary" role="alert">
      <div className="error-title">{title}</div>
      <ul>
        {items.map((item) => (
          <li key={item.field}>
            <a
              href={`#${item.field}`}
              onClick={(event) => {
                event.preventDefault()
                focusField(item.field)
              }}
            >
              {item.label}: {item.message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ErrorState({ title, body, onRetry }: { title: string; body?: string; onRetry?: () => void }) {
  const { t } = useTranslation()
  return (
    <div className="error-state">
      <div className="error-title">{title}</div>
      {body !== undefined && <p className="muted">{readableError(body, t('common.errorServer'))}</p>}
      {onRetry && (
        <Button variant="ghost" type="button" onClick={onRetry}>
          {t('common.retry')}
        </Button>
      )}
    </div>
  )
}

export interface TabOption {
  value: string
  label: string
}

/** A strip of tabs that changes what the panel under it shows. */
export function Tabs({
  value,
  options,
  onChange,
  label,
}: {
  value: string
  options: TabOption[]
  onChange: (value: string) => void
  label: string
}) {
  return (
    <div className="seg" role="tablist" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          className="seg-btn"
          aria-selected={option.value === value}
          tabIndex={option.value === value ? 0 : -1}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
