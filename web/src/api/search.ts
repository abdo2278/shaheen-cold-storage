/**
 * The one search behind the command palette.
 */
import { call } from './core'
import type { PermitDirection } from './permits'

/**
 * The search box's one call.
 *
 * Three groups come back already narrowed to what this person may see, so the
 * box never holds a row the server would refuse to open. The groups are typed
 * apart rather than as one wide row, because a permit, an item and a batch say
 * different things and the box draws each one differently.
 */
export type SearchPermitHit = {
  id: string
  permitNo: string
  permitYear: number
  permitDate: string | null
  direction: PermitDirection | null
  status: string
  destinationName: string | null
  lineCount: number
}

export type SearchItemHit = {
  id: string
  code: string
  nameAr: string
  nameEn: string | null
  categoryName: string
}

export type SearchBatchHit = {
  id: string
  itemId: string
  chamberCode: string
  itemCode: string
  itemNameAr: string
  productionDate: string
  expiryDate: string
  qtyOnHand: string
}

export type SearchHit = SearchPermitHit | SearchItemHit | SearchBatchHit

export type SearchResults = {
  query: string
  permits: SearchPermitHit[]
  items: SearchItemHit[]
  batches: SearchBatchHit[]
}

export async function searchAll(q: string): Promise<SearchResults> {
  return call<SearchResults>(`/search?q=${encodeURIComponent(q)}`)
}
