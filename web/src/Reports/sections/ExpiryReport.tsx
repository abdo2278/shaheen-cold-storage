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

const BAND_ORDER = ['expired', 'red', 'amber', 'green'] as const

function bandTone(band: string): 'bad' | 'warn' | 'ok' {
  if (band === 'green') return 'ok'
  if (band === 'red' || band === 'expired') return 'bad'
  return 'warn'
}

export function ExpiryReport({ data, print, onOpenBatch }: SectionProps) {
  const { t } = useTranslation()
  const { expiryRows, expiryTable } = data
  const bandTotals = BAND_ORDER.map((band) => {
    const matched = expiryTable.found.filter((row) => row.band === band)
    return { band, batches: matched.length, qty: sumOf(matched, (row) => row.qty) }
  }).filter((entry) => entry.batches > 0)
  const totalCartons = bandTotals.reduce((sum, entry) => sum + entry.qty, 0)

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
          {bandTotals.length > 0 && totalCartons > 0 && (
            <div className="rdoc-chart" aria-label={t('repdoc.chartExpiry')}>
              <div className="rdoc-chart-head">
                <span className="rdoc-chart-title">{t('repdoc.chartExpiry')}</span>
                <span className="rdoc-chart-total" dir="ltr">{formatQty(totalCartons)}</span>
              </div>
              <svg className="rdoc-stack-svg" viewBox="0 0 100 10" preserveAspectRatio="none" role="img" aria-label={t('repdoc.chartExpiry')}>
                {(() => {
                  let offset = 0
                  return bandTotals.map((entry) => {
                    const width = (entry.qty / totalCartons) * 100
                    const x = offset
                    offset += width
                    return (
                      <rect
                        key={entry.band}
                        x={x}
                        y={0}
                        width={Math.max(width, 0.5)}
                        height={10}
                        className={`rdoc-bar-${bandTone(entry.band)}`}
                      />
                    )
                  })
                })()}
              </svg>
              <ul className="rdoc-legend">
                {bandTotals.map((entry) => (
                  <li key={entry.band} className="rdoc-legend-item">
                    <span className={`rdoc-dot rdoc-dot-${bandTone(entry.band)}`} aria-hidden="true" />
                    <span>{t('bandValue.' + entry.band, { defaultValue: entry.band })}</span>
                    <strong dir="ltr">{formatQty(entry.qty)}</strong>
                    <span className="muted">({t('repdoc.chartBatches', { count: entry.batches })})</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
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
