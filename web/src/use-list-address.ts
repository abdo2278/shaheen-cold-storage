/**
 * Keeps one list's filters, sort and page in the address, and remembers them.
 *
 * The list owns its state in `useState` as it always did; this hook is the part
 * that writes it into the bar with `replaceState` - so the back button still
 * walks screens rather than every keystroke in a filter box - and into the
 * screen's memory for the next time it opens with nothing in the address.
 */
import { useEffect, useMemo } from 'react'
import {
  openingListState,
  rememberListState,
  withListState,
  type ListSpec,
  type ListState,
} from './list-state'

/** The state this list opens with: the address, then the memory, then nothing. */
export function useOpeningListState(screen: string, spec: ListSpec): ListState {
  // Read once, on mount: after that the list owns its state and the hook below
  // writes it back out.
  return useMemo(() => openingListState(screen, window.location.search, spec), [screen, spec])
}

export function useListAddress(screen: string, spec: ListSpec, state: ListState): void {
  const serialised = JSON.stringify(state)
  useEffect(() => {
    const next = withListState(window.location.search, state, spec)
    if (next !== window.location.search) {
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${next}${window.location.hash}`)
    }
    rememberListState(screen, state)
    // `serialised` stands for the state: the object is rebuilt every render.
  }, [screen, spec, serialised])
}
