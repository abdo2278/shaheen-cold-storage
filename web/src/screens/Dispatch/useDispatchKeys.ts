/**
 * The keyboard model of the entry row.
 *
 * Item field: type a code or the first letters of a name, arrow keys move, Enter
 * picks. Quantity: Enter on a complete line writes it and comes back to the item
 * field. F2 edits the line the cursor is on, Delete removes it, Ctrl+Enter saves,
 * Ctrl+H reaches the header, Esc comes back to the lines. None of it is required:
 * every control here still answers a click.
 */
import { useTranslation } from 'react-i18next'
import { decideKey, missingLine, wrapCursor } from '../../permit-keys'
import type { DispatchRefs } from './types'
import type { DispatchEntry } from './useDispatchEntry'
import type { DispatchStock } from './useDispatchStock'
import type { DispatchSubmit } from './useDispatchSubmit'

export function useDispatchKeys({
  stock,
  entry,
  submit,
  refs,
}: {
  stock: DispatchStock
  entry: DispatchEntry
  submit: DispatchSubmit
  refs: DispatchRefs
}) {
  const { t } = useTranslation()
  const {
    itemQuery,
    lines,
    lineCursor,
    setLineCursor,
    stepCursor,
    setStepCursor,
    incomplete,
    setIncomplete,
    overBalance,
    qty,
    qtyText,
    editLine,
    removeLine,
  } = entry
  const { itemId, batch } = stock
  const { permit, submit: send } = submit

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
    void send()
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement
    const live =
      itemId !== null && batch === null
        ? (refs.steps.current ?? []).filter(
            (element): element is HTMLButtonElement => element !== null && element !== undefined && element.isConnected,
          )
        : []
    const action = decideKey({
      key: event.key,
      ctrl: event.ctrlKey,
      shift: event.shiftKey,
      inText: target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA',
      onItemField: target === refs.item.current,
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
        refs.destination.current?.focus()
        return
      case 'toItemField':
        refs.item.current?.focus()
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

  return { onKeyDown, saveByKeyboard, missingPiece, incomplete }
}

export type DispatchKeys = ReturnType<typeof useDispatchKeys>
