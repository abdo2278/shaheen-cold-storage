/**
 * Two things the History API has to know about, kept together because both of
 * them are about leaving: leaving a layer, and leaving unsaved work.
 *
 * `useHistoryLayer` gives an open layer (the More sheet, a menu, a dialog, a
 * detail panel) its own history entry, so the phone's back gesture closes it
 * before it goes anywhere else. It is the same trick a native app uses: the
 * gesture pops one thing at a time.
 *
 * `useUnsavedGuard` marks a screen as holding an edited form. The shell asks
 * before it navigates away, the browser asks before a reload or a close, and a
 * Back press that would leave the screen is answered by putting the screen back.
 */
import { useEffect, useRef } from 'react'

/**
 * One history entry per open layer. `id` names the layer so two layers that are
 * open at once do not close each other.
 */
export function useHistoryLayer(open: boolean, id: string, onClose: () => void): void {
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    if (!open) return
    const before = window.history.state as Record<string, unknown> | null
    if (before?.layer !== id) {
      window.history.pushState({ ...(before ?? {}), layer: id }, '')
    }
    function onPop(event: PopStateEvent): void {
      const state = event.state as { layer?: string } | null
      if (state?.layer !== id) closeRef.current()
    }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      // Closed from the screen rather than with the Back button: take the entry
      // that was pushed for it back, so the next Back press is not swallowed.
      const now = window.history.state as { layer?: string } | null
      if (now?.layer === id) window.history.back()
    }
  }, [open, id])
}

/**
 * How many screens are holding an edited form. A count rather than a flag
 * because one screen can be asked about from more than one place.
 */
let dirtyScreens = 0

/** Marks this screen as holding an edited form while `dirty` is true. */
export function useUnsavedGuard(dirty: boolean): void {
  useEffect(() => {
    if (!dirty) return
    dirtyScreens += 1
    function beforeUnload(event: BeforeUnloadEvent): void {
      event.preventDefault()
      // The browser draws its own wording; this is the only way to ask at all.
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', beforeUnload)
    return () => {
      dirtyScreens -= 1
      window.removeEventListener('beforeunload', beforeUnload)
    }
  }, [dirty])
}

export function hasUnsavedChanges(): boolean {
  return dirtyScreens > 0
}

/**
 * The question itself. `window.confirm` is the browser's own dialog, which is
 * what a Back press can be answered with today; the shared ConfirmDialog from
 * the component library replaces it when the screens are migrated to it.
 */
export function confirmLeave(message: string): boolean {
  return window.confirm(message)
}
