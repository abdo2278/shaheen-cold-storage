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
import { todayInCairo } from '../../lib/dates.js'
import type { AuthContext } from '../../types/fastify.js'
import * as movementsRepo from '../movements/repository.js'
import * as permitsRepo from '../permits/repository.js'
import * as repo from './repository.js'

/**
 * Today as a business day: Cairo's calendar date, not UTC's.
 *
 * This is the date stamped on an opening movement and the date a production date
 * is checked against. Between midnight and 2am in Cairo the UTC date is still
 * yesterday, so goods produced today were refused as "in the future" and a
 * receipt taken after midnight landed on the previous day (2026-12-14).
 */
function today(): string {
  return todayInCairo()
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
      // An opening balance is a document too (owner, 2026-12-19): it takes a
      // number from the same series, issued here, in the transaction that writes
      // the movement.
      const openingDate = today()
      const openingYear = Number(openingDate.slice(0, 4))
      const openingPermitId = await permitsRepo.insertIssued(tx, {
        permitYear: openingYear,
        permitNo: await permitsRepo.nextPermitNumber(tx, openingYear),
        permitDate: openingDate,
        direction: 'inflow',
        origin: 'opening',
        storekeeperUserId: actor.userId,
        notes: 'رصيد افتتاحي',
        warehouseId: input.warehouseId,
      })
      const opening = await movementsRepo.insertMovement(tx, {
        batchId: batch.id,
        type: 'inflow',
        qty: input.openingQty,
        qtyDelta: input.openingQty,
        // The opening quantity is recorded on the day it was entered, not on
        // the production date: it is when the stock was counted into the system.
        movementDate: openingDate,
        permitId: openingPermitId,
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

export type CorrectBatchInput = {
  productionDate?: string
  warehouseId?: string
  reason: string
}

/**
 * Correcting a batch that was received wrong.
 *
 * The storekeeper takes goods in himself, so a production date typed wrong on the
 * floor is a matter of when, not if. Until now the only way back was to reverse
 * the inflow and receive the batch again, which loses the batch's identity and
 * writes two movements the ledger did not need. This corrects the batch instead:
 * the production date (and with it the expiry, recomputed from the shelf life in
 * force on that day) or the chamber it sits in, with a reason and one audit row
 * holding the old and the new.
 *
 * The ledger is untouched on purpose. The cartons did not move; what changed is
 * what the label on them says. A permit already printed keeps the dates it was
 * printed with, because the paper is a record of that day, not a live view.
 */
export async function correct(actor: AuthContext, id: string, input: CorrectBatchInput): Promise<repo.BatchRow> {
  const before = await get(id)

  const productionDate = input.productionDate ?? before.productionDate
  const warehouseId = input.warehouseId ?? before.warehouseId
  const dateChanged = productionDate !== before.productionDate
  const chamberChanged = warehouseId !== before.warehouseId
  // Nothing typed differently is nothing to write.
  if (!dateChanged && !chamberChanged) return before

  if (productionDate > today()) {
    throw errors.validationFailed([
      { path: 'productionDate', message: 'A production date cannot be in the future' },
    ])
  }

  // The expiry follows the production date through the shelf-life version in
  // force on that day, which is the rule receiving already follows. Moving only
  // the chamber leaves both dates alone.
  const shelfLife = dateChanged
    ? await repo.findShelfLifeForDate(before.itemId, productionDate)
    : { versionId: before.shelfLifeVersionId, months: before.shelfLifeMonths }
  if (dateChanged && shelfLife === undefined) {
    throw errors.validationFailed([
      {
        path: 'productionDate',
        message: 'This item has no shelf-life version in force on that production date',
      },
    ])
  }
  const months = shelfLife!.months
  const expiryDate = dateChanged ? await repo.expiryOf(productionDate, months) : before.expiryDate

  await withTransaction(async (tx) => {
    const locked = await repo.lockBatch(tx, id)
    if (locked === undefined) throw errors.notFound('Batch')

    const other = await repo.findTripleExcept(warehouseId, locked.itemId, productionDate, id)
    if (other !== undefined) {
      throw errors.conflict('BATCH_EXISTS', 'This item already has a batch for that production date in that chamber', {
        batchId: other.id,
      })
    }

    await repo.correctBatch(tx, id, {
      warehouseId,
      productionDate,
      expiryDate,
      shelfLifeMonths: months,
      shelfLifeVersionId: shelfLife!.versionId,
    })

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'batch.corrected',
      entity: 'batch',
      entityId: id,
      before: {
        warehouseId: before.warehouseId,
        productionDate: before.productionDate,
        expiryDate: before.expiryDate,
        shelfLifeMonths: before.shelfLifeMonths,
        qtyOnHand: before.qtyOnHand,
      },
      after: {
        warehouseId,
        productionDate,
        expiryDate,
        shelfLifeMonths: months,
        qtyOnHand: before.qtyOnHand,
        reason: input.reason,
      },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })
  })

  return get(id)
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
