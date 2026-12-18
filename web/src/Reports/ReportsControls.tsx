/**
 * What can be produced, and which period: the two blocks that are screen
 * furniture and never reach paper.
 *
 * One period control serves the daily sheet, the movements and one keeper's
 * record, so "which period" has one answer on this page whatever is selected.
 */
import { useTranslation } from 'react-i18next'
import type { MovementGroupBy } from '../api'
import { Button, DateField } from '../ui'
import { Block } from './sheet'
import { REPORTS } from './types'
import type { ReportData } from './useReportData'
import type { ReportPeriod } from './useReportPeriod'

export interface ReportControlsProps {
  data: ReportData
  run: ReportPeriod
  /** The workbook for the report on screen, when one exists. */
  excel: { label: string; run: () => void } | null
  onPrintSheet: () => void
  onExport: (path: string, fallbackName: string) => void
}

export function ReportsControls({ data, run, excel, onPrintSheet, onExport }: ReportControlsProps) {
  const { t } = useTranslation()
  const { keepers } = data
  const {
    report,
    setReport,
    mode,
    setMode,
    day,
    setDay,
    from,
    setFrom,
    to,
    setTo,
    groupBy,
    setGroupBy,
    keeperId,
    setKeeperId,
    needsReading,
    period,
    problem,
    setProblem,
    busy,
    read,
    rangeProblem,
  } = run

  return (
    <>
      {/* What can be produced. Each card says what the report holds, so a person
          opening the page does not have to try them to find out. */}
      <Block id="pick" title={t('repdoc.pick')} screenOnly>
        <div className="rdoc-picker no-print">
          {REPORTS.map((id) => (
            <button
              key={id}
              type="button"
              className={id === report ? 'rdoc-pick is-on' : 'rdoc-pick'}
              aria-pressed={id === report}
              onClick={() => {
                setReport(id)
                setProblem(null)
              }}
            >
              <span className="rdoc-pick-name">{t(`repdoc.name.${id}`)}</span>
              <span className="rdoc-pick-what">{t(`repdoc.what.${id}`)}</span>
            </button>
          ))}
        </div>
      </Block>

      {/* Which period, and the one place to act. */}
      <Block id="period" title={t('repdoc.period')} screenOnly>
        <div className="rdoc-controls no-print">
          <div className="rdoc-period">
            {needsReading && (
              <div className="seg rdoc-seg" role="group" aria-label={t('repdoc.period')}>
                <button
                  type="button"
                  className={mode === 'day' ? 'seg-btn is-on' : 'seg-btn'}
                  aria-pressed={mode === 'day'}
                  onClick={() => setMode('day')}
                >
                  {t('repdoc.day')}
                </button>
                <button
                  type="button"
                  className={mode === 'range' ? 'seg-btn is-on' : 'seg-btn'}
                  aria-pressed={mode === 'range'}
                  onClick={() => setMode('range')}
                >
                  {t('repdoc.range')}
                </button>
              </div>
            )}
            {needsReading && mode === 'day' && (
              <label className="field rdoc-field">
                <span className="label">{t('repdoc.day')}</span>
                <DateField value={day} onChange={setDay} />
              </label>
            )}
            {needsReading && mode === 'range' && (
              <>
                <label className="field rdoc-field">
                  <span className="label">{t('repdoc.from')}</span>
                  <DateField value={from} onChange={setFrom} />
                </label>
                <label className="field rdoc-field">
                  <span className="label">{t('repdoc.to')}</span>
                  <DateField value={to} onChange={setTo} />
                </label>
              </>
            )}
            {report === 'movements' && (
              <label className="field rdoc-field">
                <span className="label">{t('repdoc.groupBy')}</span>
                <select
                  className="input"
                  value={groupBy}
                  onChange={(event) => setGroupBy(event.target.value as MovementGroupBy)}
                >
                  {(['day', 'item', 'warehouse', 'type', 'destination'] as MovementGroupBy[]).map((value) => (
                    <option key={value} value={value}>
                      {t(`admin.reports.group.${value}`)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {report === 'keeper' && (
              <label className="field rdoc-field">
                <span className="label">{t('repdoc.keeper')}</span>
                <select value={keeperId} onChange={(event) => setKeeperId(event.target.value)}>
                  <option value="">{t('repdoc.pickKeeper')}</option>
                  {keepers.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.fullName} ({person.username})
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!needsReading && <p className="rdoc-hint">{t(`repdoc.what.${report}`)}</p>}
          </div>
          <div className="rdoc-actions">
            {needsReading && (
              <Button variant="primary" type="button" onClick={() => void read()} disabled={busy}>
                {busy ? t('repdoc.reading') : t('repdoc.read')}
              </Button>
            )}
            <Button variant="ghost" type="button" onClick={onPrintSheet}>
              {t('repdoc.print')}
            </Button>
            {excel !== null && (
              <Button variant="ghost" type="button" onClick={excel.run}>
                {excel.label}
              </Button>
            )}
            {report === 'daily' && (
              <Button
                variant="ghost"
                type="button"
                onClick={() => {
                  if (rangeProblem()) return
                  onExport(
                    `/exports/daily-management.xlsx?date=${mode === 'day' ? day : from}`,
                    `daily-management-${mode === 'day' ? day : from}.xlsx`,
                  )
                }}
              >
                {t('repdoc.excelDailyManagement')}
              </Button>
            )}
            {report === 'movements' && (
              <Button
                variant="ghost"
                type="button"
                onClick={() => {
                  if (rangeProblem()) return
                  onExport(
                    `/exports/ledger.xlsx?from=${period.from}&to=${period.to}`,
                    `ledger-${period.from}-${period.to}.xlsx`,
                  )
                }}
              >
                {t('repdoc.excelLedger')}
              </Button>
            )}
          </div>
        </div>
        {problem !== null && (
          <p className="rdoc-problem no-print" role="alert">
            {problem}
          </p>
        )}
      </Block>
    </>
  )
}
