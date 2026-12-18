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

  return (
    <Block id="movements" title={t('admin.reports.movementsTitle')} {...print.blockPrint}>
      {movementReport === null ? (
        <p className="rdoc-empty">{t('repdoc.readHint')}</p>
      ) : movementReport.rows.length === 0 ? (
        <p className="rdoc-empty">{t('repdoc.empty')}</p>
      ) : (
        <>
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
