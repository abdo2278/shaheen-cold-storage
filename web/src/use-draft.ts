/**
 * A form that survives a refresh, a wrong tap on Back, or the browser being
 * killed by a low battery on a shop phone.
 *
 * The values live in `sessionStorage`, which belongs to one tab and one session:
 * closing the tab is the person saying they are done, so the draft goes with it,
 * and two tabs writing permits cannot overwrite each other. It is cleared when the
 * save succeeds, because a draft that outlives its record offers to recreate work
 * that already exists.
 *
 * Every access is wrapped: a browser in private mode, or one with storage full,
 * must lose the draft rather than the screen.
 */
import { useEffect, useRef } from 'react'

const PREFIX = 'shaheen.draft.'

export function draftKey(name: string): string {
  return `${PREFIX}${name}`
}

export function readDraft<T>(name: string): T | null {
  try {
    const raw = window.sessionStorage.getItem(draftKey(name))
    if (raw === null) return null
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

export function writeDraft<T>(name: string, value: T): void {
  try {
    window.sessionStorage.setItem(draftKey(name), JSON.stringify(value))
  } catch {
    // No storage, or no room for it: the form still works, it just forgets.
  }
}

export function clearDraft(name: string): void {
  try {
    window.sessionStorage.removeItem(draftKey(name))
  } catch {
    // Nothing to do: there is no draft to clear.
  }
}

/**
 * Keep `value` in the session while the form is open, and hand back what was
 * there when the form opened. `restore` runs once, on mount.
 */
export function useDraft<T>(name: string, value: T, restore: (draft: T) => void): void {
  const restoreRef = useRef(restore)
  restoreRef.current = restore
  const restored = useRef(false)

  useEffect(() => {
    if (name === '') return
    if (restored.current) return
    restored.current = true
    const draft = readDraft<T>(name)
    if (draft !== null) restoreRef.current(draft)
  }, [name])

  useEffect(() => {
    if (name === '') return
    const timer = window.setTimeout(() => writeDraft(name, value), 300)
    return () => window.clearTimeout(timer)
  }, [name, value])
}
