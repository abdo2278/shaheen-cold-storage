/**
 * One modal, and the smaller one that asks a yes/no question.
 *
 * The behaviour a hand-written dialog in this app kept getting wrong is all
 * here: the page behind does not scroll, Tab cannot walk out of the dialog, Esc
 * closes it, the focus goes back to the button that opened it, and a reader is
 * told it is a modal with a name.
 *
 * On a phone the same dialog is a sheet at the bottom of the screen, where a
 * thumb can reach it; the class is in components.css and uses the tokens.
 */
import { useCallback, useEffect, useId, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from './button'

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

export interface DialogProps {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  /** The buttons at the foot of the panel, in reading order. */
  actions?: ReactNode
}

export function Dialog({ open, title, onClose, children, actions }: DialogProps) {
  const panelRef = useRef<HTMLDivElement | null>(null)
  const titleId = useId()
  const openerRef = useRef<Element | null>(null)

  // Remember what had the focus, and give it back when the dialog closes.
  useEffect(() => {
    if (!open) return
    openerRef.current = document.activeElement
    return () => {
      const opener = openerRef.current
      if (opener instanceof HTMLElement && document.contains(opener)) opener.focus()
    }
  }, [open])

  // Focus the first thing inside, once the panel exists.
  useEffect(() => {
    if (!open) return
    const panel = panelRef.current
    if (panel === null) return
    const first = panel.querySelector<HTMLElement>(FOCUSABLE)
    ;(first ?? panel).focus()
  }, [open])

  // The page behind must not scroll while a modal is over it.
  useEffect(() => {
    if (!open) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [open])

  const onKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
        return
      }
      if (event.key !== 'Tab') return
      const panel = panelRef.current
      if (panel === null) return
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (element) => element.offsetParent !== null,
      )
      if (focusable.length === 0) {
        event.preventDefault()
        panel.focus()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement
      if (event.shiftKey && (active === first || !panel.contains(active))) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first?.focus()
      }
    },
    [onClose],
  )

  if (!open) return null
  return (
    <div className="dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={onKeyDown}>
      <div className="panel dialog-panel" ref={panelRef} tabIndex={-1}>
        <div className="panel-head">
          <h2 className="panel-title" id={titleId}>
            {title}
          </h2>
        </div>
        <div className="panel-body">{children}</div>
        {actions !== undefined && <div className="panel-body dialog-actions">{actions}</div>}
      </div>
    </div>
  )
}

export interface ConfirmDialogProps {
  open: boolean
  title: string
  body?: string
  confirmLabel: string
  /** The label while the action runs, so the button can say what is happening. */
  busyLabel?: string
  busy?: boolean
  /** Destroys something: the confirm button is the danger one. */
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  busyLabel,
  busy = false,
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const { t } = useTranslation()
  return (
    <Dialog
      open={open}
      title={title}
      onClose={onCancel}
      actions={
        <>
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={busy}>
            {busy && busyLabel !== undefined ? busyLabel : confirmLabel}
          </Button>
        </>
      }
    >
      {body !== undefined && <p className="muted">{body}</p>}
    </Dialog>
  )
}
