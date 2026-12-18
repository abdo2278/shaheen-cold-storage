/**
 * المخزون: the picture of the stock right now, the reconciliation of the ledger,
 * and how long the stock has been sitting there.
 *
 * A block the reader's role cannot open is not drawn at all: a block that only
 * says "not for your role" is noise.
 */
import { useTranslation } from 'react-i18next'
import { ScrollBox, Skeleton, formatQty } from '../../ui'
import { Block, Facts, Stack } from '../sheet'
import type { SectionProps } from '../types'

export function StockReport({ data, print, can }: SectionProps) {
  const { t } = useTranslation()
  const { numbers, sheet, aging, reconciliation, agingRows } = data

  return (
    <>
      <Block id="summary" title={t('repdoc.summary')} {...print.blockPrint}>
        {numbers === null ? (
          <Skeleton rows={2} />
        ) : (
          <Facts
            pairs={[
              [t('admin.reports.turnover'), <span dir="ltr">{numbers.turnover ?? '—'}</span>],
              [t('admin.reports.age'), <span dir="ltr">{numbers.avgAgeDays ?? '—'}</span>],
              [t('admin.reports.expired'), <span dir="ltr">{formatQty(numbers.expiredValueCartons)}</span>],
              [t('admin.reports.perDay'), <span dir="ltr">{numbers.dispatchPerDay}</span>],
            ]}
          />
        )}
      </Block>

      {can('audit.read') && (
        <Block
          id="reconciliation"
          title={t('admin.reports.reconciliation')}
          lead={t('admin.reports.reconciliationNote')}
          {...print.blockPrint}
        >
          {reconciliation.forbidden || reconciliation.error !== null ? (
            <p className="rdoc-empty">{t('repdoc.notForRole')}</p>
          ) : sheet === null ? (
            <Skeleton rows={3} />
          ) : (
            <ScrollBox>
              <table className="rdoc-table">
                <colgroup>
                  <col className="w-70" />
                  <col className="w-30" />
                </colgroup>
                <thead>
                  <tr>
                    <th>{t('admin.reports.line')}</th>
                    <th className="rdoc-num">{t('admin.reports.cartons')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      ['opening', sheet.totals.opening],
                      ['inflow', sheet.totals.inflow],
                      ['returned', sheet.totals.returned],
                      ['outflow', sheet.totals.outflow],
                      ['adjustmentIn', sheet.totals.adjustmentIn],
                      ['adjustmentOut', sheet.totals.adjustmentOut],
                      ['reversal', sheet.totals.reversal],
                    ] as Array<[string, number]>
                  ).map(([key, value]) => (
                    <tr key={key}>
                      <td>{t(`admin.reports.${key}`)}</td>
                      <td className="rdoc-num" dir="ltr">
                        {formatQty(value)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>{t('admin.reports.closing')}</td>
                    <td className="rdoc-num" dir="ltr">
                      {formatQty(sheet.totals.closing)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </ScrollBox>
          )}
        </Block>
      )}

      {can('approval.decide') && (
        <Block id="aging" title={t('admin.reports.aging')} {...print.blockPrint}>
          {aging.forbidden || aging.error !== null ? (
            <p className="rdoc-empty">{t('repdoc.notForRole')}</p>
          ) : agingRows.length === 0 ? (
            <p className="rdoc-empty">{t('repdoc.emptyAging')}</p>
          ) : (
            <>
              <ScrollBox>
                <table className="rdoc-table rdoc-table-desk">
                  <thead>
                    <tr>
                      <th>{t('admin.reports.chamber')}</th>
                      <th className="rdoc-num">{t('admin.reports.count')}</th>
                      <th className="rdoc-num">{t('admin.reports.oldest')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {agingRows.map((bucket) => (
                      <tr key={bucket.warehouseId ?? bucket.storekeeper ?? 'all'}>
                        <td>
                          {bucket.warehouseNameAr ?? bucket.warehouseCode ?? bucket.storekeeper}
                          {bucket.warehouseCode !== null && bucket.warehouseCode !== undefined && (
                            <span className="u-user" dir="ltr">
                              {' '}
                              {bucket.warehouseCode}
                            </span>
                          )}
                        </td>
                        <td className="rdoc-num" dir="ltr">
                          {bucket.count}
                        </td>
                        <td className="rdoc-num" dir="ltr">
                          {bucket.oldestHours}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td>{t('repdoc.total')}</td>
                      <td className="rdoc-num" dir="ltr">
                        {agingRows.reduce((sum, bucket) => sum + bucket.count, 0)}
                      </td>
                      <td className="rdoc-num" dir="ltr">
                        {Math.max(0, ...agingRows.map((bucket) => bucket.oldestHours))}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </ScrollBox>
              <Stack
                lines={agingRows.map((bucket) => ({
                  key: bucket.warehouseId ?? bucket.storekeeper ?? 'all',
                  title: bucket.warehouseNameAr ?? bucket.warehouseCode ?? bucket.storekeeper ?? '—',
                  sub: bucket.warehouseCode ?? undefined,
                  cells: [
                    [t('admin.reports.count'), bucket.count],
                    [t('admin.reports.oldest'), bucket.oldestHours],
                  ],
                }))}
              />
            </>
          )}
        </Block>
      )}
    </>
  )
}
