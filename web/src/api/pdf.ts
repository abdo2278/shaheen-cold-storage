/**
 * Every printout, fetched as a blob so a screen can hand it to the browser or
 * share it directly via the Web Share API on mobile.
 */
import { MOCKS_ENABLED, ApiError, Forbidden, fetchAuthed, isMock } from './core'
import type { MovementGroupBy } from './reports'

/** Which face a printout is drawn in: the Arabic one, or the English one. */
export type PrintLang = 'ar' | 'en'

/** The query suffix that asks for a language, empty for the Arabic default. */
function langQuery(lang: PrintLang): string {
  return lang === 'en' ? '?lang=en' : ''
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Chrome keeps the blob alive for the download it just started; a longer wait
  // would only leak it.
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

/** True when this browser can share a PDF file directly (e.g. WhatsApp on mobile). */
export function canSharePdf(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false
  if (typeof navigator.canShare !== 'function' || typeof File === 'undefined') return false
  try {
    return navigator.canShare({ files: [new File([], 'permit.pdf', { type: 'application/pdf' })] })
  } catch {
    return false
  }
}

/** Share a PDF blob via native share sheet when available, otherwise download it. */
export async function shareOrDownloadPdf(blob: Blob, filename: string, title?: string): Promise<'shared' | 'downloaded'> {
  if (canSharePdf()) {
    const file = new File([blob], filename, { type: 'application/pdf' })
    try {
      await navigator.share({ files: [file], title: title ?? filename })
      return 'shared'
    } catch (error) {
      // User dismissed the share sheet: not an error, do not force a download.
      if (error instanceof DOMException && error.name === 'AbortError') return 'shared'
    }
  }
  triggerDownload(blob, filename)
  return 'downloaded'
}

export async function fetchPermitDocumentBlob(permitId: string, lang: PrintLang = 'ar'): Promise<Blob> {
  const response = await fetchAuthed(`/permits/${encodeURIComponent(permitId)}/pdf${langQuery(lang)}`)
  if (!response.ok) {
    if (response.status === 403) throw new Forbidden('forbidden')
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
  return await response.blob()
}

export async function downloadPermitPdf(permitId: string, lang: PrintLang = 'ar'): Promise<void> {
  const blob = await fetchPermitDocumentBlob(permitId, lang)
  triggerDownload(blob, `permit-${permitId}${lang === 'en' ? '-en' : ''}.pdf`)
}

export async function sharePermitPdf(permitId: string, permitNo: string, lang: PrintLang = 'ar'): Promise<'shared' | 'downloaded'> {
  const blob = await fetchPermitDocumentBlob(permitId, lang)
  const safeNo = permitNo.replace(/[^\w\u0600-\u06FF-]+/g, '-')
  return shareOrDownloadPdf(blob, `permit-${safeNo}${lang === 'en' ? '-en' : ''}.pdf`, permitNo)
}

export async function fetchPermitPdf(movementId: string, lang: PrintLang = 'ar'): Promise<Blob> {
  if (MOCKS_ENABLED && isMock()) throw new Error('PERMIT_NEEDS_SERVER')
  const response = await fetchAuthed(`/movements/${encodeURIComponent(movementId)}/permit.pdf${langQuery(lang)}`, {
    method: 'POST',
  })
  if (response.status === 403) throw new Forbidden('forbidden')
  if (!response.ok) {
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

async function fetchReportPdf(path: string, lang: PrintLang): Promise<Blob> {
  if (MOCKS_ENABLED && isMock()) throw new Error('REPORT_NEEDS_SERVER')
  const response = await fetchAuthed(`${path}${path.includes('?') ? '&' : '?'}${lang === 'en' ? 'lang=en' : 'lang=ar'}`)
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

export function fetchDailyReportPdf(date: string, lang: PrintLang = 'ar'): Promise<Blob> {
  return fetchReportPdf(`/documents/daily-report.pdf?date=${encodeURIComponent(date)}`, lang)
}

export function fetchStockReportPdf(asOf: string, lang: PrintLang = 'ar'): Promise<Blob> {
  return fetchReportPdf(`/documents/stock-report.pdf?asOf=${encodeURIComponent(asOf)}`, lang)
}

export function fetchReconciliationPdf(date: string, lang: PrintLang = 'ar'): Promise<Blob> {
  return fetchReportPdf(`/documents/reconciliation.pdf?date=${encodeURIComponent(date)}`, lang)
}

export function fetchAgingPdf(olderThanHours = 24, lang: PrintLang = 'ar'): Promise<Blob> {
  return fetchReportPdf(`/documents/aging.pdf?olderThanHours=${olderThanHours}`, lang)
}

export function fetchStockSummaryPdf(from: string, to: string, lang: PrintLang = 'ar'): Promise<Blob> {
  return fetchReportPdf(`/documents/stock-summary.pdf?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, lang)
}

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

export function fetchSlowStockReportPdf(asOf: string, lang: PrintLang = 'ar'): Promise<Blob> {
  return fetchReportPdf(`/documents/slow-stock-report.pdf?asOf=${encodeURIComponent(asOf)}`, lang)
}

export function fetchStorekeeperReportPdf(
  userId: string,
  from: string,
  to: string,
  lang: PrintLang = 'ar',
): Promise<Blob> {
  const params = new URLSearchParams({ userId, from, to })
  return fetchReportPdf(`/documents/storekeeper-report.pdf?${params.toString()}`, lang)
}

export function fetchMovementsReportPdf(
  from: string,
  to: string,
  groupBy: MovementGroupBy,
  lang: PrintLang = 'ar',
): Promise<Blob> {
  const params = new URLSearchParams({ from, to, groupBy })
  return fetchReportPdf(`/documents/movements-report.pdf?${params.toString()}`, lang)
}

export function fetchCountSheetPdf(warehouseId: string, lang: PrintLang = 'ar'): Promise<Blob> {
  return fetchReportPdf(`/documents/count-sheet.pdf?warehouseId=${encodeURIComponent(warehouseId)}`, lang)
}

export function fetchExpiryReportPdf(asOf: string, lang: PrintLang = 'ar'): Promise<Blob> {
  return fetchReportPdf(`/documents/expiry-report.pdf?asOf=${encodeURIComponent(asOf)}`, lang)
}

export async function fetchReceiptNotePdf(movementId: string, lang: PrintLang = 'ar'): Promise<Blob> {
  if (MOCKS_ENABLED && isMock()) throw new Error('PERMIT_NEEDS_SERVER')
  const response = await fetchAuthed(
    `/documents/receipt-note.pdf?movementId=${encodeURIComponent(movementId)}${lang === 'en' ? '&lang=en' : ''}`,
  )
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
