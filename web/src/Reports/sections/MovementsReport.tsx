/**
 * الحركة: the ledger for a period, grouped by day, item, chamber, movement type
 * or destination, with the net of every figure on the totals row.
 */
import { useTranslation } from 'react-i18next'
import { ScrollBox, formatQty } from '../../ui'
import { rowClass, sumOf } from '../../table-tools'
import { Block, Stack } from '../sheet'
import type { SectionProps } from '../types'

export function MovementsReport({ run, print }: SectionProps) {
  const { t } = useTranslation()
  const { movementReport, movementsTable } = run
  const chartRows = movementReport === null
    ? []
    : [...movementsTable.found]
        .map((row) => ({
          key: row.key,
          label:
            movementReport.groupBy === 'type'
              ? t(`admin.reports.movementType.${row.key}`, { defaultValue: row.keyLabel })
              : row.keyLabel,
          inTotal: row.inflow + row.returned + row.adjustmentIn,
          outTotal: row.outflow + row.adjustmentOut,
        }))
        .filter((row) => row.inTotal > 0 || row.outTotal > 0)
        .sort((a, b) => b.inTotal + b.outTotal - (a.inTotal + a.outTotal))
        .slice(0, 8)
  const chartMax = chartRows.reduce((max, row) => Math.max(max, row.inTotal, row.outTotal), 1)

  return (
    <Block id="movements" title={t('admin.reports.movementsTitle')} {...print.blockPrint}>
      {movementReport === null ? (
        <p className="rdoc-empty">{t('repdoc.readHint')}</p>
      ) : movementReport.rows.length === 0 ? (
        <p className="rdoc-empty">{t('repdoc.empty')}</p>
      ) : (
        <>
          {chartRows.length > 0 && (
            <div className="rdoc-chart" aria-label={t('repdoc.chartMovements')}>
              <div className="rdoc-chart-head">
                <span className="rdoc-chart-title">{t('repdoc.chartMovements')}</span>
                <span className="rdoc-legend rdoc-legend-inline">
                  <span className="rdoc-legend-item">
                    <span className="rdoc-dot rdoc-dot-ok" aria-hidden="true" />
                    {t('admin.reports.inflow')}
                  </span>
                  <span className="rdoc-legend-item">
                    <span className="rdoc-dot rdoc-dot-bad" aria-hidden="true" />
                    {t('admin.reports.outflow')}
                  </span>
                </span>
              </div>
              <ul className="rdoc-bars">
                {chartRows.map((row) => (
                  <li key={row.key} className="rdoc-bar-row">
                    <span className="rdoc-bar-label" title={row.label}>{row.label}</span>
                    <div className="rdoc-bar-pair">
                      <svg className="rdoc-bar-svg" viewBox="0 0 100 14" preserveAspectRatio="none" aria-hidden="true">
                        <rect x={0} y={0} width={(row.inTotal / chartMax) * 100} height={6} rx={1.5} className="rdoc-bar-ok" />
                        <rect x={0} y={8} width={(row.outTotal / chartMax) * 100} height={6} rx={1.5} className="rdoc-bar-bad" />
                      </svg>
                    </div>
                    <span className="rdoc-bar-nums" dir="ltr">
                      <span className="rdoc-num-ok">+{formatQty(row.inTotal)}</span>
                      {' / '}
                      <span className="rdoc-num-bad">-{formatQty(row.outTotal)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {movementsTable.tools}
          <ScrollBox>
            <table className="rdoc-table rdoc-table-desk">
              <colgroup>
                {/* Eight columns: the group, then six figures and the net.
                    The widths add to 100 so the last column keeps its room
                    and a total like 6128.001 does not stack one digit per
                    line (seen at 1200px, 2026-12-12). */}
                <col className="w-20" />
                <col className="w-11" />
                <col className="w-11" />
                <col className="w-11" />
                <col className="w-11" />
                <col className="w-11" />
                <col className="w-11" />
                <col className="w-14" />
              </colgroup>
              <thead>
                <tr>
                  <th>{t(`admin.reports.group.${movementReport.groupBy}`)}</th>
                  <th className="rdoc-num">{t('admin.reports.inflow')}</th>
                  <th className="rdoc-num">{t('admin.reports.returned')}</th>
                  <th className="rdoc-num">{t('admin.reports.outflow')}</th>
                  <th className="rdoc-num">{t('admin.reports.adjustmentIn')}</th>
                  <th className="rdoc-num">{t('admin.reports.adjustmentOut')}</th>
                  <th className="rdoc-num">{t('admin.reports.reversal')}</th>
                  <th className="rdoc-num">{t('repdoc.net')}</th>
                </tr>
              </thead>
              <tbody>
                {movementsTable.visible.map(({ row, offPage }) => (
                  <tr key={row.key} className={rowClass(offPage)}>
                    <td>
                      {movementReport.groupBy === 'type'
                        ? t(`admin.reports.movementType.${row.key}`, { defaultValue: row.keyLabel })
                        : row.keyLabel}
                    </td>
                    <td className="rdoc-num" dir="ltr">
                      {formatQty(row.inflow)}
                    </td>
                    <td className="rdoc-num" dir="ltr">
                      {formatQty(row.returned)}
                    </td>
                    <td className="rdoc-num" dir="ltr">
                      {formatQty(row.outflow)}
                    </td>
                    <td className="rdoc-num" dir="ltr">
                      {formatQty(row.adjustmentIn)}
                    </td>
                    <td className="rdoc-num" dir="ltr">
                      {formatQty(row.adjustmentOut)}
                    </td>
                    <td className="rdoc-num" dir="ltr">
                      {formatQty(row.reversal)}
                    </td>
                    <td className="rdoc-num" dir="ltr">
                      {formatQty(row.net)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>{t('repdoc.total')}</td>
                  <td className="rdoc-num" dir="ltr">
                    {formatQty(sumOf(movementsTable.found, (row) => row.inflow))}
                  </td>
                  <td className="rdoc-num" dir="ltr">
                    {formatQty(sumOf(movementsTable.found, (row) => row.returned))}
                  </td>
                  <td className="rdoc-num" dir="ltr">
                    {formatQty(sumOf(movementsTable.found, (row) => row.outflow))}
                  </td>
                  <td className="rdoc-num" dir="ltr">
                    {formatQty(sumOf(movementsTable.found, (row) => row.adjustmentIn))}
                  </td>
                  <td className="rdoc-num" dir="ltr">
                    {formatQty(sumOf(movementsTable.found, (row) => row.adjustmentOut))}
                  </td>
                  <td className="rdoc-num" dir="ltr">
                    {formatQty(sumOf(movementsTable.found, (row) => row.reversal))}
                  </td>
                  <td className="rdoc-num" dir="ltr">
                    {formatQty(sumOf(movementsTable.found, (row) => row.net))}
                  </td>
                </tr>
              </tfoot>
            </table>
          </ScrollBox>
          <Stack
            lines={movementsTable.visible
              .filter((entry) => !entry.offPage)
              .map(({ row }) => ({
                key: row.key,
                title: row.keyLabel,
                cells: [
                  [t('admin.reports.inflow'), formatQty(row.inflow)],
                  [t('admin.reports.outflow'), formatQty(row.outflow)],
                  [t('repdoc.net'), formatQty(row.net)],
                ],
              }))}
          />
        </>
      )}
    </Block>
  )
}
