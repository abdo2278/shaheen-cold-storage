/**
 * سجل أمين المخزن: one keeper's record for a period, and the permits behind the
 * numbers, each opening on the permits screen under the rules that already
 * govern editing one.
 */
import { useTranslation } from 'react-i18next'
import { ScrollBox, formatDate, formatQty } from '../../ui'
import { rowClass, sumOf } from '../../table-tools'
import { Block, Facts } from '../sheet'
import type { SectionProps } from '../types'

export function KeeperReport({ run, print, onOpenPermit }: SectionProps) {
  const { t } = useTranslation()
  const { keeperReport, keeperPermitsTable } = run

  return (
    <Block id="keeper" title={t('admin.reports.storekeeperTitle')} {...print.blockPrint}>
      {keeperReport === null ? (
        <p className="rdoc-empty">{t('repdoc.readHintKeeper')}</p>
      ) : (
        <>
          <Facts
            pairs={[
              [t('repdoc.keeperStats.submissions'), <span dir="ltr">{keeperReport.submissions}</span>],
              [t('repdoc.keeperStats.approvals'), <span dir="ltr">{keeperReport.approvals}</span>],
              [t('repdoc.keeperStats.rejections'), <span dir="ltr">{keeperReport.rejections}</span>],
              [t('repdoc.keeperStats.pending'), <span dir="ltr">{keeperReport.pending}</span>],
              [t('repdoc.keeperStats.conflicted'), <span dir="ltr">{keeperReport.conflicted}</span>],
              [t('repdoc.keeperStats.adjustments'), <span dir="ltr">{keeperReport.adjustments}</span>],
            ]}
          />
          <p className="rdoc-note">{t('repdoc.keeperStats.offlineNote')}</p>
          {keeperReport.permits.length > 0 && (
            <>
              {keeperPermitsTable.tools}
              <ScrollBox>
                <table className="rdoc-table">
                  <thead>
                    <tr>
                      <th>{t('repdoc.keeperStats.permitNo')}</th>
                      <th>{t('repdoc.keeperStats.permitDate')}</th>
                      <th>{t('repdoc.keeperStats.item')}</th>
                      <th>{t('repdoc.keeperStats.chamber')}</th>
                      <th className="rdoc-num">{t('repdoc.keeperStats.qty')}</th>
                      <th>{t('repdoc.keeperStats.status')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {keeperPermitsTable.visible.map(({ row, offPage }) => (
                      <tr key={row.id} className={rowClass(offPage)}>
                        <td>
                          {row.source === 'permit' ? (
                            <button type="button" className="link-btn" onClick={() => onOpenPermit?.(row.id)}>
                              <span dir="ltr">{row.permitNo}</span>
                            </button>
                          ) : (
                            <span dir="ltr">{row.permitNo}</span>
                          )}
                        </td>
                        <td dir="ltr">{row.permitDate === null ? '—' : formatDate(row.permitDate)}</td>
                        <td>{row.items}</td>
                        <td dir="ltr">{row.chambers}</td>
                        <td className="rdoc-num" dir="ltr">
                          {formatQty(Number(row.qty))}
                        </td>
                        <td>{t(`permits.status.${row.status}`)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={4}>{t('repdoc.keeperStats.permitRows', { count: keeperPermitsTable.shown })}</td>
                      <td className="rdoc-num" dir="ltr">
                        {formatQty(sumOf(keeperPermitsTable.found, (row) => Number(row.qty)))}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </ScrollBox>
            </>
          )}
        </>
      )}
    </Block>
  )
}
