/**
 * The opening count, and the resolution of a negative batch (plan 11.6.1, 11.7).
 *
 * Both flows exist so that a quantity the workbook could not give us comes from
 * a person and leaves a trace:
 *
 *   opening count  Two people count a chamber, the admin enters the paper sheet.
 *                  Each line becomes a batch and an inflow movement with
 *                  source = 'opening_count', so the ledger explains where the
 *                  first stock came from.
 *   resolution     A negative batch is never quietly fixed. The owner either
 *                  counted it or decided a documented correction, and the system
 *                  posts one adjustment with his name, his reason and the number
 *                  he chose, then records it on the batch's resolution row.
 */
import { query, queryOne, withTransaction, type Tx } from '../../db/pool.js'
import { assertMovementDate } from '../../lib/dates.js'
import { errors } from '../../lib/errors.js'
import { assertChamberAllowed } from '../../lib/scope.js'
import type { AuthContext } from '../../types/fastify.js'
import { appendAudit } from '../../plugins/audit.js'
import { addMonths, type ImportActor } from './service.js'

export type OpeningLine = {
  itemId: string
  productionDate: string
  countedCartons: number
  pallets?: number | null
  note?: string
}

export type OpeningCountInput = {
  warehouseId: string
  countDate: string
  countedBy: string
  note?: string
  lines: OpeningLine[]
  actor: ImportActor
}

/** The shelf life in force for an item on a production date. */
async function shelfLifeMonths(tx: Tx, itemId: string, productionDate: string): Promise<number> {
  const row = await tx.query<{ months: number }>(
    `SELECT months FROM item_shelf_life
      WHERE item_id = $1 AND effective_from <= $2::date
      ORDER BY effective_from DESC LIMIT 1`,
    [itemId, productionDate],
  )
  if (row.rows[0] !== undefined) return row.rows[0].months
  const fallback = await tx.query<{ months: number }>(
    `SELECT months FROM item_shelf_life WHERE item_id = $1 ORDER BY effective_from ASC LIMIT 1`,
    [itemId],
  )
  if (fallback.rows[0] === undefined) {
    throw errors.conflict('SHELF_LIFE_MISSING', 'This item has no shelf life, so its expiry cannot be computed', { itemId })
  }
  return fallback.rows[0].months
}

export type OpeningCountResult = {
  countId: string
  lines: number
  movements: number
  batchesCreated: number
}

