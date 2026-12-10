/**
 * The keyboard model of the permit entry screen, as plain functions.
 *
 * The screen keeps the state and does the work; this file only answers two
 * questions, so they can be tested without a browser: which items does what was
 * typed open, and what does this key mean right now. Nothing here is required to
 * use the screen: every control it describes still answers a click.
 */

export interface PickableItem {
  itemCode: string
  itemName: string
  itemNameEn: string
}

/** Items that a code (from its start) or part of a name opens, at most eight. */
export function matchItems<T extends PickableItem>(items: T[], typed: string): T[] {
  const text = typed.trim().toLowerCase()
  if (text === '') return []
  return items
    .filter(
      (option) =>
        option.itemCode.toLowerCase().startsWith(text) ||
        option.itemName.toLowerCase().includes(text) ||
        option.itemNameEn.toLowerCase().includes(text),
    )
    .slice(0, 8)
}

/** Move a cursor by one, wrapping at both ends. */
export function wrapCursor(current: number, count: number, step: 1 | -1): number {
  if (count <= 0) return 0
  return (current + step + count) % count
}

export type KeyAction =
  | 'save'
  | 'header'
  | 'toItemField'
  | 'editLine'
  | 'removeLine'
  | 'stepNext'
  | 'stepPrev'
  | 'stepChoose'
  | 'lineNext'
  | 'linePrev'
  | 'none'

export interface KeyContext {
  key: string
  ctrl: boolean
  shift?: boolean
  /** The focus is in an input, select or textarea. */
  inText: boolean
  /** The focus is the item field itself. */
  onItemField: boolean
  /** The item field has nothing typed in it. */
  itemBoxEmpty: boolean
  lineCount: number
  /** A chamber or batch list is on screen, with this many rows. */
  stepRows: number
}

export function decideKey(c: KeyContext): KeyAction {
  if (c.ctrl && c.key === 'Enter') return 'save'
  // F8 has no job in Chrome, Edge or Firefox. Ctrl+H is History in all three, so it
  // cannot be the header key. Shift+Tab from the item field is the second route and
  // needs no shortcut at all.
  if (c.key === 'F8') return 'header'
  if (c.key === 'Tab' && c.shift && c.onItemField) return 'header'
  if (c.key === 'Escape') return c.inText && !c.onItemField ? 'toItemField' : 'none'
  if (c.key === 'F2') return 'editLine'
  if (c.key === 'Delete' && c.lineCount > 0 && (!c.inText || c.itemBoxEmpty)) return 'removeLine'
  if (c.inText) return 'none'
  if (c.stepRows > 0) {
    if (c.key === 'ArrowDown') return 'stepNext'
    if (c.key === 'ArrowUp') return 'stepPrev'
    if (c.key === 'Enter') return 'stepChoose'
  }
  if (c.key === 'ArrowDown' && c.lineCount > 0) return 'lineNext'
  if (c.key === 'ArrowUp' && c.lineCount > 0) return 'linePrev'
  return 'none'
}

/** Why a line cannot be written yet, as the key of the sentence that names it. */
export function missingLine(state: {
  hasBatch: boolean
  qty: number
  qtyTyped: boolean
  over: boolean
}): 'over' | 'qty' | 'item' | '' {
  if (state.hasBatch && state.qty > 0 && state.over) return 'over'
  if (state.hasBatch && state.qty <= 0) return 'qty'
  if (!state.hasBatch && state.qtyTyped) return 'item'
  return ''
}
