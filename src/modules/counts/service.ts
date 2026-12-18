/**
 * الجرد الفعلي: the physical count of one chamber.
 *
 * The rules this file keeps:
 *
 *   - A count never writes a balance. Closing turns each non-zero difference
 *     into an ordinary adjustment movement through `movements.adjustment`, the
 *     same path the settlement screen uses, so the ledger keeps every movement
 *     and the audit row is the one that path already writes.
 *   - A line holds the book quantity the counter was looking at. If the book
 *     moved while the count was open, the line is stale and closing refuses
 *     until it is refreshed: a count must never quietly undo a dispatch that
 *     happened after the counting.
 *   - An uncounted line is not a zero. Only lines with a counted quantity are
 *     settled, so an item the counter skipped keeps its balance.
 *   - Closing twice writes nothing twice: a line remembers the movement it
 *     produced, and the count is locked while it closes.
 */
import { withTransaction } from '../../db/pool.js'
import { appendAudit } from '../../plugins/audit.js'
import { todayInCairo } from '../../lib/dates.js'
import { errors } from '../../lib/errors.js'
import { assertChamberAllowed, assertReadInChamber, chamberScope } from '../../lib/scope.js'
import type { AuthContext } from '../../types/fastify.js'
import * as movements from '../movements/service.js'
import * as repo from './repository.js'

/** The reason every settlement of a count carries, so the ledger reads the same everywhere. */
export const COUNT_REASON = 'جرد فعلي'

/**
 * The business day a count settles on: Cairo's calendar date.
 *
 * This used to be the server's own local date. A count closed at 00:30 in Cairo
 * settled its adjustments on whatever day the machine thought it was, which on a
 * UTC server is the day before (2026-12-14).
 */
function today(): string {
  return todayInCairo()
}

export async function list(
  actor: AuthContext,
  input: { status?: 'draft' | 'closed'; limit: number; offset: number },
) {
  return repo.list({ ...input, scopeWarehouseIds: chamberScope(actor) })
}

export async function get(countId: string): Promise<{ count: repo.CountHeader; lines: repo.CountLine[] }> {
  const count = await repo.findHeader(undefined, countId)
  if (count === undefined) throw errors.notFound('Stock count')
  return { count, lines: await repo.linesOf(undefined, countId) }
}

/** The count, if it was opened on one of the actor's chambers. */
export async function getForActor(
  actor: AuthContext,
  countId: string,
): Promise<{ count: repo.CountHeader; lines: repo.CountLine[] }> {
  const result = await get(countId)
  assertReadInChamber(actor, result.count.warehouseId)
  return result
}

/**
 * The blank sheet for one chamber, printed without opening a count first.
 *
 * The lines are the ones a count opened now would hold, in the same order, so the
 * numbers typed back on the screen land on the lines the counter wrote on. A
 * keeper may print only their own chambers' sheets; anyone else gets the same
 * "not found" every other out-of-scope read answers.
 */
export async function sheetFor(
  actor: AuthContext,
  warehouseId: string,
): Promise<{ warehouse: { id: string; code: string; nameAr: string }; lines: repo.SheetLine[] }> {
  const chamber = await repo.findChamber(warehouseId)
  if (chamber === undefined) throw errors.notFound('Chamber')
  assertReadInChamber(actor, chamber.id)
  return { warehouse: chamber, lines: await repo.sheetLines(chamber.id, chamberScope(actor)) }
}

/**
 * Opens a count for a chamber. One draft per chamber: opening a second one while
 * the first is still open would settle the same balance twice, so the screen is
 * told which count is already open instead.
 */
export async function open(
  actor: AuthContext,
  input: { warehouseId: string; note?: string },
): Promise<{ count: repo.CountHeader; lines: repo.CountLine[] }> {
  assertChamberAllowed(actor, input.warehouseId)
  const id = await withTransaction(async (tx) => {
    const existing = await tx.query<{ id: string }>(
      `SELECT id FROM stock_counts WHERE warehouse_id = $1 AND status = 'draft'`,
      [input.warehouseId],
    )
    if ((existing.rowCount ?? 0) > 0) {
      throw errors.conflict('COUNT_ALREADY_OPEN', 'This chamber already has a count open', {
        countId: existing.rows[0]!.id,
      })
    }

    const created = await repo.openDraft(tx, {
      warehouseId: input.warehouseId,
      note: input.note ?? null,
      userId: actor.userId,
    })

    const lines = await repo.linesOf(tx, created)
    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'stock_count.opened',
      entity: 'stock_count',
      entityId: created,
      after: { warehouseId: input.warehouseId, lines: lines.length, note: input.note ?? null },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })

    return created
  })

  return get(id)
}

/**
 * The draft, if it is still a draft and it sits in one of the actor's chambers.
 *
 * A keeper runs the count of his own chamber now, so every by-id write narrows
 * first: another chamber's count answers the same 404 an unknown id does, rather
 * than telling him it exists.
 */
async function requireDraftInChamber(actor: AuthContext, countId: string): Promise<repo.CountHeader> {
  const count = await requireDraft(countId)
  assertReadInChamber(actor, count.warehouseId)
  return count
}