export async function postOpeningCount(input: OpeningCountInput): Promise<OpeningCountResult> {
  const warehouse = await queryOne<{ id: string; name_ar: string }>(
    'SELECT id, name_ar FROM warehouses WHERE id = $1',
    [input.warehouseId],
  )
  if (warehouse == null) throw errors.notFound('chamber')

  // The route is the admin's now, so this refuses nobody who can reach it. It
  // stays because the rule belongs to the write, not to the route: if the
  // capability is ever widened, the chamber check is already here.
  assertChamberAllowed(input.actor as AuthContext, input.warehouseId)

  /* The count date is the date of the inflow it posts, so it goes through the
     same check every other movement date does: not in the future (in Cairo), not
     before the system can hold it, and not before the batch was produced. It
     used to go straight into the INSERT as movement_date. */
  assertMovementDate(input.countDate)

  return withTransaction(async (tx) => {
    const existing = await tx.query(
      `SELECT id FROM opening_counts WHERE warehouse_id = $1 AND count_date = $2::date`,
      [input.warehouseId, input.countDate],
    )
    if (existing.rows[0] !== undefined) {
      throw errors.conflict('OPENING_COUNT_EXISTS', 'This chamber already has an opening count on that date', {
        countId: existing.rows[0].id,
      })
    }

    const count = await tx.query<{ id: string }>(
      `INSERT INTO opening_counts (warehouse_id, count_date, counted_by, note, created_by)
       VALUES ($1, $2::date, $3, $4, $5) RETURNING id`,
      [input.warehouseId, input.countDate, input.countedBy, input.note ?? null, input.actor.userId],
    )
    const countId = count.rows[0]!.id

    let movements = 0
    let batchesCreated = 0

    for (const line of input.lines) {
      assertMovementDate(input.countDate, { productionDate: line.productionDate })
      const months = await shelfLifeMonths(tx, line.itemId, line.productionDate)
      const expiryDate = addMonths(line.productionDate, months)

      const found = await tx.query<{ id: string; moved: boolean }>(
        `SELECT b.id,
                EXISTS (SELECT 1 FROM movements m WHERE m.batch_id = b.id) AS moved
           FROM batches b
          WHERE b.warehouse_id = $1 AND b.item_id = $2 AND b.production_date = $3::date`,
        [input.warehouseId, line.itemId, line.productionDate],
      )
      let batchId = found.rows[0]?.id
      /* An opening count is where a batch's history starts. A batch that already
         has a movement is not opening anything: it was received, dispatched or
         adjusted, and posting an inflow here would add cartons on top of a
         history that already exists. That is what the count screen is not for, so
         the whole count is refused rather than one line of it. */
      if (found.rows[0]?.moved === true) {
        throw errors.conflict(
          'OPENING_BATCH_HAS_MOVEMENTS',
          'This batch already has movements, so an opening count cannot open it',
          { batchId: found.rows[0]!.id, itemId: line.itemId, productionDate: line.productionDate },
        )
      }
      if (batchId === undefined) {
        const created = await tx.query<{ id: string }>(
          `INSERT INTO batches (warehouse_id, item_id, production_date, expiry_date, shelf_life_months_at_creation, created_by, pallets)
           VALUES ($1, $2, $3::date, $4::date, $5, $6, $7) RETURNING id`,
          [input.warehouseId, line.itemId, line.productionDate, expiryDate, months, input.actor.userId, line.pallets ?? null],
        )
        batchId = created.rows[0]!.id
        batchesCreated += 1
      }

      // A counted zero is meaningful and stays on the line, but a movement of
      // zero is not a movement: the ledger gets nothing for it.
      let movementId: string | null = null
      if (line.countedCartons > 0) {
        const movement = await tx.query<{ id: string }>(
          `INSERT INTO movements (batch_id, type, qty, qty_delta, movement_date, storekeeper_user_id, reason, source)
           VALUES ($1, 'inflow', $2, $2, $3::date, $4, $5, 'opening_count') RETURNING id`,
          [batchId, line.countedCartons, input.countDate, input.actor.userId, `جرد افتتاحي — ${input.countedBy}`],
        )
        movementId = movement.rows[0]!.id
        movements += 1
      }

      await tx.query(
        `INSERT INTO opening_count_lines (count_id, item_id, production_date, counted_cartons, pallets, note, batch_id, movement_id)
         VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8)`,
        [countId, line.itemId, line.productionDate, line.countedCartons, line.pallets ?? null, line.note ?? null, batchId, movementId],
      )
    }

    // Balances for every batch the count touched, including a batch counted at
    // zero: the row is the batch's place in the ledger, and a batch with no
    // movement at all still needs one, or the next dispatch reports it missing.
    await tx.query(
      `INSERT INTO batch_balances (batch_id, qty_on_hand)
       SELECT b.id, COALESCE(SUM(m.qty_delta), 0)::numeric(14,3)
         FROM opening_count_lines l
         JOIN batches b ON b.id = l.batch_id
         LEFT JOIN movements m ON m.batch_id = b.id
        WHERE l.count_id = $1
        GROUP BY b.id
       ON CONFLICT (batch_id) DO UPDATE SET qty_on_hand = EXCLUDED.qty_on_hand, row_version = batch_balances.row_version + 1, updated_at = now()`,
      [countId],
    )

    await appendAudit(tx, {
      actorUserId: input.actor.userId,
      roleAtTime: input.actor.role,
      action: 'opening_count.posted',
      entity: 'opening_count',
      entityId: countId,
      after: { warehouseId: input.warehouseId, countDate: input.countDate, lines: input.lines.length, movements },
      requestId: input.actor.requestId,
      deviceId: input.actor.deviceId,
    })

    return { countId, lines: input.lines.length, movements, batchesCreated }
  })
}

export type ResolveInput = {
  runId: string
  batchId: string
  resolution: 'counted' | 'adjusted'
  targetQty: number
  reason: string
  actor: ImportActor
}

