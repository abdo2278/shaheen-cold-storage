/**
 * Inventory reads (plan section 7.10).
 *
 * The expiry thresholds are read from settings on every call rather than cached,
 * because an admin changing the red band expects the screens to follow at once.
 * The cost is one small query per request.
 */
import { bandSql, loadThresholds, type ExpiryBand } from '../../lib/expiry.js'
import * as batchesRepo from '../batches/repository.js'
import * as repo from './repository.js'

export async function stock(filters: {
  warehouseId?: string
  itemId?: string
  hasStock?: boolean
  band?: ExpiryBand
  limit: number
}): Promise<batchesRepo.BatchRow[]> {
  const thresholds = await loadThresholds()
  return batchesRepo.list(bandSql('b.expiry_date', thresholds), {
    ...filters,
    hasStock: filters.hasStock ?? true,
  })
}

export async function fefo(input: { warehouseId: string; itemId: string; qty: number }) {
  const thresholds = await loadThresholds()
  return repo.fefo(bandSql('b.expiry_date', thresholds), input)
}

export async function expiry(filters: {
  warehouseId?: string
  band?: ExpiryBand
  limit: number
}): Promise<batchesRepo.BatchRow[]> {
  const thresholds = await loadThresholds()
  return batchesRepo.list(bandSql('b.expiry_date', thresholds), {
    warehouseId: filters.warehouseId,
    band: filters.band,
    hasStock: true,
    limit: filters.limit,
    cursor: null,
  })
}

export async function summary(input: { warehouseId?: string }) {
  const thresholds = await loadThresholds()
  return repo.summary(bandSql('b.expiry_date', thresholds), input)
}

export async function snapshot(warehouseId: string) {
  const thresholds = await loadThresholds()
  const batches = await repo.snapshot(bandSql('b.expiry_date', thresholds), warehouseId)

  // The phone shows when the cache was taken, so it can say "this list is from
  // 08:12" instead of pretending to be live (plan section 7.10).
  return { asOf: new Date().toISOString(), warehouseId, batches }
}
