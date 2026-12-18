/**
 * The item screen's small vocabulary: the code shape, the page size, today, and
 * how a shelf life reads.
 */
import type { useTranslation } from 'react-i18next'
import type { ItemRecord } from '../api'

export const CODE = /^[A-Z0-9][A-Z0-9-]*$/
export const ITEMS_PAGE = 30

export function todayIso(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

/** "12 شهر" or "بلا صلاحية": the same words in the list and in the panel. */
export function shelfLifeLabel(t: ReturnType<typeof useTranslation>['t'], item: ItemRecord): string {
  return item.shelfLifeMonths === null ? t('items.monthsNone') : t('items.months', { count: item.shelfLifeMonths })
}
