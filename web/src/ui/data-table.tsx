/**
 * The table every list draws, in the shape the width allows.
 *
 * On a desk (900px and wider) it is a real table: a sticky header, a sticky
 * first column, and the row's actions in the last column. On a phone the same
 * rows are cards: the primary column is the card's title, up to three secondary
 * values follow as labelled lines, everything marked `extra` sits behind a
 * Details toggle, and the row's actions are a button row at the end of the card.
 * The whole card is the tap target where the table row was.
 *
 * A column declares what it is worth, not where it goes:
 *   primary   - the name of the thing, one per table (the card's title)
 *   secondary - the two or three facts a person scans for
 *   extra     - the rest, on the desk always and on a phone on request
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Download } from 'lucide-react'

export type ColumnPriority = 'primary' | 'secondary' | 'extra'

export interface DataTableColumn<Row> {
  key: string
  label: string
  priority: ColumnPriority
  render: (row: Row) => ReactNode
  /**
   * What the card shows instead of `render`, when a cell that is a link on a
   * desk must be plain text on a card: a card that opens the record is already
   * a button, and a button inside it cannot be pressed.
   */
  renderCard?: (row: Row) => ReactNode
  /** Numbers sit at the end of the line in both directions. */
  numeric?: boolean
  /**
   * A class for this column's head and body cells, for a column that must keep
   * a minimum size whatever the width beside it, such as a status pill.
   */
  cellClassName?: string
  /**
   * On a card the value takes a line of its own, under the labelled lines and
   * without a label: for a control that needs the whole width, such as a
   * settings row's input.
   */
  block?: boolean
}

/**
 * The checkbox column, for a list that acts on several rows at once.
 *
 * The desk table gets a leading tick column with a select-all box in its head;
 * a card gets the same box above its title, and clicking it never opens the
 * record. The caller owns the set, so selection survives a reload of the rows.
 */
export interface DataTableSelection<Row> {
  selected: Set<string>
  onToggle: (key: string) => void
  onToggleAll: () => void
  allSelected: boolean
  /** The row box has no text of its own, so it is named for a screen reader. */
  rowLabel: (row: Row) => string
  allLabel: string
}

export interface DataTableProps<Row> {
  columns: Array<DataTableColumn<Row>>
  rows: Row[]
  rowKey: (row: Row, index: number) => string
  selection?: DataTableSelection<Row>
  /** The whole row, or the whole card, is the target that opens the record. */
  onRowClick?: (row: Row) => void
  selectedKey?: string | null
  caption?: string
  empty?: ReactNode
  /** The row's own buttons: a column on a desk, a button row on a card. */
  rowActions?: (row: Row) => ReactNode
  /** A class for the row itself, for a row that is outside the current filter. */
  rowClassName?: (row: Row) => string | undefined
  /** A list that is not tabular data (a settings form) draws no column names. */
  hideHeader?: boolean
}

/** True while the viewport is at least `query` wide. */
function useMinWidth(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const list = window.matchMedia(query)
    const update = () => setMatches(list.matches)
    update()
    list.addEventListener('change', update)
    return () => list.removeEventListener('change', update)
  }, [query])
  return matches
}

/**
 * A wide table says it can be scrolled only when it can: the shadow is added
 * when scrollWidth is larger than clientWidth, and removed when it is not. A
 * shadow on a table that already fits would be a false affordance.
 */
export function ScrollBox({
  children,
  className,
  hidden,
}: {
  children: ReactNode
  className?: string
  hidden?: boolean
}) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [overflowing, setOverflowing] = useState(false)
  useEffect(() => {
    const element = ref.current
    if (element === null) return
    const measure = () => setOverflowing(element.scrollWidth > element.clientWidth + 1)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    for (const child of Array.from(element.children)) observer.observe(child)
    return () => observer.disconnect()
  }, [children])
  return (
    <div
      ref={ref}
      hidden={hidden}
      className={['table-scroll', overflowing ? 'is-scrollable' : '', className ?? ''].filter((value) => value !== '').join(' ')}
    >
      {children}
    </div>
  )
}

