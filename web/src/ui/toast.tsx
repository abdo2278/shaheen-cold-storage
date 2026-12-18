/**
 * Toasts: one line that says what just happened, and gets out of the way.
 *
 * A screen shows one after a save, an approval, a reversal, an import or a
 * backup, so the answer is somewhere the eye already is rather than a line that
 * appeared at the top of a page the user has scrolled past. The region is
 * `aria-live="polite"`, so a reader hears it once without being interrupted.
 *
 * The list itself is three pure functions, which is what the unit tests cover;
 * the provider only owns the timers.
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'

export type ToastTone = 'ok' | 'bad' | 'neutral'

export interface ToastAction {
  label: string
  onAction: () => void
}

export interface ToastItem {
  id: string
  message: string
  tone: ToastTone
  action?: ToastAction
  /** How long it stays. Five seconds unless a caller says otherwise. */
  durationMs: number
}

export const TOAST_MS = 5000

export function addToast(list: ToastItem[], item: ToastItem): ToastItem[] {
  return [...list, item]
}

export function removeToast(list: ToastItem[], id: string): ToastItem[] {
  return list.filter((item) => item.id !== id)
}

/** What is still on screen after `now`: a toast lives exactly its duration. */
export function expireToasts(list: ToastWithExpiry[], now: number): ToastWithExpiry[] {
  return list.filter((item) => item.expiresAt > now)
}

export interface ToastWithExpiry extends ToastItem {
  expiresAt: number
}

interface ToastApi {
  show: (message: string, options?: { tone?: ToastTone; action?: ToastAction; durationMs?: number }) => void
  dismiss: (id: string) => void
}

const ToastContext = createContext<ToastApi | null>(null)

let counter = 0

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastWithExpiry[]>([])
  const timers = useRef(new Map<string, number>())

  const dismiss = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
    const timer = timers.current.get(id)
    if (timer !== undefined) {
      window.clearTimeout(timer)
      timers.current.delete(id)
    }
  }, [])

  const show = useCallback<ToastApi['show']>(
    (message, options) => {
      counter += 1
      const id = `toast-${counter}`
      const durationMs = options?.durationMs ?? TOAST_MS
      const item: ToastWithExpiry = {
        id,
        message,
        tone: options?.tone ?? 'ok',
        ...(options?.action === undefined ? {} : { action: options.action }),
        durationMs,
        expiresAt: Date.now() + durationMs,
      }
      setToasts((current) => [...current, item])
      const timer = window.setTimeout(() => dismiss(id), durationMs)
      timers.current.set(id, timer)
    },
    [dismiss],
  )

  const api = useMemo<ToastApi>(() => ({ show, dismiss }), [show, dismiss])

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-stack" role="status" aria-live="polite" aria-atomic="false">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast toast-${toast.tone}`}>
            <span className="toast-text">{toast.message}</span>
            {toast.action !== undefined && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  toast.action?.onAction()
                  dismiss(toast.id)
                }}
              >
                {toast.action.label}
              </button>
            )}
            <button type="button" className="iconbtn toast-close" aria-label="×" onClick={() => dismiss(toast.id)}>
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

/**
 * The way a screen shows a toast. Outside a provider it does nothing, so a
 * component can be rendered in a test or in the gallery without one.
 */
export function useToast(): ToastApi {
  const api = useContext(ToastContext)
  return (
    api ?? {
      show: () => undefined,
      dismiss: () => undefined,
    }
  )
}
