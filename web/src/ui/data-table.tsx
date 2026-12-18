/**
 * The table every list already draws by hand, in one place.
 *
 * This is a thin wrapper on purpose: it renders the same `table-scroll` /
 * `data-table` markup the screens render today, so a list can be moved onto it
 * without a pixel moving. The column-priority card layout for phones arrives
 * with the responsive pass, which replaces the body of this component rather
 * than the lists that use it.
 */
import type { ReactNode } from 'react'

export interface DataTableColumn<Row> {
  key: string
  label: ReactNode
  render: (row: Row) => ReactNode
  /** Numbers sit at the end of the line in both directions. */
  numeric?: boolean
  /** A cell that is a control, not a value: never truncated. */
  actions?: boolean
}

export interface DataTableProps<Row> {
  columns: Array<DataTableColumn<Row>>
  rows: Row[]
  rowKey: (row: Row) => string
  /** The whole row is a target, as it is on the screens that open a record. */
  onRowClick?: (row: Row) => void
  /** The row that is open, marked for a reader as well as for the eye. */
  selectedKey?: string | null
  /** A caption for a reader; the screens show their own title above the table. */
  caption?: string
  /** Shown instead of the body when there is nothing to draw. */
  empty?: ReactNode
}

export function DataTable<Row>({
  columns,
  rows,
  rowKey,
  onRowClick,
  selectedKey = null,
  caption,
  empty,
}: DataTableProps<Row>) {
  if (rows.length === 0 && empty !== undefined) return <>{empty}</>
  return (
    <div className="table-scroll">
      <table className="data-table">
        {caption !== undefined && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} className={column.numeric === true ? 'num' : undefined}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const key = rowKey(row)
            return (
              <tr
                key={key}
                aria-selected={selectedKey === null ? undefined : selectedKey === key}
                onClick={onRowClick === undefined ? undefined : () => onRowClick(row)}
              >
                {columns.map((column) => (
                  <td key={column.key} className={column.numeric === true ? 'num' : undefined}>
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