async function requireDraft(countId: string): Promise<repo.CountHeader> {
  const count = await repo.findHeader(undefined, countId)
  if (count === undefined) throw errors.notFound('Stock count')
  if (count.status !== 'draft') {
    throw errors.conflict('COUNT_CLOSED', 'This count is closed and cannot change', { countId })
  }
  return count
}

/** Sets what the counter actually found on one line, or clears it. */
export async function setCounted(
  actor: AuthContext,
  countId: string,
  batchId: string,
  countedQty: number | null,
): Promise<{ count: repo.CountHeader; lines: repo.CountLine[] }> {
  await requireDraftInChamber(actor, countId)

  await withTransaction(async (tx) => {
    const updated = await repo.setCounted(tx, countId, batchId, countedQty)
    if (updated === 0) throw errors.notFound('Count line')

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'stock_count.counted',
      entity: 'stock_count',
      entityId: countId,
      after: { batchId, countedQty },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })
  })

  return get(countId)
}

/**
 * Re-reads the chamber: adds batches that appeared after the count opened (with
 * no counted quantity, so nothing is settled for them) and moves every line's
 * book quantity to what the book says now, which clears the stale flags.
 */
export async function refresh(
  actor: AuthContext,
  countId: string,
): Promise<{ count: repo.CountHeader; lines: repo.CountLine[]; added: number }> {
  await requireDraftInChamber(actor, countId)

  const added = await withTransaction(async (tx) => {
    const inserted = await repo.fillLines(tx, countId)
    await repo.refreshBook(tx, countId)

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'stock_count.refreshed',
      entity: 'stock_count',
      entityId: countId,
      after: { added: inserted },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })

    return inserted
  })

  return { ...(await get(countId)), added }
}

export async function close(
  actor: AuthContext,
  countId: string,
  input: { note?: string } = {},
): Promise<{ count: repo.CountHeader; lines: repo.CountLine[]; settled: number }> {
  await requireDraftInChamber(actor, countId)

  const settled = await withTransaction(async (tx) => {
    /* The count is locked before anything about it is read. Everything below
       happens on this one connection and inside this one transaction: the lines,
       the settlements, the close. A second close either waits here and then sees
       'closed', or is the one that wins; either way the difference is posted once. */
    const locked = await repo.lockCount(tx, countId)
    if (locked === undefined) throw errors.notFound('Stock count')
    if (locked.status !== 'draft') {
      throw errors.conflict('COUNT_CLOSED', 'This count is closed and cannot change', { countId })
    }

    const before = await repo.linesOf(tx, countId)

    const stale = before.filter((line) => line.stale)
    if (stale.length > 0) {
      throw errors.conflict('COUNT_STALE', 'The chamber moved while this count was open', {
        staleLines: stale.length,
        items: stale.slice(0, 5).map((line) => line.itemCode),
      })
    }

    const pending = before.filter(
      (line) => line.countedQty !== null && line.movementId === null && line.countedQty !== line.bookQty,
    )

    // A stable order, so two closes touching the same pair of batches take their
    // locks in the same order and one waits instead of deadlocking.
    const ordered = [...pending].sort((a, b) => (a.batchId < b.batchId ? -1 : a.batchId > b.batchId ? 1 : 0))

    const movementDate = todayInCairo()
    let posted = 0
    for (const line of ordered) {
      const delta = Number((line.countedQty! - line.bookQty).toFixed(3))
      const reason = input.note === undefined ? COUNT_REASON : `${COUNT_REASON} — ${input.note}`
      const movementId = await movements.postAdjustmentIn(tx, actor, {
        batchId: line.batchId,
        qtyDelta: delta,
        reason,
        movementDate,
      })
      await repo.markSettled(tx, countId, line.batchId, movementId)
      posted += 1
    }

    const differences = before.filter(
      (line) => line.countedQty !== null && line.countedQty !== line.bookQty,
    ).length
    const netQty = Number(
      before
        .filter((line) => line.countedQty !== null)
        .reduce((sum, line) => sum + (line.countedQty! - line.bookQty), 0)
        .toFixed(3),
    )

    await repo.close(tx, countId, actor.userId, input.note ?? null)

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'stock_count.closed',
      entity: 'stock_count',
      entityId: countId,
      before: { status: 'draft' },
      after: {
        status: 'closed',
        warehouseId: locked.warehouseId,
        lines: before.length,
        counted: before.filter((line) => line.countedQty !== null).length,
        differences,
        settled: posted,
        netQty,
        note: input.note ?? null,
      },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })

    return posted
  })

  const count = await repo.findHeader(undefined, countId)
  if (count === undefined) throw errors.notFound('Stock count')
  return { count, lines: await repo.linesOf(undefined, countId), settled }
}

/** Cancels a draft. A closed count is history and is never removed. */
export async function cancel(actor: AuthContext, countId: string): Promise<void> {
  const count = await requireDraftInChamber(actor, countId)

  await withTransaction(async (tx) => {
    await repo.removeDraft(tx, countId)
    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'stock_count.cancelled',
      entity: 'stock_count',
      entityId: countId,
      before: { status: 'draft', warehouseId: count.warehouseId },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })
  })
}
