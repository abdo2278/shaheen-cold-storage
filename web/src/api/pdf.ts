/**
 * Every printout, fetched as a blob so a screen can hand it to the browser.
 */
import { MOCKS_ENABLED, API, ApiError, Forbidden, authHeaders, isMock } from './core'
import type { MovementGroupBy } from './reports'

/**
 * The permit as the server draws it: a real PDF of the إذن, every line on it,
 * not the browser's print of the page. A draft prints too, which is the point:
 * the storekeeper signs the paper before the stock moves.
 */
/** Which face a printout is drawn in: the Arabic one, or the English one. */
export type PrintLang = 'ar' | 'en'

/** The query suffix that asks for a language, empty for the Arabic default. */
function langQuery(lang: PrintLang): string {
  return lang === 'en' ? '?lang=en' : ''
}

export async function downloadPermitPdf(permitId: string, lang: PrintLang = 'ar'): Promise<void> {
  const response = await fetch(`${API}/permits/${encodeURIComponent(permitId)}/pdf${langQuery(lang)}`, {
    credentials: 'include',
    headers: authHeaders(),
  })
  if (!response.ok) {
    const raw = await response.text()
    let message = raw
    let code = 'PDF_FAILED'
    try {
      const body = JSON.parse(raw) as { error?: { code?: string; message?: string } }
      if (body.error?.code !== undefined) {
        code = body.error.code
        message = body.error.message ?? code
      }
    } catch {
      /* not our error shape: keep the plain body */
    }
    throw new ApiError(response.status, code, message)
  }
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `permit-${permitId}${lang === 'en' ? '-en' : ''}.pdf`
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Chrome keeps the blob alive for the download it just started; a longer wait
  // would only leak it.
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

/**
 * The printable permit. The server renders it, stores it and records the job;
 * this only carries the bytes to the tab, so a permit that fails to render says
 * so instead of opening a blank page.
 */
export async function fetchPermitPdf(movementId: string, lang: PrintLang = 'ar'): Promise<Blob> {
  if (MOCKS_ENABLED && isMock()) throw new Error('PERMIT_NEEDS_SERVER')
  const response = await fetch(`${API}/movements/${movementId}/permit.pdf${langQuery(lang)}`, {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(),
  })
  if (response.status === 403) throw new Forbidden('forbidden')
  if (!response.ok) {
    // The permit job names what went wrong (no browser, or the print failed);
    // carry that code so the screen can say it in Arabic.
    const raw = await response.text()
    try {
      const body = JSON.parse(raw) as { error?: { code?: string; message?: string; details?: Record<string, unknown> } }
      if (body.error?.code !== undefined) {
        throw new ApiError(response.status, body.error.code, body.error.message ?? body.error.code, body.error.details ?? {})
      }
    } catch (failure) {
      if (failure instanceof ApiError) throw failure
    }
    throw new ApiError(response.status, 'UNKNOWN', raw)
  }
  return await response.blob()
}

/**
 * A report as the server's own A4 document: the same header, logo, margins and
 * page numbering as the permit and the received note.
 *
 * The reports screen used to call window.print() on itself, so the sheet was a
 * screenshot of the app: the shell's column, the on-screen cards, the controls.
 * These three carry the document template instead (owner, 2026-12-14).
 */
async function fetchReportPdf(path: string, lang: PrintLang): Promise<Blob> {
  if (MOCKS_ENABLED && isMock()) throw new Error('REPORT_NEEDS_SERVER')
  const response = await fetch(`${API}${path}${path.includes('?') ? '&' : '?'}${lang === 'en' ? 'lang=en' : 'lang=ar'}`, {
    credentials: 'include',
    headers: authHeaders(),
  })
  if (response.status === 403) throw new Forbidden('forbidden')
  if (!response.ok) {
    const raw = await response.text()
    try {
      const body = JSON.parse(raw) as { error?: { code?: string; message?: string } }
      if (body.error?.code !== undefined) {
        throw new ApiError(response.status, body.error.code, body.error.message ?? body.error.code)
      }
    } catch (failure) {
      if (failure instanceof ApiError) throw failure
    }
    throw new ApiError(response.status, 'UNKNOWN', raw)
  }
  return await response.blob()
}

/** الحركة اليومية: one day's movement per chamber, as the printed document. */
export function fetchDailyReportPdf(date: string, lang: PrintLang = 'ar'): Promise<Blob> {
  return fetchReportPdf(`/documents/daily-report.pdf?date=${encodeURIComponent(date)}`, lang)
}

/** المخزون الآن: the stock as at a day, as the printed document. */
export function fetchStockReportPdf(asOf: string, lang: PrintLang = 'ar'): Promise<Blob> {
  return fetchReportPdf(`/documents/stock-report.pdf?asOf=${encodeURIComponent(asOf)}`, lang)
}

/** المطابقة: one day's reconciliation on its own sheet. */
export function fetchReconciliationPdf(date: string, lang: PrintLang = 'ar'): Promise<Blob> {
  return fetchReportPdf(`/documents/reconciliation.pdf?date=${encodeURIComponent(date)}`, lang)
}

/** الأعمار: the waiting permits by chamber, on their own sheet. */
export function fetchAgingPdf(olderThanHours = 24, lang: PrintLang = 'ar'): Promise<Blob> {
  return fetchReportPdf(`/documents/aging.pdf?olderThanHours=${olderThanHours}`, lang)
}

/** الملخص: the stock report's summary section on its own sheet. */
export function fetchStockSummaryPdf(from: string, to: string, lang: PrintLang = 'ar'): Promise<Blob> {
  return fetchReportPdf(`/documents/stock-summary.pdf?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, lang)
}

/** الحركات اليدوية: one page of the ledger with its filters, as the printed document. */
export function fetchLedgerPdf(
  filters: { itemId?: string; expiryDate?: string; types?: string[]; page?: number; limit?: number },
  lang: PrintLang = 'ar',
): Promise<Blob> {
  const params = new URLSearchParams({
    page: String(filters.page ?? 1),
    limit: String(filters.limit ?? 30),
  })
  if (filters.itemId !== undefined) params.set('itemId', filters.itemId)
  if (filters.expiryDate !== undefined) params.set('expiryDate', filters.expiryDate)
  if (filters.types !== undefined && filters.types.length > 0) params.set('types', filters.types.join(','))
  return fetchReportPdf(`/documents/ledger.pdf?${params.toString()}`, lang)
}

/** الأصناف الراكدة: the batches nothing has left, as of a day, as the printed document. */
export function fetchSlowStockReportPdf(asOf: string, lang: PrintLang = 'ar'): Promise<Blob> {
  return fetchReportPdf(`/documents/slow-stock-report.pdf?asOf=${encodeURIComponent(asOf)}`, lang)
}

/** تقرير أمين المخزن: one storekeeper's work over a period, as the printed document. */
export function fetchStorekeeperReportPdf(
  userId: string,
  from: string,
  to: string,
  lang: PrintLang = 'ar',
): Promise<Blob> {
  const params = new URLSearchParams({ userId, from, to })
  return fetchReportPdf(`/documents/storekeeper-report.pdf?${params.toString()}`, lang)
}

/** تقرير الحركات: the movement over a period, grouped the way the screen grouped it. */
export function fetchMovementsReportPdf(
  from: string,
  to: string,
  groupBy: MovementGroupBy,
  lang: PrintLang = 'ar',
): Promise<Blob> {
  const params = new URLSearchParams({ from, to, groupBy })
  return fetchReportPdf(`/documents/movements-report.pdf?${params.toString()}`, lang)
}

/** ورقة الجرد: the blind count sheet for one chamber, as the printed document. */
export function fetchCountSheetPdf(warehouseId: string, lang: PrintLang = 'ar'): Promise<Blob> {
  return fetchReportPdf(`/documents/count-sheet.pdf?warehouseId=${encodeURIComponent(warehouseId)}`, lang)
}

/** الصلاحية: the batches that have expired or are about to, as a document. */
export function fetchExpiryReportPdf(asOf: string, lang: PrintLang = 'ar'): Promise<Blob> {
  return fetchReportPdf(`/documents/expiry-report.pdf?asOf=${encodeURIComponent(asOf)}`, lang)
}

/**
 * The goods received note: the delivery note's other half.
 *
 * Stock coming in used to leave no paper at all, so the chamber's increase rested
 * on the app alone. This is the sheet the deliverer signs. It is generated and
 * stored like the delivery note, so the same movement printed twice is the same
 * bytes.
 */
export async function fetchReceiptNotePdf(movementId: string, lang: PrintLang = 'ar'): Promise<Blob> {
  if (MOCKS_ENABLED && isMock()) throw new Error('PERMIT_NEEDS_SERVER')
  const response = await fetch(`${API}/documents/receipt-note.pdf?movementId=${encodeURIComponent(movementId)}${lang === 'en' ? '&lang=en' : ''}`, {
    credentials: 'include',
    headers: authHeaders(),
  })
  if (response.status === 403) throw new Forbidden('forbidden')
  if (!response.ok) {
    const raw = await response.text()
    try {
      const body = JSON.parse(raw) as { error?: { code?: string; message?: string } }
      if (body.error?.code !== undefined) {
        throw new ApiError(response.status, body.error.code, body.error.message ?? body.error.code)
      }
    } catch (failure) {
      if (failure instanceof ApiError) throw failure
    }
    throw new ApiError(response.status, 'UNKNOWN', raw)
  }
  return await response.blob()
}
