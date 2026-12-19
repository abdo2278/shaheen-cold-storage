/**
 * What the reports page reads the moment it opens: the picture of the stock, the
 * expiry list, the slow list, and the few lists the admin blocks need.
 *
 * A block he cannot read is not fetched either: asking for it only puts a 403 in
 * his console and a failed request in the log.
 */
import { useCallback } from 'react'
import {
  fetchAging,
  fetchExpiry,
  fetchKpis,
  fetchReconciliation,
  fetchSettings,
  fetchSlowMoving,
  fetchUsers,
  type AgingBucket,
  type ExpiryRow,
  type Kpis,
  type Reconciliation,
  type SettingRow,
  type SlowMovingReport,
} from '../api'
import { useQuery } from '../query'
import { KEYS } from '../query-keys'
import { cairoDaysAgo, cairoToday, formatDate } from '../ui'
import { useCompanyLogo } from '../use-logo'
import { useTable } from '../table-tools'

export function useReportData({ can }: { can: (capability: string) => boolean }) {
  // The company's own mark in the document header, the same one the permit and
  // the app header wear. Without it a printed report carried the app's tile
  // while every other sheet of paper carried his logo (2026-12-12).
  const logo = useCompanyLogo()
  const today = cairoToday()
  const monthAgo = cairoDaysAgo(30)

  // The reports that are always read: the picture of the stock right now, the
  // expiry list and the slow list. They need no period, so the page has numbers
  // on it the moment it opens.
  const kpis = useQuery(
    `overview:kpis:${monthAgo}:${today}`,
    useCallback(() => fetchKpis(monthAgo, today), [monthAgo, today]),
  )
  const canAudit = can('audit.read')
  const canApprove = can('approval.decide')
  const canSettings = can('settings.read')
  const canUsers = can('users.read')
  const aging = useQuery(
    'overview:aging:24',
    useCallback(() => (canApprove ? fetchAging(24) : Promise.resolve([] as AgingBucket[])), [canApprove]),
  )
  const reconciliation = useQuery(
    `overview:reconciliation:${today}`,
    useCallback(() => (canAudit ? fetchReconciliation(today) : Promise.resolve(null)), [canAudit, today]),
  )
  const expiry = useQuery(
    `stock:expiry:${today}`,
    useCallback(() => fetchExpiry(today), [today]),
  )
  const slow = useQuery(
    `stock:slow:${today}`,
    useCallback(() => fetchSlowMoving(today), [today]),
  )
  // The settings list is admin-only. The document header still wears the company
  // name where the session carries it, so nothing is lost by not asking.
  const settings = useQuery(
    KEYS.settings,
    useCallback(() => (canSettings ? fetchSettings() : Promise.resolve([] as SettingRow[])), [canSettings]),
  )
  // The report is about storekeepers, so the picker offers storekeepers. An
  // admin's own activity belongs to the admin report, not to this one.
  const people = useQuery(
    'users:storekeepers',
    useCallback(
      () => (canUsers ? fetchUsers({ role: 'storekeeper' }) : Promise.resolve({ data: [], page: { total: 0 } })),
      [canUsers],
    ),
  )

  // The company's own name is a setting, never a constant in the code.
  const companyName = ((settings.data as SettingRow[] | null) ?? []).find((row) => row.key === 'company.name')
  const owner = companyName === undefined ? '' : String(companyName.value)

  const numbers = kpis.data as Kpis | null
  const sheet = reconciliation.data as Reconciliation | null
  const expiryRows = (expiry.data as ExpiryRow[] | null) ?? []
  const agingRows = (aging.data as AgingBucket[] | null) ?? []
  const slowReport = (slow.data as SlowMovingReport | null) ?? { days: 60, rows: [] }
  const keepers = (people.data?.data ?? []) as Array<{ id: string; fullName: string; username: string }>

  // A search box and paging over each long table. Called above the forbidden
  // check so the hooks never come and go with the data.
  const expiryTable = useTable(expiryRows, (row) =>
    [
      row.chamberCode,
      row.itemNameAr,
      row.itemCode,
      row.productionDate,
      formatDate(row.productionDate),
      row.expiryDate,
      formatDate(row.expiryDate),
    ].join(' '),
  )
  const slowTable = useTable(slowReport.rows, (row) =>
    [
      row.chamberCode,
      row.itemNameAr,
      row.itemCode,
      row.lastOutflowDate,
      formatDate(row.lastOutflowDate),
      row.expiryDate,
      formatDate(row.expiryDate),
    ].join(' '),
  )

  return {
    logo,
    today,
    monthAgo,
    owner,
    keepers,
    kpis,
    aging,
    reconciliation,
    numbers,
    sheet,
    expiryRows,
    agingRows,
    slowReport,
    expiryTable,
    slowTable,
  }
}

export type ReportData = ReturnType<typeof useReportData>
