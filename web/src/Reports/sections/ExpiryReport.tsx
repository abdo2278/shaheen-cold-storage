/**
 * الصلاحية: what is close to expiring, how many days are left, and which band it
 * is in. A row opens its batch on the stock screen: one item with one expiry
 * date is one batch.
 */
import { useTranslation } from 'react-i18next'
import { Pill, ScrollBox, formatDate, formatQty } from '../../ui'
import { rowClass, sumOf } from '../../table-tools'
import { Block, Stack } from '../sheet'
import type { SectionProps } from '../types'

export function ExpiryReport({ data, print, onOpenBatch }: SectionProps) {
  const { t } = useTranslation()
  const { expiryRows, expiryTable } = data

  return (
    <Block
      id="expiry"
      title={t('admin.reports.expiry')}
      lead={t('admin.reports.expiryLead')}
      {...print.blockPrint}
    >
      {expiryRows.length === 0 ? (
        <p className="rdoc-empty">{t('repdoc.emptyExpiry')}</p>
      ) : (
        <>
          {expiryTable.tools}
          <ScrollBox>
            <table className="rdoc-table rdoc-table-desk">
              <colgroup>
                <col className="w-10" />
                <col className="w-27" />
                <col className="w-14" />
                <col className="w-14" />
                <col className="w-11" />
                <col className="w-12" />
                <col className="w-12" />
              </colgroup>
              <thead>
                <tr>
                  <th>{t('admin.reports.chamber')}</th>
                  <th>{t('admin.reports.item')}</th>
                  <th>{t('admin.reports.produced')}</th>
                  <th>{t('admin.reports.expires')}</th>
                  <th className="rdoc-num">{t('admin.reports.daysLeft')}</th>
                  <th>{t('admin.reports.band')}</th>
                  <th className="rdoc-num">{t('admin.reports.cartons')}</th>
                </tr>
              </thead>
              <tbody>
                {expiryTable.visible.map(({ row, offPage }) => (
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
                    <td dir="ltr">{formatDate(row.productionDate)}</td>
                    <td dir="ltr">{formatDate(row.expiryDate)}</td>
                    <td className="rdoc-num" dir="ltr">
                      {row.daysRemaining < 0
                        ? t('admin.reports.daysOverdue', { days: Math.abs(row.daysRemaining) })
                        : row.daysRemaining}
                    </td>
                    <td>
                      <Pill
                        tone={
                          row.band === 'green' ? 'ok' : row.band === 'red' || row.band === 'expired' ? 'bad' : 'warn'
                        }
                      >
                        {t('bandValue.' + row.band, { defaultValue: row.band })}
                      </Pill>
                    </td>
                    <td className="rdoc-num" dir="ltr">
                      {formatQty(row.qty)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={6}>{expiryTable.filtered ? t('repdoc.sumShown') : t('repdoc.total')}</td>
                  <td className="rdoc-num" dir="ltr">
                    {formatQty(sumOf(expiryTable.found, (row) => row.qty))}
                  </td>
                </tr>
              </tfoot>
            </table>
          </ScrollBox>
          <Stack
            lines={expiryTable.visible
              .filter((entry) => !entry.offPage)
              .map(({ row }) => ({
                key: row.batchId,
                title: row.itemNameAr,
                sub: row.itemCode,
                cells: [
                  [t('admin.reports.chamber'), row.chamberCode],
                  [t('admin.reports.expires'), formatDate(row.expiryDate)],
                  [
                    t('admin.reports.daysLeft'),
                    row.daysRemaining < 0
                      ? t('admin.reports.daysOverdue', { days: Math.abs(row.daysRemaining) })
                      : row.daysRemaining,
                  ],
                  [t('admin.reports.cartons'), formatQty(row.qty)],
                ],
              }))}
          />
        </>
      )}
    </Block>
  )
}
