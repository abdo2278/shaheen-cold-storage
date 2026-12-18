/**
 * Where each item sits, for the catalogue cards.
 *
 * The card answers "how much is there, where, and what expires first", and no
 * single endpoint answers that for a page of items: the item's own page does it
 * for one item. So the catalogue reads each chamber once and adds the items up
 * here. Ten chambers is ten requests inside one cached read, and no field was
 * added to the API.
 */
import { useCallback, useMemo } from 'react'
import { fetchChamberContents, fetchChamberRows, type ChamberContents } from '../api'
import { useQuery } from '../query'

export interface ItemPlace {
  chamberId: string
  chamberName: string
  cartons: number
  batches: number
  nearestExpiry: string | null
}

export interface ItemStock {
  cartons: number
  batches: number
  places: ItemPlace[]
  nearestExpiry: string | null
  bands: Record<string, number>
}

export interface ItemStockIndex {
  byItem: Map<string, ItemStock>
  loading: boolean
  failed: boolean
}

/** The contents of every chamber, under one key, read once. */
const ALL_CONTENTS = 'chamber:contents:all'

export function useItemStock(): ItemStockIndex {
  const all = useQuery<ChamberContents[]>(
    ALL_CONTENTS,
    useCallback(async () => {
      const chambers = await fetchChamberRows()
      return Promise.all(chambers.map((chamber) => fetchChamberContents(chamber.id)))
    }, []),
  )

  const byItem = useMemo(() => {
    const index = new Map<string, ItemStock>()
    for (const chamber of all.data ?? []) {
      for (const item of chamber.items) {
        const entry = index.get(item.itemId) ?? {
          cartons: 0,
          batches: 0,
          places: [],
          nearestExpiry: null,
          bands: {},
        }
        const cartons = Number(item.cartons)
        const quantity = Number.isFinite(cartons) ? cartons : 0
        entry.cartons += quantity
        entry.batches += item.batches
        entry.places.push({
          chamberId: chamber.warehouse.id,
          chamberName: chamber.warehouse.nameAr,
          cartons: quantity,
          batches: item.batches,
          nearestExpiry: item.nearestExpiry,
        })
        if (item.nearestExpiry !== null && (entry.nearestExpiry === null || item.nearestExpiry < entry.nearestExpiry)) {
          entry.nearestExpiry = item.nearestExpiry
        }
        for (const [band, value] of Object.entries(item.bands)) {
          entry.bands[band] = (entry.bands[band] ?? 0) + Number(value ?? 0)
        }
        index.set(item.itemId, entry)
      }
    }
    for (const entry of index.values()) entry.places.sort((left, right) => right.cartons - left.cartons)
    return index
  }, [all.data])

  return { byItem, loading: all.loading, failed: all.error !== null }
}
