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
 *
 * The page is the sheet, the head, the two screen-only blocks, and one section
 * per report; this file decides which section and builds the workbook link.
 */
import { useTranslation } from 'react-i18next'
import { ForbiddenNotice } from '../ui'
import { ReportsControls } from './ReportsControls'
import { ReportsHeader } from './ReportsHeader'
import { DailyReport } from './sections/DailyReport'
import { ExpiryReport } from './sections/ExpiryReport'
import { KeeperReport } from './sections/KeeperReport'
import { MovementsReport } from './sections/MovementsReport'
import { SlowReport } from './sections/SlowReport'
import { StockReport } from './sections/StockReport'
import type { SectionProps } from './types'
import { useReportData } from './useReportData'
import { useReportPeriod } from './useReportPeriod'
import { useReportPrint } from './useReportPrint'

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

  const data = useReportData({ can })
  const run = useReportPeriod({ today: data.today, monthAgo: data.monthAgo })
  const print = useReportPrint({ run, today: data.today })

  if (data.kpis.forbidden) return <ForbiddenNotice />

  const { report, mode, day, from, to, groupBy, period, rangeProblem } = run
  const { exportWorkbook } = print

  const excel: { label: string; run: () => void } | null =
    report === 'stock'
      ? {
          label: t('repdoc.excelStock'),
          run: () => void exportWorkbook(`/exports/stock.xlsx?asOf=${data.today}`, `stock-${data.today}.xlsx`),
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
                run: () => void exportWorkbook(`/exports/expiry.xlsx?asOf=${data.today}`, `expiry-${data.today}.xlsx`),
              }
            : null

  const section: SectionProps = {
    data,
    run,
    print,
    can,
    onOpenBatch,
    onOpenPermit,
  }

  return (
    <div className="page reports-page">
      <article className={print.printOnly === null ? 'rdoc' : 'rdoc print-one'}>
        <ReportsHeader data={data} run={run} />
        <div className="rdoc-body">
          <ReportsControls
            data={data}
            run={run}
            excel={excel}
            onPrintSheet={() => void print.printSheet()}
            onExport={(path, fallbackName) => void exportWorkbook(path, fallbackName)}
          />

          {report === 'stock' && <StockReport {...section} />}
          {report === 'daily' && <DailyReport {...section} />}
          {report === 'movements' && <MovementsReport {...section} />}
          {report === 'keeper' && <KeeperReport {...section} />}
          {report === 'expiry' && <ExpiryReport {...section} />}
          {report === 'slow' && <SlowReport {...section} />}
        </div>
      </article>
    </div>
  )
}
