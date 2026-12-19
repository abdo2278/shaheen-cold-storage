/**
 * The furniture of the printed sheet: the ruled key-value block, the phone's
 * card stack, one day's movement table, and the titled block every section sits
 * in.
 *
 * It wears the permit's own frame (src/lib/print-layout.ts): section titles with
 * the accent bar, a bordered table with a dark header row and a bold totals row.
 * The values are the reports'; only the surface is shared.
 */
import { Fragment, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ScrollBox, formatDate, formatQty } from '../ui'
import { rowClass, sumOf, useTable } from '../table-tools'
import type { DispatchDailyReport } from '../api'

/** A label and its value in the ruled key-value block; two pairs to a row. */
export function Facts({ pairs }: { pairs: Array<[string, ReactNode]> }) {
  const rows: Array<Array<[string, ReactNode]>> = []
  for (let index = 0; index < pairs.length; index += 2) rows.push(pairs.slice(index, index + 2))
  return (
    <ScrollBox>
      <table className="rdoc-facts">
        <tbody>
          {rows.map((row) => (
            <tr key={row.map(([label]) => label).join('|')}>
              {row.map(([label, value]) => (
                <Fragment key={label}>
                  <th scope="row">{label}</th>
                  <td>{value}</td>
                </Fragment>
              ))}
              {row.length === 1 && (
                <>
                  <th scope="row" aria-hidden="true" />
                  <td aria-hidden="true" />
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollBox>
  )
}

export type StackLine = {
  key: string
  title: ReactNode
  sub?: ReactNode
  cells: Array<[string, ReactNode]>
}

/** The phone's copy of a table: one row as one card, the same fields in order. */
export function Stack({ lines }: { lines: StackLine[] }) {
  return (
    <ul className="list-plain rdoc-stack">
      {lines.map((line) => (
        <li key={line.key}>
          <div className="ci-main">
            <span>{line.title}</span>
            {line.sub !== undefined && (
              <span className="inline-note" dir="ltr">
                {line.sub}
              </span>
            )}
          </div>
          <dl>
            {line.cells.map(([label, value]) => (
              <Fragment key={label}>
                <dt>{label}</dt>
                <dd dir="ltr">{value}</dd>
              </Fragment>
            ))}
          </dl>
        </li>
      ))}
    </ul>
  )
}

/** One day's movement: the table on paper, the same rows as cards on a phone. */
export function DayTable({ sheet }: { sheet: DispatchDailyReport }) {
  const { t } = useTranslation()
  const table = useTable(sheet.rows, (row) =>
    [row.itemNameAr, row.itemCode, row.productionDate, formatDate(row.productionDate)].join(' '),
  )
  return (
    <>
      {table.tools}
      <ScrollBox>
        <table className="rdoc-table rdoc-table-desk">
          <colgroup>
            <col className="w-26" />
            <col className="w-18" />
            <col className="w-14" />
            <col className="w-14" />
            <col className="w-14" />
            <col className="w-14" />
          </colgroup>
          <thead>
            <tr>
              <th>{t('admin.reports.daily.item')}</th>
              <th>{t('admin.reports.produced')}</th>
              <th className="rdoc-num">{t('admin.reports.daily.inflow')}</th>
              <th className="rdoc-num">{t('admin.reports.daily.outflow')}</th>
              <th className="rdoc-num">{t('admin.reports.daily.returned')}</th>
              <th className="rdoc-num">{t('admin.reports.daily.total')}</th>
            </tr>
          </thead>
          <tbody>
            {table.visible.map(({ row, offPage }) => (
              <tr key={`${row.itemCode}-${row.productionDate}`} className={rowClass(offPage)}>
                <td>
                  {row.itemNameAr}
                  {'\u00a0'}
                  <span className="u-user" dir="ltr">
                    {row.itemCode}
                  </span>
                </td>
                <td dir="ltr">{formatDate(row.productionDate)}</td>
                <td className="rdoc-num" dir="ltr">
                  {formatQty(row.inflow)}
                </td>
                <td className="rdoc-num" dir="ltr">
                  {formatQty(row.outflow)}
                </td>
                <td className="rdoc-num" dir="ltr">
                  {formatQty(row.returned)}
                </td>
                <td className="rdoc-num" dir="ltr">
                  {formatQty(row.total)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2}>{table.filtered ? t('repdoc.sumShown') : t('admin.reports.daily.sum')}</td>
              <td className="rdoc-num" dir="ltr">
                {formatQty(sumOf(table.found, (row) => Number(row.inflow)))}
              </td>
              <td className="rdoc-num" dir="ltr">
                {formatQty(sumOf(table.found, (row) => Number(row.outflow)))}
              </td>
              <td className="rdoc-num" dir="ltr">
                {formatQty(sumOf(table.found, (row) => Number(row.returned)))}
              </td>
              <td className="rdoc-num" dir="ltr">
                {formatQty(sumOf(table.found, (row) => Number(row.total)))}
              </td>
            </tr>
          </tfoot>
        </table>
      </ScrollBox>
      <Stack
        lines={table.visible
          .filter((entry) => !entry.offPage)
          .map(({ row }) => ({
            key: `${row.itemCode}-${row.productionDate}`,
            title: row.itemNameAr,
            sub: row.itemCode,
            cells: [
              [t('admin.reports.produced'), formatDate(row.productionDate)],
              [t('admin.reports.daily.inflow'), formatQty(row.inflow)],
              [t('admin.reports.daily.outflow'), formatQty(row.outflow)],
              [t('admin.reports.daily.returned'), formatQty(row.returned)],
              [t('admin.reports.daily.total'), formatQty(row.total)],
            ],
          }))}
      />
    </>
  )
}

/**
 * One titled block of the sheet.
 *
 * Every block carries its own print action: he reads a report a section at a
 * time and does not want paper holding sections he did not ask for. The section
 * prints alone, under the document's own header, so the page still says which
 * report it is and which period it covers.
 */
export function Block({
  id,
  title,
  lead,
  newPage = false,
  screenOnly = false,
  printOnly = null,
  printLabel,
  onPrint,
  children,
}: {
  id: string
  title: string
  lead?: string
  newPage?: boolean
  /** Screen furniture: the picker and the controls never reach paper. */
  screenOnly?: boolean
  /** The section the printer was asked for; null prints the whole sheet. */
  printOnly?: string | null
  printLabel?: string
  onPrint?: (id: string) => void
  children: ReactNode
}) {
  const classes = ['rdoc-block']
  if (newPage) classes.push('rdoc-break')
  if (screenOnly) classes.push('no-print')
  if (printOnly === id) classes.push('is-target')
  return (
    <section className={classes.join(' ')} data-print-section={id}>
      <div className="rdoc-block-title">
        <h2>{title}</h2>
        {!screenOnly && onPrint !== undefined && printLabel !== undefined && (
          <button
            type="button"
            className="rdoc-print-one no-print"
            aria-label={printLabel}
            title={printLabel}
            onClick={() => onPrint(id)}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
              <path
                d="M7 9V3h10v6M7 18H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        )}
      </div>
      {lead !== undefined && <p className="rdoc-lead">{lead}</p>}
      {children}
    </section>
  )
}
