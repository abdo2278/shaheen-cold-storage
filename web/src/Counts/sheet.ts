/**
 * The count sheet's own paper: the server's A4 page for one chamber, opened the way
 * the reports are, and the list's page size.
 *
 * The sheet used to be window.print() on the screen, so it left as a picture of the
 * app. It now leaves from the same template as every other printed page
 * (owner, 2026-12-14).
 */
import { fetchCountSheetPdf } from '../api'

export const PAGE = 30

export async function openSheetPdf(warehouseId: string): Promise<void> {
  const blob = await fetchCountSheetPdf(warehouseId)
  const tab = window.open('', '_blank')
  const url = URL.createObjectURL(blob)
  if (tab === null) {
    const link = document.createElement('a')
    link.href = url
    link.download = 'count-sheet.pdf'
    link.click()
  } else {
    tab.location.href = url
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
