/**
 * The dispatch screen's state, in one bundle.
 *
 * The four hooks below own one part each (the stock it reads, the line being
 * written, the header and the send, the keyboard), and the panels draw from this
 * bundle rather than from a dozen props each, so a panel and the hook behind it
 * cannot drift apart.
 */
import type { RefObject } from 'react'
import type { useDispatchEntry } from './useDispatchEntry'
import type { useDispatchKeys } from './useDispatchKeys'
import type { useDispatchStock } from './useDispatchStock'
import type { useDispatchSubmit } from './useDispatchSubmit'

export interface DispatchRefs {
  item: RefObject<HTMLInputElement | null>
  qty: RefObject<HTMLInputElement | null>
  destination: RefObject<HTMLSelectElement | null>
  /** The chamber and batch steps are lists of buttons: the arrows walk these. */
  steps: RefObject<Array<HTMLButtonElement | null>>
  /** The step screen itself takes the focus, or a key pressed there goes nowhere. */
  stepScreen: RefObject<HTMLDivElement | null>
}

export interface DispatchState {
  stock: ReturnType<typeof useDispatchStock>
  entry: ReturnType<typeof useDispatchEntry>
  submit: ReturnType<typeof useDispatchSubmit>
  keys: ReturnType<typeof useDispatchKeys>
  refs: DispatchRefs
  /** The interface's language, so a name is drawn in the language he reads. */
  arabic: boolean
  /** The server's approval threshold, carried on the session. */
  cartonThreshold: number
  onOpenOutbox: () => void
}
