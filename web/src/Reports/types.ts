/**
 * The reports page's own vocabulary: which reports it can produce, and the
 * bundle of state each section is drawn from.
 */
import type { useReportData } from './useReportData'
import type { useReportPeriod } from './useReportPeriod'
import type { useReportPrint } from './useReportPrint'

export type ReportId = 'stock' | 'daily' | 'movements' | 'keeper' | 'expiry' | 'slow'

/** The reports the page can produce, in the order they are offered. */
export const REPORTS: ReportId[] = ['stock', 'daily', 'movements', 'keeper', 'expiry', 'slow']

/** What every printable section needs to send itself to the printer alone. */
export interface PrintBits {
  /** The section the printer was asked for; null prints the whole sheet. */
  printOnly: string | null
  printLabel: string
  onPrint: (id: string) => void
}

/** Everything a report section reads. One bundle, so a section takes one prop. */
export interface SectionProps {
  data: ReturnType<typeof useReportData>
  run: ReturnType<typeof useReportPeriod>
  print: ReturnType<typeof useReportPrint>
  /** What this person is allowed to read; a block he cannot read is not drawn. */
  can: (capability: string) => boolean
  onOpenBatch?: (target: { itemId: string; expiryDate: string }) => void
  onOpenPermit?: (permitId: string) => void
}
