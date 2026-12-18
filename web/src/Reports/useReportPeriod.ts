/**
 * Which report, and which period: the one control that serves the daily sheet,
 * the movements and one keeper's record, so "which period" has one answer on
 * this page whatever is selected.
 *
 * The three that read a period are read on demand, and printing reads them
 * first: the paper must show the period just chosen, not whatever was read last.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  fetchDispatchDaily,
  fetchDispatchDailyRange,
  fetchMovementReport,
  fetchStorekeeperReport,
  type DispatchDailyRange,
  type DispatchDailyReport,
  type MovementGroupBy,
  type MovementReport,
  type StorekeeperReport,
} from '../api'
import { formatDate } from '../ui'
import { useTable } from '../table-tools'
import { errorTextFor } from '../error-messages'
import type { ReportId } from './types'

export function useReportPeriod({ today, monthAgo }: { today: string; monthAgo: string }) {
  const { t } = useTranslation()

  const [report, setReport] = useState<ReportId>('stock')
  const [mode, setMode] = useState<'day' | 'range'>('day')
  const [day, setDay] = useState(today)
  const [from, setFrom] = useState(monthAgo)
  const [to, setTo] = useState(today)
  const [groupBy, setGroupBy] = useState<MovementGroupBy>('day')
  const [keeperId, setKeeperId] = useState('')

  const [daily, setDaily] = useState<DispatchDailyReport | null>(null)
  const [dailyRange, setDailyRange] = useState<DispatchDailyRange | null>(null)
  const [movementReport, setMovementReport] = useState<MovementReport | null>(null)
  const [keeperReport, setKeeperReport] = useState<StorekeeperReport | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const period = mode === 'day' ? { from: day, to: day } : { from, to }
  const needsReading = report === 'daily' || report === 'movements' || report === 'keeper'

  /** من بعد إلى is not a range: say so instead of asking the server for nothing. */
  function rangeProblem(): boolean {
    if (mode === 'day' || from <= to) return false
    setProblem(t('repdoc.rangeInverted'))
    return true
  }

  /**
   * Read the selected report for the period on screen.
   *
   * Printing calls this first: the paper must show the period just chosen, not
   * whatever was read last.
   */
  async function read(): Promise<boolean> {
    setProblem(null)
    if (report === 'keeper' && keeperId === '') {
      setProblem(t('repdoc.pickKeeper'))
      return false
    }
    if (rangeProblem()) return false
    setBusy(true)
    try {
      if (report === 'daily') {
        if (mode === 'day') {
          setDaily(await fetchDispatchDaily(day))
          setDailyRange(null)
        } else {
          setDailyRange(await fetchDispatchDailyRange(from, to))
          setDaily(null)
        }
      } else if (report === 'movements') {
        setMovementReport(await fetchMovementReport({ from: period.from, to: period.to, groupBy }))
      } else if (report === 'keeper') {
        setKeeperReport(await fetchStorekeeperReport(keeperId, period.from, period.to))
      }
      return true
    } catch (failure) {
      setProblem(errorTextFor(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  // The permits behind the storekeeper's numbers, searchable the same way the
  // other report tables are; and the movements table, searched by its group.
  const keeperPermitsTable = useTable(keeperReport?.permits ?? [], (row) =>
    [row.permitNo, row.items, row.chambers, row.status].join(' '),
  )
  const movementsTable = useTable(movementReport?.rows ?? [], (row) => row.keyLabel)

  // The header: the report's own name, and the period it covers in the boxed
  // reference where the permit carries its number. A report that is a snapshot
  // says its date; one that reads a period says the period.
  const periodLabel = report === 'stock' || report === 'expiry' || report === 'slow' ? t('repdoc.asOf') : t('repdoc.period')
  const periodValue =
    report === 'stock' || report === 'expiry' || report === 'slow'
      ? formatDate(today)
      : mode === 'day'
        ? formatDate(day)
        : `${formatDate(from)} — ${formatDate(to)}`

  return {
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
    period,
    needsReading,
    rangeProblem,
    read,
    daily,
    dailyRange,
    movementReport,
    keeperReport,
    keeperPermitsTable,
    movementsTable,
    problem,
    setProblem,
    busy,
    periodLabel,
    periodValue,
  }
}

export type ReportPeriod = ReturnType<typeof useReportPeriod>
