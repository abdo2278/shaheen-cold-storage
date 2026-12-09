/**
 * Batch rules (plan section 7.9).
 *
 * Creating a batch with an opening quantity writes a movement, never a bare
 * balance, so the ledger is the only place stock comes from. That is the whole
 * "balances tie to the ledger" exit criterion, enforced at the point of entry.
 */
import { withTransaction } from '../../db/pool.js'
import { appendAudit } from '../../plugins/audit.js'
import { errors } from '../../lib/errors.js'
import { bandSql, loadThresholds, type ExpiryBand, type ExpiryThresholds } from '../../lib/expiry.js'
import { assertChamberAllowed, assertReadInChamber, chamberScope } from '../../lib/scope.js'
import type { AuthContext } from '../../types/fastify.js'
import * as movementsRepo from '../movements/repository.js'
import * as repo from './repository.js'

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

export async function list(filters: repo.ListFilters, actor: AuthContext): Promise<repo.BatchRow[]> {
  const thresholds = await loadThresholds()
  return repo.list(bandSql('b.expiry_date', thresholds), { ...filters, scopeWarehouseIds: chamberScope(actor) })
}

export type BatchPage = { rows: repo.BatchRow[]; nextCursor: string | null; total: number }

/**
 * One page of batches, plus the marker for the next page.
 *
 * One row past the page is read and thrown away: it is the anchor for the next
 * cursor, so the last row the screen showed is never asked for twice and no row
 * between two pages is lost. Without this the list silently stopped at its page
 * size, which is how a batch that exists looks missing.
 */
export async function listPage(filters: repo.ListFilters, actor: AuthContext): Promise<BatchPage> {
  const thresholds = await loadThresholds()
  const band = bandSql('b.expiry_date', thresholds)
  const order = filters.orderBy ?? 'created'
  const scoped = { ...filters, scopeWarehouseIds: chamberScope(actor) }

  // A page number needs an offset and a count, so the screens get both. The
  // cursor is still returned for anything that reads this endpoint a page at a
  // time, but the page line comes from the count.
  const fetched = await repo.list(band, { ...scoped, limit: filters.limit + 1 })
  const total = await repo.count(band, scoped)
  const rows = fetched.slice(0, filters.limit)
  // The cursor is the last row the caller was shown, not the probe row: the next
  // page starts after it, so nothing is skipped and the probe is simply read again.
  const last = fetched.length > filters.limit ? rows[rows.length - 1] : undefined
  return {
    rows,
    nextCursor: last === undefined ? null : repo.encodeBatchCursor(last, order),
    total,
  }
}

export async function get(id: string): Promise<repo.BatchRow> {
  const thresholds = await loadThresholds()
  const batch = await repo.findById(id, bandSql('b.expiry_date', thresholds))
  if (batch === undefined) throw errors.notFound('Batch')
  return batch
}

/** The batch, if it is in one of the actor's chambers. */
export async function getForActor(actor: AuthContext, id: string): Promise<repo.BatchRow> {
  const batch = await get(id)
  assertReadInChamber(actor, batch.warehouseId)
  return batch
}

export type CreateBatchInput = {
  warehouseId: string
  itemId: string
  productionDate: string
  openingQty: number
  note?: string
}

export async function create(actor: AuthContext, input: CreateBatchInput): Promise<repo.BatchRow> {
  // A storekeeper opens stock only in a chamber that is theirs.
  assertChamberAllowed(actor, input.warehouseId)
  if (input.productionDate > today()) {
    throw errors.validationFailed([
      { path: 'productionDate', message: 'A production date cannot be in the future' },
    ])
  }

  const existing = await repo.findByTriple(input.warehouseId, input.itemId, input.productionDate)
  if (existing !== undefined) {
    throw errors.conflict('BATCH_EXISTS', 'This item already has a batch for that production date', {
      batchId: existing.id,
    })
  }

  // The expiry is computed once, from the shelf-life version in force on the
  // production date, and never recomputed automatically (plan section 5.10).
  const shelfLife = await repo.findShelfLifeForDate(input.itemId, input.productionDate)
  if (shelfLife === undefined) {
    throw errors.validationFailed([
      {
        path: 'itemId',
        message: 'This item has no shelf-life version in force on that production date',
      },
    ])
  }

  const batchId = await withTransaction(async (tx) => {
    const batch = await repo.insert(tx, {
      warehouseId: input.warehouseId,
      itemId: input.itemId,
      productionDate: input.productionDate,
      shelfLifeMonths: shelfLife.months,
      shelfLifeVersionId: shelfLife.versionId,
      createdBy: actor.userId,
    })

    await repo.insertBalance(tx, batch.id)

    if (input.openingQty > 0) {
      const opening = await movementsRepo.insertMovement(tx, {
        batchId: batch.id,
        type: 'inflow',
        qty: input.openingQty,
        qtyDelta: input.openingQty,
        // The opening quantity is recorded on the day it was entered, not on
        // the production date: it is when the stock was counted into the system.
        movementDate: today(),
        permitId: null,
        destinationId: null,
        receiverName: null,
        storekeeperUserId: actor.userId,
        approvedBy: null,
        reversesMovementId: null,
        // Arabic, because this text is what the ledger shows under السبب on an
        // Arabic screen.
        reason: input.note ?? 'رصيد افتتاحي',
        deviceId: actor.deviceId,
      })

      await movementsRepo.updateBalance(tx, batch.id, input.openingQty)

      await appendAudit(tx, {
        actorUserId: actor.userId,
        roleAtTime: actor.role,
        action: 'movement.inflow',
        entity: 'movement',
        entityId: opening.id,
        after: { batchId: batch.id, qty: input.openingQty, reason: input.note ?? 'رصيد افتتاحي' },
        requestId: actor.requestId,
        deviceId: actor.deviceId,
      })
    }

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'batch.created',
      entity: 'batch',
      entityId: batch.id,
      after: {
        warehouseId: input.warehouseId,
        itemId: input.itemId,
        productionDate: input.productionDate,
        expiryDate: batch.expiryDate,
        openingQty: input.openingQty,
      },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })

    return batch.id
  }).catch((error: unknown) => {
    // Two admins creating the same triple at once: the UNIQUE index is the
    // arbiter, and the loser gets the same 409 as the sequential case.
    if ((error as { code?: string }).code === '23505') {
      throw errors.conflict('BATCH_EXISTS', 'This item already has a batch for that production date')
    }
    throw error
  })

  return get(batchId)
}

export type BatchMovementPage = {
  rows: Awaited<ReturnType<typeof movementsRepo.forBatch>>
  nextCursor: string | null
}

/** Every movement on one batch, a page at a time, newest first. */
export async function movements(
  batchId: string,
  limit: number,
  cursor?: string,
  actor?: AuthContext,
): Promise<BatchMovementPage> {
  const batch = await get(batchId)
  if (actor !== undefined) assertReadInChamber(actor, batch.warehouseId)
  const decoded = cursor === undefined ? null : repo.decodeMovementCursor(cursor)
  const fetched = await movementsRepo.forBatch(batchId, limit + 1, decoded)
  const rows = fetched.slice(0, limit)
  const last = fetched.length > limit ? rows[rows.length - 1] : undefined
  return {
    rows,
    nextCursor: last === undefined ? null : repo.encodeMovementCursor(last),
  }
}

export type { ExpiryBand, ExpiryThresholds }
