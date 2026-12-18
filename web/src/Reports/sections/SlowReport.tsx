/**
 * الراكد: stock that has not moved for a while, and when it expires, so the owner
 * can see what to push out before it is written off.
 */
import { useTranslation } from 'react-i18next'
import { ScrollBox, formatDate, formatQty } from '../../ui'
import { rowClass, sumOf } from '../../table-tools'
import { Block, Stack } from '../sheet'
import type { SectionProps } from '../types'

export function SlowReport({ data, print, onOpenBatch }: SectionProps) {
  const { t } = useTranslation()
  const { slowReport, slowTable } = data

  return (
    <Block
      id="slow"
      title={t('admin.reports.slowTitle')}
      lead={t('admin.reports.slowLead', { days: slowReport.days })}
      {...print.blockPrint}
    >
      {slowReport.rows.length === 0 ? (
        <p className="rdoc-empty">{t('admin.reports.slowEmpty', { days: slowReport.days })}</p>
      ) : (
        <>
          {slowTable.tools}
          <ScrollBox>
            <table className="rdoc-table rdoc-table-desk">
              <colgroup>
                <col className="w-10" />
                <col className="w-25" />
                <col className="w-12" />
                <col className="w-15" />
                <col className="w-12" />
                <col className="w-14" />
                <col className="w-12" />
              </colgroup>
              <thead>
                <tr>
                  <th>{t('admin.reports.chamber')}</th>
                  <th>{t('admin.reports.item')}</th>
                  <th className="rdoc-num">{t('admin.reports.cartons')}</th>
                  <th>{t('admin.reports.slowLastOut')}</th>
                  <th className="rdoc-num">{t('admin.reports.slowIdle')}</th>
                  <th>{t('admin.reports.expires')}</th>
                  <th className="rdoc-num">{t('admin.reports.daysLeft')}</th>
                </tr>
              </thead>
              <tbody>
                {slowTable.visible.map(({ row, offPage }) => (
                  <tr
                    key={row.batchId}
                    className={rowClass(offPage, onOpenBatch === undefined ? undefined : 'rdoc-row-link')}
                    onClick={
                      onOpenBatch === undefined
                        ? undefined
                        : () => onOpenBatch({ itemId: row.itemId, expiryDate: row.expiryDate })
                    }
                  >
                    <td dir="ltr">{row.chamberCode}</td>
                    <td>
                      {row.itemNameAr}
                      {'\u00a0'}
                      <span className="u-user" dir="ltr">
                        {row.itemCode}
                      </span>
                    </td>
                    <td className="rdoc-num" dir="ltr">
                      {formatQty(row.qty)}
                    </td>
                    <td dir="ltr">
                      {row.lastOutflowDate === null
                        ? t('admin.reports.slowNever')
                        : formatDate(row.lastOutflowDate)}
                    </td>
                    <td className="rdoc-num" dir="ltr">
                      {row.daysWithoutOutflow}
                    </td>
                    <td dir="ltr">{formatDate(row.expiryDate)}</td>
                    <td className="rdoc-num" dir="ltr">
                      {row.daysToExpiry < 0
                        ? t('admin.reports.daysOverdue', { days: Math.abs(row.daysToExpiry) })
                        : row.daysToExpiry}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={2}>{slowTable.filtered ? t('repdoc.sumShown') : t('repdoc.total')}</td>
                  <td className="rdoc-num" dir="ltr">
                    {formatQty(sumOf(slowTable.found, (row) => row.qty))}
                  </td>
                  <td colSpan={4} />
                </tr>
              </tfoot>
            </table>
          </ScrollBox>
          <Stack
            lines={slowTable.visible
              .filter((entry) => !entry.offPage)
              .map(({ row }) => ({
                key: row.batchId,
                title: row.itemNameAr,
                sub: row.itemCode,
                cells: [
                  [t('admin.reports.chamber'), row.chamberCode],
                  [t('admin.reports.cartons'), formatQty(row.qty)],
                  [t('admin.reports.slowIdle'), row.daysWithoutOutflow],
                  [t('admin.reports.expires'), formatDate(row.expiryDate)],
                ],
              }))}
          />
        </>
      )}
    </Block>
  )
}