/** The classes a column puts on its head and body cells. */
function cellClass<Row>(column: DataTableColumn<Row>): string | undefined {
  const classes = [column.numeric === true ? 'num' : '', column.cellClassName ?? ''].filter(
    (value) => value !== '',
  )
  return classes.length === 0 ? undefined : classes.join(' ')
}

export function DataTable<Row>({
  columns,
  rows,
  rowKey,
  onRowClick,
  selectedKey = null,
  caption,
  empty,
  rowActions,
  rowClassName,
  selection,
  hideHeader = false,
}: DataTableProps<Row>) {
  // The desk table starts at the same 900px the shell switches layouts at.
  const desk = useMinWidth('(min-width: 900px)')
  const { t } = useTranslation()
  const tableRef = useRef<HTMLTableElement | null>(null)
  const [compact, setCompact] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('shaheen.tableDensity') === 'compact'
    } catch {
      return false
    }
  })
  const toggleDensity = () => {
    setCompact((was) => {
      const next = !was
      try {
        window.localStorage.setItem('shaheen.tableDensity', next ? 'compact' : 'comfortable')
      } catch {
        /* ignore storage errors */
      }
      return next
    })
  }

  const exportCsv = () => {
    const table = tableRef.current
    if (table === null) return
    const escapeCell = (raw: string) => {
      const clean = raw.replace(/\s+/g, ' ').trim()
      return /[",\n\r]/.test(clean) ? `"${clean.replace(/"/g, '""')}"` : clean
    }
    const extractRow = (tr: HTMLTableRowElement) =>
      Array.from(tr.cells)
        .filter((cell) => !cell.classList.contains('col-tick') && !cell.classList.contains('cell-end'))
        .map((cell) => escapeCell(cell.textContent ?? ''))
        .join(',')
    const lines: string[] = []
    const headRow = table.tHead?.rows[0]
    if (headRow !== undefined) lines.push(extractRow(headRow))
    for (const body of Array.from(table.tBodies)) {
      for (const tr of Array.from(body.rows)) lines.push(extractRow(tr))
    }
    // UTF-8 BOM keeps Arabic readable when opened directly in Microsoft Excel.
    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    const slug = (caption ?? 'export').replace(/[^\w\u0600-\u06FF-]+/g, '-').slice(0, 40) || 'export'
    link.href = url
    link.download = `${slug}-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  if (rows.length === 0 && empty !== undefined) return <>{empty}</>

  if (!desk) {
    const primary = columns.find((column) => column.priority === 'primary') ?? columns[0]
    const cardCell = (column: DataTableColumn<Row>, row: Row) => (column.renderCard ?? column.render)(row)
    const blocks = columns.filter((column) => column.block === true)
    const secondary = columns
      .filter((column) => column.priority === 'secondary' && column.block !== true)
      .slice(0, 3)
    const extra = columns.filter(
      (column) =>
        column.priority === 'extra' && column !== primary && column.block !== true && !secondary.includes(column),
    )
    return (
      <ul className="card-list">
        {rows.map((row, index) => {
          const key = rowKey(row, index)
          return (
            <li
              key={key}
              className={[
                'data-card',
                selection === undefined ? '' : 'data-card-has-pick',
                selectedKey === key ? 'data-card-current' : '',
                rowClassName === undefined ? '' : rowClassName(row),
              ]
                .filter((value) => value !== '')
                .join(' ')}
              aria-current={selectedKey === key ? 'true' : undefined}
            >
              {selection !== undefined && (
                <span className="data-card-pick">
                  <input
                    type="checkbox"
                    checked={selection.selected.has(key)}
                    aria-label={selection.rowLabel(row)}
                    onChange={() => selection.onToggle(key)}
                  />
                </span>
              )}
              <div
                className="data-card-main"
                {...(onRowClick === undefined
                  ? {}
                  : {
                      role: 'button',
                      tabIndex: 0,
                      onClick: () => onRowClick(row),
                      onKeyDown: (event: React.KeyboardEvent) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          onRowClick(row)
                        }
                      },
                    })}
              >
                <div className="data-card-head">
                  <span className="data-card-title">{primary === undefined ? null : cardCell(primary, row)}</span>
                </div>
                {secondary.map((column) => (
                  <div className="data-card-line" key={column.key}>
                    <span className="data-card-label">{column.label}</span>
                    <span className={column.numeric === true ? 'num' : undefined}>{cardCell(column, row)}</span>
                  </div>
                ))}
                {blocks.map((column) => (
                  <div className="data-card-block" key={column.key}>
                    {cardCell(column, row)}
                  </div>
                ))}
              </div>
              {extra.length > 0 && (
                <details className="data-card-details">
                  <summary>{t('common.details')}</summary>
                  {extra.map((column) => (
                    <div className="data-card-line" key={column.key}>
                      <span className="data-card-label">{column.label}</span>
                      <span className={column.numeric === true ? 'num' : undefined}>{cardCell(column, row)}</span>
                    </div>
                  ))}
                </details>
              )}
              {rowActions !== undefined && (
                <div
                  className="data-card-actions"
                  onClick={(event) => event.stopPropagation()}
                  onKeyDown={(event) => event.stopPropagation()}
                >
                  {rowActions(row)}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <div className="data-table-wrap">
      {!hideHeader && rows.length > 0 && (
        <div className="data-table-density">
          <button type="button" className="btn btn-ghost btn-sm" onClick={exportCsv}>
            <Download size={14} aria-hidden="true" />
            {t('common.exportCsv')}
          </button>
          {rows.length > 5 && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-pressed={compact}
              onClick={toggleDensity}
            >
              {compact ? t('common.densityComfortable') : t('common.densityCompact')}
            </button>
          )}
        </div>
      )}
      <ScrollBox>
        <table ref={tableRef} className={compact ? 'data-table data-table-sticky data-table-compact' : 'data-table data-table-sticky'}>
        {caption !== undefined && <caption className="sr-only">{caption}</caption>}
        {(selection !== undefined || !hideHeader) && (
          <thead>
            <tr>
              {selection !== undefined && (
                <th className="col-tick">
                  <input
                    type="checkbox"
                    aria-label={selection.allLabel}
                    checked={selection.allSelected}
                    onChange={selection.onToggleAll}
                  />
                </th>
              )}
              {!hideHeader &&
                columns.map((column) => (
                  <th key={column.key} className={cellClass(column)}>
                    {column.label}
                  </th>
                ))}
              {!hideHeader && rowActions !== undefined && <th className="cell-end" />}
            </tr>
          </thead>
        )}
        <tbody>
          {rows.map((row, index) => {
            const key = rowKey(row, index)
            return (
              <tr
                key={key}
                className={rowClassName === undefined ? undefined : rowClassName(row)}
                aria-selected={selectedKey === null ? undefined : selectedKey === key}
                onClick={onRowClick === undefined ? undefined : () => onRowClick(row)}
              >
                {selection !== undefined && (
                  <td className="col-tick" onClick={(event) => event.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={selection.selected.has(key)}
                      aria-label={selection.rowLabel(row)}
                      onChange={() => selection.onToggle(key)}
                    />
                  </td>
                )}
                {columns.map((column) => (
                  <td key={column.key} className={cellClass(column)}>
                    {column.render(row)}
                  </td>
                ))}
                {rowActions !== undefined && (
                  <td className="cell-end" onClick={(event) => event.stopPropagation()}>
                    {rowActions(row)}
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
      </ScrollBox>
    </div>
  )
}
