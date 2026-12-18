/**
 * التقارير: the reports page, drawn as the same document the permit prints.
 *
 * The owner's complaint (2026-12-12): the page was a stack of dark panels in no
 * order, and the paper came out as the screen — the app's bands, its toolbar
 * buttons, no title and no period on the sheet. So the page is one sheet now.
 *
 * The sheet wears the permit's own furniture, the frame in src/lib/print-layout.ts
 * that every document in this system prints with: the company and its mark, the
 * document's name and a badge, a boxed reference where the permit puts its number
 * (here the period it covers), a rule under all that, section titles with the
 * accent bar, a ruled key-value block for the figures, a bordered table with a
 * dark header row and a bold totals row, and the page number in the footer.
 *
 * The values are unchanged: the same endpoints, the same rows, the same totals.
 * What changed is the order — what can be produced, then which period, then one
 * place to act — and the surface: one light sheet instead of dark panels.
 */
import { Fragment, useCallback, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  downloadExport,
  fetchAging,
  fetchDailyReportPdf,
  fetchDispatchDaily,
  fetchDispatchDailyRange,
  fetchExpiry,
  fetchExpiryReportPdf,
  fetchMovementsReportPdf,
  fetchSlowStockReportPdf,
  fetchStockSummaryPdf,
  fetchReconciliationPdf,
  fetchAgingPdf,
  fetchStorekeeperReportPdf,
  fetchKpis,
  fetchMovementReport,
  fetchReconciliation,
  fetchSettings,
  fetchSlowMoving,
  fetchStockReportPdf,
  fetchStorekeeperReport,
  fetchUsers,
  type AgingBucket,
  type DispatchDailyRange,
  type DispatchDailyReport,
  type ExpiryRow,
  type Kpis,
  type MovementGroupBy,
  type MovementReport,
  type PrintLang,
  type Reconciliation,
  type SettingRow,
  type SlowMovingReport,
  type StorekeeperReport,
} from './api'
import { rowClass, sumOf, useTable } from './table-tools'
import { useCompanyLogo } from './use-logo'
import {
  Button,
  DateField,
  EmptyState,
  ErrorState,
  ForbiddenNotice,
  Pill,
  Skeleton,
  cairoDaysAgo,
  cairoToday,
  formatDate,
  formatQty,
  ScrollBox,
  useAsync,
} from './ui'

type ReportId = 'stock' | 'daily' | 'movements' | 'keeper' | 'expiry' | 'slow'

/** The reports the page can produce, in the order they are offered. */
const REPORTS: ReportId[] = ['stock', 'daily', 'movements', 'keeper', 'expiry', 'slow']

/** A label and its value in the ruled key-value block; two pairs to a row. */
function Facts({ pairs }: { pairs: Array<[string, ReactNode]> }) {
  const rows: Array<Array<[string, ReactNode]>> = []
  for (let index = 0; index < pairs.length; index += 2) rows.push(pairs.slice(index, index + 2))
  return (
    <ScrollBox>
    <table className="rdoc-facts">
      <tbody>
        {rows.map((row) => (
          <tr key={row.map(([label]) => label).join('|')}>
            {row.map(([label, value]) => (
              <Fragment key={label}>
                <th scope="row">{label}</th>
                <td>{value}</td>
              </Fragment>
            ))}
            {row.length === 1 && (
              <>
                <th scope="row" aria-hidden="true" />
                <td aria-hidden="true" />
              </>
            )}
          </tr>
        ))}
      </tbody>
    </table>
    </ScrollBox>
  )
}

type StackLine = {
  key: string
  title: ReactNode
  sub?: ReactNode
  cells: Array<[string, ReactNode]>
}

/** The phone's copy of a table: one row as one card, the same fields in order. */
function Stack({ lines }: { lines: StackLine[] }) {
  return (
    <ul className="list-plain rdoc-stack">
      {lines.map((line) => (
        <li key={line.key}>
          <div className="ci-main">
            <span>{line.title}</span>
            {line.sub !== undefined && (
              <span className="inline-note" dir="ltr">
                {line.sub}
              </span>
            )}
          </div>
          <dl>
            {line.cells.map(([label, value]) => (
              <Fragment key={label}>
                <dt>{label}</dt>
                <dd dir="ltr">{value}</dd>
              </Fragment>
            ))}
          </dl>
        </li>
      ))}
    </ul>
  )
}

