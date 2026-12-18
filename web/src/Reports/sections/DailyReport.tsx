/**
 * التقرير اليومي: one day's movement, or a range of days where each day prints on
 * its own — he reconciles a day, not a month.
 */
import { useTranslation } from 'react-i18next'
import { formatDate } from '../../ui'
import { Block, DayTable } from '../sheet'
import type { SectionProps } from '../types'

export function DailyReport({ run, print }: SectionProps) {
  const { t } = useTranslation()
  const { daily, dailyRange } = run

  return (
    <>
      {daily === null && dailyRange === null && (
        <Block id="daily" title={t('admin.reports.daily.title')} {...print.blockPrint}>
          <p className="rdoc-empty">{t('admin.reports.daily.hint')}</p>
        </Block>
      )}

      {daily !== null && (
        <Block id="daily" title={t('admin.reports.daily.title')} {...print.blockPrint}>
          {daily.rows.length === 0 ? (
            <p className="rdoc-empty">{t('admin.reports.daily.empty')}</p>
          ) : (
            <DayTable sheet={daily} />
          )}
        </Block>
      )}

      {/* A range is one sheet per day, and each day prints on its own: he
          reconciles a day, not a month. */}
      {dailyRange !== null && dailyRange.days.length === 0 && (
        <Block id="daily" title={t('admin.reports.daily.title')} {...print.blockPrint}>
          <p className="rdoc-empty">{t('admin.reports.daily.empty')}</p>
        </Block>
      )}

      {dailyRange !== null &&
        dailyRange.days.map((sheetDay, index) => (
          <Block
            key={sheetDay.date}
            id={`day-${sheetDay.date}`}
            title={formatDate(sheetDay.date)}
            newPage={index > 0}
            {...print.blockPrint}
          >
            <DayTable sheet={sheetDay} />
          </Block>
        ))}
    </>
  )
}
