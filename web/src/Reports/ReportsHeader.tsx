/**
 * The head of the sheet: the company and its mark, the report's name and its
 * badge, and the period in the boxed reference where the permit carries its
 * number.
 *
 * Without the company's own mark a printed report carried the app's tile while
 * every other sheet of paper carried his logo (2026-12-12).
 */
import { useTranslation } from 'react-i18next'
import type { ReportData } from './useReportData'
import type { ReportPeriod } from './useReportPeriod'

export function ReportsHeader({ data, run }: { data: ReportData; run: ReportPeriod }) {
  const { t } = useTranslation()
  const { logo, owner } = data
  const { report, periodLabel, periodValue } = run

  return (
    <>
      <header className="rdoc-head">
        <div className="rdoc-org">
          {logo === null ? (
            <span className="rdoc-mark" aria-hidden="true">
              ش
            </span>
          ) : (
            <img className="rdoc-mark rdoc-logo" src={logo} alt="" decoding="async" />
          )}
          <div>
            <div className="rdoc-org-name">{owner === '' ? t('app.name') : owner}</div>
            <div className="rdoc-org-sub">{t('app.subtitle')}</div>
          </div>
        </div>
        <div className="rdoc-title">
          <h1>{t(`repdoc.name.${report}`)}</h1>
          <span className="rdoc-badge">{t('repdoc.copy')}</span>
        </div>
        <div className="rdoc-end">
          <div className="rdoc-ref">
            <div className="k">{periodLabel}</div>
            <div className="v" dir="ltr">
              {periodValue}
            </div>
          </div>
        </div>
      </header>
      <div className="rdoc-rule" />
    </>
  )
}