/**
 * Brings one negative batch to the quantity a person decided on.
 *
 * The adjustment is posted, not edited: the ledger keeps the imported history and
 * the correction is one more movement with a reason and an approver, which is
 * exactly what section 11.6 asks for.
 */
export async function resolveNegativeBatch(input: ResolveInput): Promise<{ movementId: string | null; targetQty: number }> {
  return withTransaction(async (tx) => {
    /* The resolution row is locked, and it has to still be pending. Without that
       condition a second call posted a second adjustment for the same batch: the
       row was found, the ledger was read again, and the difference was posted
       again under a new movement. The pending check is what makes the decision
       happen once. */
    const resolution = await tx.query<{ batch_id: string; ledger_qty: string; resolution: string }>(
      `SELECT batch_id, ledger_qty::text, resolution FROM batch_resolutions WHERE run_id = $1 AND batch_id = $2 FOR UPDATE`,
      [input.runId, input.batchId],
    )
    const row = resolution.rows[0]
    if (row === undefined) throw errors.notFound('negative batch on this run')
    if (row.resolution !== 'pending') {
      throw errors.conflict('BATCH_ALREADY_RESOLVED', 'This batch has already been resolved', {
        resolution: row.resolution,
      })
    }

    /* The balance row is locked before the ledger is read, for the same reason
       every movement locks it: a dispatch landing between the SUM and the UPDATE
       would be overwritten by the number this code computed a moment earlier. A
       batch imported without a balance row (possible before the reconcile
       migration) gets one first, so the lock has something to hold. */
    await tx.query(
      `INSERT INTO batch_balances (batch_id, qty_on_hand) VALUES ($1, 0) ON CONFLICT (batch_id) DO NOTHING`,
      [input.batchId],
    )
    const locked = await tx.query<{ qty_on_hand: string }>(
      `SELECT qty_on_hand::text FROM batch_balances WHERE batch_id = $1 FOR UPDATE`,
      [input.batchId],
    )

    const ledger = await tx.query<{ total: string }>(
      `SELECT COALESCE(SUM(qty_delta), 0)::text AS total FROM movements WHERE batch_id = $1`,
      [input.batchId],
    )
    const current = Number(ledger.rows[0]!.total)
    const delta = input.targetQty - current

    let movementId: string | null = null
    if (delta !== 0) {
      const inserted = await tx.query<{ id: string }>(
        `INSERT INTO movements (batch_id, type, qty, qty_delta, movement_date, storekeeper_user_id, approved_by, approved_at, reason, source)
         VALUES ($1, 'adjustment', $2, $3, (now() AT TIME ZONE 'Africa/Cairo')::date, $4, $4, now(), $5, 'app')
         RETURNING id`,
        [input.batchId, Math.abs(delta), delta, input.actor.userId, input.reason],
      )
      movementId = inserted.rows[0]!.id
    }

    /* The balance is the sum of the movements, whatever its sign. GREATEST(...,
       0) used to be here, so resolving a batch to a negative target left the
       balance at zero while the ledger said otherwise, and the two disagreed
       from then on. */
    await tx.query(
      `UPDATE batch_balances SET qty_on_hand = $2, row_version = row_version + 1, updated_at = now()
        WHERE batch_id = $1`,
      [input.batchId, input.targetQty],
    )

    await tx.query(
      `UPDATE batch_resolutions
          SET resolution = $3, counted_qty = $4, reason = $5, movement_id = $6, decided_by = $7, decided_at = now()
        WHERE run_id = $1 AND batch_id = $2`,
      [input.runId, input.batchId, input.resolution, input.targetQty, input.reason, movementId, input.actor.userId],
    )

    await appendAudit(tx, {
      actorUserId: input.actor.userId,
      roleAtTime: input.actor.role,
      action: 'import.negative_batch_resolved',
      entity: 'batch',
      entityId: input.batchId,
      before: { ledgerQty: current, balanceQty: Number(locked.rows[0]?.qty_on_hand ?? 0) },
      after: { resolution: input.resolution, targetQty: input.targetQty, delta, reason: input.reason },
      requestId: input.actor.requestId,
      deviceId: input.actor.deviceId,
    })

    return { movementId, targetQty: input.targetQty }
  })
}
