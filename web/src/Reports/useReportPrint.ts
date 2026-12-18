/**
 * Getting the sheet onto paper.
 *
 * A report that has a document on the server prints that document: the same
 * header, logo, A4 margins and page numbers as the permit, instead of a
 * screenshot of the screen. The rest still go through the browser until they
 * have a template of their own.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  downloadExport,
  fetchAgingPdf,
  fetchDailyReportPdf,
  fetchExpiryReportPdf,
  fetchMovementsReportPdf,
  fetchReconciliationPdf,
  fetchSlowStockReportPdf,
  fetchStockReportPdf,
  fetchStockSummaryPdf,
  fetchStorekeeperReportPdf,
  type PrintLang,
} from '../api'
import { errorTextFor } from '../error-messages'
import type { ReportPeriod } from './useReportPeriod'

export function useReportPrint({ run, today }: { run: ReportPeriod; today: string }) {
  const { t } = useTranslation()
  const { report, period, needsReading, read, day, from, to, groupBy, keeperId, setProblem } = run

  // Which section the printer was asked for; null means the whole sheet.
  const [printOnly, setPrintOnly] = useState<string | null>(null)
  // The language the generated document is printed in: the paper is Arabic
  // unless he asks for the English copy.
  const [printLang, setPrintLang] = useState<PrintLang>('ar')

  /** The whole sheet, every section on it. */
  async function printSheet() {
    if (needsReading && !(await read())) return
    setPrintOnly(null)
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
      setProblem(errorTextFor(failure))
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
      setProblem(errorTextFor(failure))
    }
  }

  /** What every printable section needs to send itself to the printer alone. */
  const blockPrint = {
    printOnly,
    printLabel: t('repdoc.printSection'),
    onPrint: (id: string) => void printSection(id),
  }

  return { printOnly, printLang, setPrintLang, printSheet, printSection, exportWorkbook, blockPrint }
}

export type ReportPrint = ReturnType<typeof useReportPrint>
