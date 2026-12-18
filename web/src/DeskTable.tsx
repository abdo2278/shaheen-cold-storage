/**
 * A desk table with a column chooser over it.
 *
 * The DataTable already draws a table on a desk and cards on a phone; this adds
 * the one thing a wide screen needs and a narrow one does not: the office hides
 * the columns it does not read, and the choice is remembered for that screen.
 * On a phone the chooser is not drawn and nothing is hidden, because a card is
 * not a row of columns and the field it drops is a field the reader wanted.
 */
import type { ReactNode } from 'react'
import { useIsDesk } from './app/useViewport'
import { ColumnChooser, useColumnChoice } from './ColumnChooser'
import { visibleColumns } from './columns'
import { DataTable, type DataTableColumn, type DataTableProps } from './ui'

export function DeskTable<Row>({
  screen,
  columns,
  toolbar,
  ...rest
}: { screen: string; toolbar?: ReactNode } & DataTableProps<Row>) {
  const desk = useIsDesk()
  const keys = columns.map((column) => column.key)
  const [hidden, setHidden] = useColumnChoice(screen, keys)
  const shown = desk ? visibleColumns(columns, hidden, (column: DataTableColumn<Row>) => column.key) : columns
  const choices = columns.map((column) => ({ key: column.key, label: column.label }))

  return (
    <>
      {desk && (
        <div className="table-tools no-print">
          {toolbar}
          <ColumnChooser columns={choices} hidden={hidden} onChange={setHidden} />
        </div>
      )}
      {!desk && toolbar !== undefined && <div className="table-tools no-print">{toolbar}</div>}
      <DataTable {...rest} columns={shown} />
    </>
  )
}
