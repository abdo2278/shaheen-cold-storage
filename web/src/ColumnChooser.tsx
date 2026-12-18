/**
 * The column chooser a desk table carries in its toolbar.
 *
 * It is a small popover of checkboxes, one per column, and it refuses to turn
 * the last visible one off: a table with no columns answers nothing. The choice
 * is remembered per screen by `columns.ts`.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Columns3 } from 'lucide-react'
import { readHiddenColumns, writeHiddenColumns } from './columns'
import { Button } from './ui'

export function useColumnChoice(screen: string, known: readonly string[]): [string[], (hidden: string[]) => void] {
  const [hidden, setHidden] = useState<string[]>(() => readHiddenColumns(screen, known))
  const change = useCallback(
    (next: string[]) => {
      setHidden(next)
      writeHiddenColumns(screen, next)
    },
    [screen],
  )
  return [hidden, change]
}

export function ColumnChooser({
  columns,
  hidden,
  onChange,
}: {
  columns: Array<{ key: string; label: string }>
  hidden: string[]
  onChange: (hidden: string[]) => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    function away(event: MouseEvent) {
      if (box.current !== null && !box.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])

  const visible = columns.filter((column) => !hidden.includes(column.key))

  return (
    <div className="column-chooser" ref={box}>
      <Button variant="ghost" size="sm" type="button" aria-expanded={open} onClick={() => setOpen((was) => !was)}>
        <Columns3 size={16} aria-hidden="true" />
        {t('columns.open')}
      </Button>
      {open && (
        <div className="column-chooser-panel" role="group" aria-label={t('columns.open')}>
          {columns.map((column) => {
            const on = !hidden.includes(column.key)
            const last = on && visible.length === 1
            return (
              <label key={column.key} className="column-chooser-row">
                <input
                  type="checkbox"
                  checked={on}
                  disabled={last}
                  onChange={() => {
                    const next = on ? [...hidden, column.key] : hidden.filter((key) => key !== column.key)
                    onChange(next)
                  }}
                />
                <span>{column.label}</span>
              </label>
            )
          })}
        </div>
      )}
    </div>
  )
}