/** One day's movement: the table on paper, the same rows as cards on a phone. */
/** How many rows a report table shows at a time before the reader pages on. */

function DayTable({ sheet }: { sheet: DispatchDailyReport }) {
  const { t } = useTranslation()
  const table = useTable(sheet.rows, (row) =>
    [row.itemNameAr, row.itemCode, row.productionDate, formatDate(row.productionDate)].join(' '),
  )
  return (
    <>
      {table.tools}
      <ScrollBox>
      <table className="rdoc-table rdoc-table-desk">
        <colgroup>
          <col className="w-26" />
          <col className="w-18" />
          <col className="w-14" />
          <col className="w-14" />
          <col className="w-14" />
          <col className="w-14" />
        </colgroup>
        <thead>
          <tr>
            <th>{t('admin.reports.daily.item')}</th>
            <th>{t('admin.reports.produced')}</th>
            <th className="rdoc-num">{t('admin.reports.daily.inflow')}</th>
            <th className="rdoc-num">{t('admin.reports.daily.outflow')}</th>
            <th className="rdoc-num">{t('admin.reports.daily.returned')}</th>
            <th className="rdoc-num">{t('admin.reports.daily.total')}</th>
          </tr>
        </thead>
        <tbody>
          {table.visible.map(({ row, offPage }) => (
            <tr key={`${row.itemCode}-${row.productionDate}`} className={rowClass(offPage)}>
              <td>
                {row.itemNameAr}
                {'\u00a0'}
                <span className="u-user" dir="ltr">
                  {row.itemCode}
                </span>
              </td>
              <td dir="ltr">{formatDate(row.productionDate)}</td>
              <td className="rdoc-num" dir="ltr">
                {formatQty(row.inflow)}
              </td>
              <td className="rdoc-num" dir="ltr">
                {formatQty(row.outflow)}
              </td>
              <td className="rdoc-num" dir="ltr">
                {formatQty(row.returned)}
              </td>
              <td className="rdoc-num" dir="ltr">
                {formatQty(row.total)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={2}>{table.filtered ? t('repdoc.sumShown') : t('admin.reports.daily.sum')}</td>
            <td className="rdoc-num" dir="ltr">
              {formatQty(sumOf(table.found, (row) => Number(row.inflow)))}
            </td>
            <td className="rdoc-num" dir="ltr">
              {formatQty(sumOf(table.found, (row) => Number(row.outflow)))}
            </td>
            <td className="rdoc-num" dir="ltr">
              {formatQty(sumOf(table.found, (row) => Number(row.returned)))}
            </td>
            <td className="rdoc-num" dir="ltr">
              {formatQty(sumOf(table.found, (row) => Number(row.total)))}
            </td>
          </tr>
        </tfoot>
      </table>
      </ScrollBox>
      <Stack
        lines={table.visible
          .filter((entry) => !entry.offPage)
          .map(({ row }) => ({
          key: `${row.itemCode}-${row.productionDate}`,
          title: row.itemNameAr,
          sub: row.itemCode,
          cells: [
            [t('admin.reports.produced'), formatDate(row.productionDate)],
            [t('admin.reports.daily.inflow'), formatQty(row.inflow)],
            [t('admin.reports.daily.outflow'), formatQty(row.outflow)],
            [t('admin.reports.daily.returned'), formatQty(row.returned)],
            [t('admin.reports.daily.total'), formatQty(row.total)],
          ],
        }))}
      />
    </>
  )
}

/**
 * One titled block of the sheet.
 *
 * Every block carries its own print action: he reads a report a section at a
 * time and does not want paper holding sections he did not ask for. The section
 * prints alone, under the document's own header, so the page still says which
 * report it is and which period it covers.
 */
function Block({
  id,
  title,
  lead,
  newPage = false,
  screenOnly = false,
  printOnly = null,
  printLabel,
  onPrint,
  children,
}: {
  id: string
  title: string
  lead?: string
  newPage?: boolean
  /** Screen furniture: the picker and the controls never reach paper. */
  screenOnly?: boolean
  /** The section the printer was asked for; null prints the whole sheet. */
  printOnly?: string | null
  printLabel?: string
  onPrint?: (id: string) => void
  children: ReactNode
}) {
  const classes = ['rdoc-block']
  if (newPage) classes.push('rdoc-break')
  if (screenOnly) classes.push('no-print')
  if (printOnly === id) classes.push('is-target')
  return (
    <section className={classes.join(' ')} data-print-section={id}>
      <div className="rdoc-block-title">
        <h2>{title}</h2>
        {!screenOnly && onPrint !== undefined && printLabel !== undefined && (
          <button
            type="button"
            className="rdoc-print-one no-print"
            aria-label={printLabel}
            title={printLabel}
            onClick={() => onPrint(id)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path
                d="M7 9V3h10v6M7 18H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        )}
      </div>
      {lead !== undefined && <p className="rdoc-lead">{lead}</p>}
      {children}
    </section>
  )
}

export function AdminReports({
  capabilities,
  onOpenBatch,
  onOpenPermit,
}: {
  /** What this person is allowed to read. A block he cannot read is not on his
   *  screen at all: a block that only says "not for your role" is noise. */
  capabilities?: readonly string[]
  /** Open a batch on the stock screen. The expiry row names an item and an
   *  expiry date, and one item with one expiry date is one batch, so the two
   *  fields are enough to land on it. */
  onOpenBatch?: (target: { itemId: string; expiryDate: string }) => void
  /** Open a permit on the permits screen. The storekeeper report lists the
   *  permits behind its numbers, and a permit is edited there under the rules
   *  that already govern editing one, not through a second path here. */
  onOpenPermit?: (permitId: string) => void
} = {}) {
  const { t } = useTranslation()
  const can = (capability: string) => (capabilities ?? []).includes(capability)
  // The company's own mark in the document header, the same one the permit and
  // the app header wear. Without it a printed report carried the app's tile
  // while every other sheet of paper carried his logo (2026-12-12).
  const logo = useCompanyLogo()
  const today = cairoToday()
  const monthAgo = cairoDaysAgo(30)

  // The reports that are always read: the picture of the stock right now, the
  // expiry list and the slow list. They need no period, so the page has numbers
  // on it the moment it opens.
  const kpis = useAsync(useCallback(() => fetchKpis(monthAgo, today), [monthAgo, today]))
  // A block he cannot read is not fetched either: asking for it only puts a 403
  // in his console and a failed request in the log.
  const canAudit = can('audit.read')
  const canApprove = can('approval.decide')
  const aging = useAsync(
    useCallback(() => (canApprove ? fetchAging(24) : Promise.resolve([] as AgingBucket[])), [canApprove]),
  )
  const reconciliation = useAsync(
    useCallback(
      () => (canAudit ? fetchReconciliation(today) : Promise.resolve(null)),
      [canAudit, today],
    ),
  )
  const expiry = useAsync(useCallback(() => fetchExpiry(today), [today]))
  const slow = useAsync(useCallback(() => fetchSlowMoving(today), [today]))
  // The settings list is admin-only. The document header still wears the company
  // name where the session carries it, so nothing is lost by not asking.
  const settings = useAsync(
    useCallback(() => (can('settings.read') ? fetchSettings() : Promise.resolve([] as SettingRow[])), [can('settings.read')]),
  )
  // The report is about storekeepers, so the picker offers storekeepers. An
  // admin's own activity belongs to the admin report, not to this one.
  const people = useAsync(
    useCallback(
      () =>
        can('users.read')
          ? fetchUsers({ role: 'storekeeper' })
          : Promise.resolve({ data: [], page: { total: 0 } }),
      [can('users.read')],
    ),
  )

  // The company's own name is a setting, never a constant in the code.
  const companyName = ((settings.data as SettingRow[] | null) ?? []).find(
    (row) => row.key === 'company.name',
  )
  const owner = companyName === undefined ? '' : String(companyName.value)

  // The reports that read a period: the daily sheet, the movements and one
  // keeper's record. One period control serves all three, so "which period" has
  // one answer on this page whatever is selected.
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
  // Which section the printer was asked for; null means the whole sheet.
  const [printOnly, setPrintOnly] = useState<string | null>(null)
  // The language the generated document is printed in: the paper is Arabic
  // unless he asks for the English copy.
  const [printLang, setPrintLang] = useState<PrintLang>('ar')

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
      setProblem(failure instanceof Error ? failure.message : String(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  /** The whole sheet, every section on it. */
  async function printSheet() {
    if (needsReading && !(await read())) return
    setPrintOnly(null)
    // A report that has a document on the server prints that document: the same
    // header, logo, A4 margins and page numbers as the permit, instead of a
    // screenshot of this screen. The rest still go through the browser until
    // they have a template of their own.
    const document = await reportDocument()
    if (document !== null) {
      await openPdf(document)
      return
    }
    // Let the state above land in the page before the paper is taken.
    await new Promise((resolve) => setTimeout(resolve, 250))
    window.print()
  }

  /** The server document for the report on screen, when one exists. */
  async function reportDocument(): Promise<Blob | null> {
    try {
      if (report === 'daily') return await fetchDailyReportPdf(day, printLang)
      if (report === 'stock') return await fetchStockReportPdf(to, printLang)
      if (report === 'expiry') return await fetchExpiryReportPdf(to, printLang)
      if (report === 'movements') return await fetchMovementsReportPdf(period.from, period.to, groupBy, printLang)
      if (report === 'keeper') return await fetchStorekeeperReportPdf(keeperId, period.from, period.to, printLang)
      if (report === 'slow') return await fetchSlowStockReportPdf(to, printLang)
      return null
    } catch (failure) {
      // A document the server could not make is said out loud, never silently
      // replaced by the browser's own printout.
      setProblem(failure instanceof Error ? failure.message : String(failure))
      return null
    }
  }

  /** Open the generated PDF in a tab, or hand it to the browser as a file. */
  async function openPdf(blob: Blob): Promise<void> {
    const tab = window.open('', '_blank')
    const url = URL.createObjectURL(blob)
    if (tab === null) {
      const link = document.createElement('a')
      link.href = url
      link.download = `${report}-${period.from}${printLang === 'en' ? '-en' : ''}.pdf`
      link.click()
    } else {
      tab.location.href = url
    }
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  /**
   * One section on its own, under the same document header.
   *
   * Where the server prints that section as its own document, the section print
   * opens that document: the sheet then leaves on the shared A4 template instead of
   * as a picture of the screen, and still only holds the section that was asked for
   * (owner, 2026-12-12). Sections the server has no document for keep the browser's
   * printer, which is what prints them today.
   */
  /**
   * The server document for one section, where the server prints that section on
   * its own sheet. Null means the section has no document yet and prints from the
   * screen, which is what it does today.
   */
  function sectionDocument(id: string): Promise<Blob> | null {
    if (report === 'daily' && id === 'daily') return fetchDailyReportPdf(day, printLang)
    if (report === 'movements' && id === 'movements') {
      return fetchMovementsReportPdf(period.from, period.to, groupBy, printLang)
    }
    if (report === 'keeper' && id === 'keeper') {
      return fetchStorekeeperReportPdf(keeperId, period.from, period.to, printLang)
    }
    if (report === 'expiry' && id === 'expiry') return fetchExpiryReportPdf(to, printLang)
    if (report === 'slow' && id === 'slow') return fetchSlowStockReportPdf(to, printLang)
    if (report === 'stock' && id === 'summary') {
      return fetchStockSummaryPdf(period.from, period.to, printLang)
    }
    if (report === 'stock' && id === 'reconciliation') return fetchReconciliationPdf(today, printLang)
    if (report === 'stock' && id === 'aging') return fetchAgingPdf(24, printLang)
    return null
  }

  async function printSection(id: string) {
    if (needsReading && !(await read())) return
    const requested = sectionDocument(id)
    if (requested !== null) {
      await openPdf(await requested)
      return
    }
    setPrintOnly(id)
    await new Promise((resolve) => setTimeout(resolve, 250))
    window.print()
    setPrintOnly(null)
  }

  async function exportWorkbook(path: string, fallbackName: string) {
    setProblem(null)
    try {
      await downloadExport(path, fallbackName)
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const numbers = kpis.data as Kpis | null
  const sheet = reconciliation.data as Reconciliation | null
  const expiryRows = (expiry.data as ExpiryRow[] | null) ?? []
  const agingRows = (aging.data as AgingBucket[] | null) ?? []
  const slowReport = (slow.data as SlowMovingReport | null) ?? { days: 60, rows: [] }

  // A search box and paging over each long table. Called above the forbidden
  // check so the hooks never come and go with the data.
  // The permits behind the storekeeper's numbers, searchable the same way the
  // other report tables are.
  const keeperPermitsTable = useTable(keeperReport?.permits ?? [], (row) =>
    [row.permitNo, row.items, row.chambers, row.status].join(' '),
  )
  const movementsTable = useTable(movementReport?.rows ?? [], (row) => row.keyLabel)
  const expiryTable = useTable(expiryRows, (row) =>
    [row.chamberCode, row.itemNameAr, row.itemCode, row.productionDate, formatDate(row.productionDate), row.expiryDate, formatDate(row.expiryDate)].join(' '),
  )
  const slowTable = useTable(slowReport.rows, (row) =>
    [row.chamberCode, row.itemNameAr, row.itemCode, row.lastOutflowDate, formatDate(row.lastOutflowDate), row.expiryDate, formatDate(row.expiryDate)].join(' '),
  )

  if (kpis.forbidden) return <ForbiddenNotice />

  const keepers = (people.data?.data ?? []) as Array<{ id: string; fullName: string; username: string }>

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

  const excel: { label: string; run: () => void } | null =
    report === 'stock'
      ? {
          label: t('repdoc.excelStock'),
          run: () => void exportWorkbook(`/exports/stock.xlsx?asOf=${today}`, `stock-${today}.xlsx`),
        }
      : report === 'daily'
        ? {
            label: t('repdoc.excelDaily'),
            run: () => {
              if (rangeProblem()) return
              void exportWorkbook(
                `/exports/dispatch-daily.xlsx?from=${period.from}&to=${period.to}`,
                `daily-${period.from}-${period.to}.xlsx`,
              )
            },
          }
        : report === 'movements'
          ? {
              label: t('repdoc.excelMovements'),
              run: () => {
                if (rangeProblem()) return
                void exportWorkbook(
                  `/exports/movements.xlsx?from=${period.from}&to=${period.to}&groupBy=${groupBy}`,
                  `movements-${period.from}-${period.to}.xlsx`,
                )
              },
            }
          : report === 'expiry'
            ? {
                label: t('repdoc.excelExpiry'),
                run: () => void exportWorkbook(`/exports/expiry.xlsx?asOf=${today}`, `expiry-${today}.xlsx`),
              }
            : null

  /** What every printable section needs to send itself to the printer alone. */
  const blockPrint = {
    printOnly,
    printLabel: t('repdoc.printSection'),
    onPrint: (id: string) => void printSection(id),
  }

  return (
    <div className="page reports-page">
      <article className={printOnly === null ? 'rdoc' : 'rdoc print-one'}>
        <header className="rdoc-head">
          <div className="rdoc-org">
            {logo === null ? (
              <span className="rdoc-mark" aria-hidden="true">
                ش
              </span>
            ) : (
              <img className="rdoc-mark rdoc-logo" src={logo} alt="" />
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

        <div className="rdoc-body">
          {/* What can be produced. Each card says what the report holds, so a
              person opening the page does not have to try them to find out. */}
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
                <Button variant="ghost" type="button" onClick={() => void printSheet()}>
                  {t('repdoc.print')}
                </Button>
                {excel !== null && (
                  <Button variant="ghost" type="button" onClick={excel.run}>
                    {excel.label}
                  </Button>
                )}
                {report === 'daily' && (
                  <Button variant="ghost" type="button"
                    onClick={() => {
                      if (rangeProblem()) return
                      void exportWorkbook(
                        `/exports/daily-management.xlsx?date=${mode === 'day' ? day : from}`,
                        `daily-management-${mode === 'day' ? day : from}.xlsx`,
                      )
                    }}>
                    {t('repdoc.excelDailyManagement')}
                  </Button>
                )}
                {report === 'movements' && (
                  <Button variant="ghost" type="button"
                    onClick={() => {
                      if (rangeProblem()) return
                      void exportWorkbook(
                        `/exports/ledger.xlsx?from=${period.from}&to=${period.to}`,
                        `ledger-${period.from}-${period.to}.xlsx`,
                      )
                    }}>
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

          {report === 'stock' && (
            <>
              <Block id="summary" title={t('repdoc.summary')} {...blockPrint}>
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
              <Block id="reconciliation" title={t('admin.reports.reconciliation')} lead={t('admin.reports.reconciliationNote')} {...blockPrint}>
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
              <Block id="aging" title={t('admin.reports.aging')} {...blockPrint}>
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
          )}

          {report === 'daily' && daily === null && dailyRange === null && (
            <Block id="daily" title={t('admin.reports.daily.title')} {...blockPrint}>
              <p className="rdoc-empty">{t('admin.reports.daily.hint')}</p>
            </Block>
          )}

          {report === 'daily' && daily !== null && (
            <Block id="daily" title={t('admin.reports.daily.title')} {...blockPrint}>
              {daily.rows.length === 0 ? (
                <p className="rdoc-empty">{t('admin.reports.daily.empty')}</p>
              ) : (
                <DayTable sheet={daily} />
              )}
            </Block>
          )}

          {/* A range is one sheet per day, and each day prints on its own: he
              reconciles a day, not a month. */}
          {report === 'daily' && dailyRange !== null && dailyRange.days.length === 0 && (
            <Block id="daily" title={t('admin.reports.daily.title')} {...blockPrint}>
              <p className="rdoc-empty">{t('admin.reports.daily.empty')}</p>
            </Block>
          )}

          {report === 'daily' &&
            dailyRange !== null &&
            dailyRange.days.map((sheetDay, index) => (
              <Block
                key={sheetDay.date}
                id={`day-${sheetDay.date}`}
                title={formatDate(sheetDay.date)}
                newPage={index > 0}
                {...blockPrint}
              >
                <DayTable sheet={sheetDay} />
              </Block>
            ))}

          {report === 'movements' && (
            <Block id="movements" title={t('admin.reports.movementsTitle')} {...blockPrint}>
              {movementReport === null ? (
                <p className="rdoc-empty">{t('repdoc.readHint')}</p>
              ) : movementReport.rows.length === 0 ? (
                <p className="rdoc-empty">{t('repdoc.empty')}</p>
              ) : (
                <>
                  {movementsTable.tools}
                  <ScrollBox>
                  <table className="rdoc-table rdoc-table-desk">
                    <colgroup>
                      {/* Eight columns: the group, then six figures and the net.
                          The widths add to 100 so the last column keeps its room
                          and a total like 6128.001 does not stack one digit per
                          line (seen at 1200px, 2026-12-12). */}
                      <col className="w-20" />
                      <col className="w-11" />
                      <col className="w-11" />
                      <col className="w-11" />
                      <col className="w-11" />
                      <col className="w-11" />
                      <col className="w-11" />
                      <col className="w-14" />
                    </colgroup>
                    <thead>
                      <tr>
                        <th>{t(`admin.reports.group.${movementReport.groupBy}`)}</th>
                        <th className="rdoc-num">{t('admin.reports.inflow')}</th>
                        <th className="rdoc-num">{t('admin.reports.returned')}</th>
                        <th className="rdoc-num">{t('admin.reports.outflow')}</th>
                        <th className="rdoc-num">{t('admin.reports.adjustmentIn')}</th>
                        <th className="rdoc-num">{t('admin.reports.adjustmentOut')}</th>
                        <th className="rdoc-num">{t('admin.reports.reversal')}</th>
                        <th className="rdoc-num">{t('repdoc.net')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {movementsTable.visible.map(({ row, offPage }) => (
                        <tr key={row.key} className={rowClass(offPage)}>
                          <td>
                            {movementReport.groupBy === 'type'
                              ? t(`admin.reports.movementType.${row.key}`, { defaultValue: row.keyLabel })
                              : row.keyLabel}
                          </td>
                          <td className="rdoc-num" dir="ltr">
                            {formatQty(row.inflow)}
                          </td>
                          <td className="rdoc-num" dir="ltr">
                            {formatQty(row.returned)}
                          </td>
                          <td className="rdoc-num" dir="ltr">
                            {formatQty(row.outflow)}
                          </td>
                          <td className="rdoc-num" dir="ltr">
                            {formatQty(row.adjustmentIn)}
                          </td>
                          <td className="rdoc-num" dir="ltr">
                            {formatQty(row.adjustmentOut)}
                          </td>
                          <td className="rdoc-num" dir="ltr">
                            {formatQty(row.reversal)}
                          </td>
                          <td className="rdoc-num" dir="ltr">
                            {formatQty(row.net)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td>{t('repdoc.total')}</td>
                        <td className="rdoc-num" dir="ltr">
                          {formatQty(sumOf(movementsTable.found, (row) => row.inflow))}
                        </td>
                        <td className="rdoc-num" dir="ltr">
                          {formatQty(sumOf(movementsTable.found, (row) => row.returned))}
                        </td>
                        <td className="rdoc-num" dir="ltr">
                          {formatQty(sumOf(movementsTable.found, (row) => row.outflow))}
                        </td>
                        <td className="rdoc-num" dir="ltr">
                          {formatQty(sumOf(movementsTable.found, (row) => row.adjustmentIn))}
                        </td>
                        <td className="rdoc-num" dir="ltr">
                          {formatQty(sumOf(movementsTable.found, (row) => row.adjustmentOut))}
                        </td>
                        <td className="rdoc-num" dir="ltr">
                          {formatQty(sumOf(movementsTable.found, (row) => row.reversal))}
                        </td>
                        <td className="rdoc-num" dir="ltr">
                          {formatQty(sumOf(movementsTable.found, (row) => row.net))}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                  </ScrollBox>
                  <Stack
                    lines={movementsTable.visible
                      .filter((entry) => !entry.offPage)
                      .map(({ row }) => ({
                      key: row.key,
                      title: row.keyLabel,
                      cells: [
                        [t('admin.reports.inflow'), formatQty(row.inflow)],
                        [t('admin.reports.outflow'), formatQty(row.outflow)],
                        [t('repdoc.net'), formatQty(row.net)],
                      ],
                    }))}
                  />
                </>
              )}
            </Block>
          )}

          {report === 'keeper' && (
            <Block id="keeper" title={t('admin.reports.storekeeperTitle')} {...blockPrint}>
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
          )}

          {report === 'expiry' && (
            <Block id="expiry" title={t('admin.reports.expiry')} lead={t('admin.reports.expiryLead')} {...blockPrint}>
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
          )}

          {report === 'slow' && (
            <Block id="slow" title={t('admin.reports.slowTitle')} lead={t('admin.reports.slowLead', { days: slowReport.days })} {...blockPrint}>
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
                        [
                          t('admin.reports.slowIdle'),
                          row.daysWithoutOutflow,
                        ],
                        [t('admin.reports.expires'), formatDate(row.expiryDate)],
                      ],
                    }))}
                  />
                </>
              )}
            </Block>
          )}
        </div>
      </article>
    </div>
  )
}
