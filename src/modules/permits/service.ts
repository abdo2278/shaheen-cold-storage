/**
 * The permit document: a header and the lines under it (migrations 077 and 078).
 *
 * Two rules are the owner's and both are answered at the moment of the mistake,
 * not at approval:
 *   - a line added to a draft carries the header's direction, because a paper
 *     permit that says "outflow" cannot quietly hold an inflow line;
 *   - a line may not be dated before its header, because the paper did not exist
 *     yet on that day.
 *
 * A line is not capped by the chamber's balance. A dispatch larger than the
 * chamber holds posts, the balance goes below zero, and the app shows that
 * negative as a problem so the owner can see where the shortage is and correct
 * it with an adjustment or a count (owner, 2026-12-10: "متخليهاش تترفض اصلا ...
 * خليها تسلب"). The phone's dispatch path has always worked this way; the form
 * now does too.
 * What the workbook already contains is not rewritten: imported permits may hold
 * lines dated on different days or moving in both directions, and the header
 * reports that instead of refusing it.
 */
import { withTransaction, type Tx } from '../../db/pool.js'
import * as movementsRepo from '../movements/repository.js'
import { cartonThreshold } from '../submissions/service.js'
import { appendAudit } from '../../plugins/audit.js'
import { todayInCairo } from '../../lib/dates.js'
import { errors } from '../../lib/errors.js'
import { readLimit } from '../../lib/pagination.js'
import type { AuthContext } from '../../types/fastify.js'
import { chamberScope, mayUseChamber, assertChamberAllowed } from '../../lib/scope.js'
import * as repo from './repository.js'
import { renderPermitSheetPdf } from '../../lib/permit-sheet-pdf.js'
import { printContext, type PrintContextOptions } from '../../lib/paper-context.js'
import { absolutePath } from '../../lib/uploads.js'
import { unlink } from 'node:fs/promises'

export type Direction = repo.Direction

/**
 * A draft belongs to the keeper who opened it.
 *
 * The read rule already lets a storekeeper open a permit that touches one of his
 * chambers, or one of his own drafts (getForActor). Writing is narrower on
 * purpose: a draft is one man's paper until it is decided, so only he or the
 * admin may add to it, take from it, or hand it in. Anybody else gets the same
 * 404 an unknown id gets, so the answer does not confirm that the permit exists.
 */
function assertDraftOwner(actor: AuthContext, permit: repo.PermitRow): void {
  if (actor.role === 'admin') return
  if (permit.storekeeperUserId === actor.userId) return
  throw errors.notFound('Permit')
}

/**
 * Every chamber the permit's lines come from has to be one the actor may write
 * in. A storekeeper who could submit a permit holding another chamber's line
 * would be posting stock out of a chamber he does not work in, which is the
 * write that the read rule never covered.
 */
async function assertLinesInChamber(actor: AuthContext, warehouseIds: string[]): Promise<void> {
  if (chamberScope(actor) === undefined) return
  for (const warehouseId of warehouseIds) assertChamberAllowed(actor, warehouseId)
}

/** The permits register reads 30 to a page (owner, 2026-12-09). */
export const PERMIT_PAGE_SIZE = 30

export type PermitDecision = {
  permit: repo.PermitRow
  status: repo.PermitStatus
  movementIds: string[]
  /** Present when the permit stopped on a line: nothing was written. */
  conflict?: { code: string; batchId: string; requestedQty: number; currentQty: number }
}

/**
 * Decides a permit: below the threshold it posts now, above it the whole permit
 * waits as one pending item.
 *
 * The threshold compares the permit's total, not a line: it is about how much
 * stock leaves the warehouse, not how many chambers it came from. Every line is
 * checked and written in this one transaction, and the audit gets one row for the
 * decision, with every line and movement inside it.
 */
type DecisionOutcome = {
  status: repo.PermitStatus
  movementIds: string[]
  /** Set when a line could not be covered: what stopped it and what is really there. */
  conflict?: { code: string; batchId: string; requestedQty: number; currentQty: number }
}

async function decideInTx(
  tx: Tx,
  actor: AuthContext,
  permitId: string,
  mode: 'submit' | 'approve',
  note: string | null,
  threshold: number,
): Promise<DecisionOutcome> {
  const permit = await repo.lockById(tx, permitId)
  if (permit === undefined) throw errors.notFound('Permit')

  /* Handing the paper in is the keeper's own act, and it posts stock out of the
     chambers its lines come from. Both were unchecked here: the row was locked
     for the decision but nobody asked whose permit it was or where its lines
     were, so a storekeeper could submit a permit that posted another chamber's
     stock. A line in a chamber he does not work in refuses the whole permit,
     before anything is written, which is the same all-or-nothing rule the rest
     of this function follows. */
  if (mode === 'submit') {
    assertDraftOwner(actor, permit)
    await assertLinesInChamber(actor, await repo.lineWarehouseIdsIn(tx, permitId))
  }

  const allowed = mode === 'submit' ? permit.status === 'draft' : permit.status === 'pending'
  if (!allowed) {
    throw errors.conflict('PERMIT_NOT_OPEN', `A ${permit.status} permit cannot be decided`, {
      status: permit.status,
    })
  }

  const lines = await repo.listLinesIn(tx, permitId)
  if (lines.length === 0) {
    throw errors.validationFailed([{ path: 'lines', message: 'a dispatch needs at least one line' }])
  }

  const total = lines.reduce((sum, line) => sum + Number(line.qty), 0)
  const direction: repo.Direction = permit.direction ?? 'outflow'
  const movementDate = permit.permitDate ?? todayInCairo()

  // Above the threshold the whole permit waits, and nothing is written yet.
  if (mode === 'submit' && total > threshold) {
    await repo.setStatus(tx, permitId, 'pending', null)
    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'permit.submitted',
      entity: 'permit',
      entityId: permitId,
      after: { permitNo: permit.permitNo, total, threshold, lines: lines.length },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })
    return { status: 'pending', movementIds: [] }
  }

  // Check every line before writing any of them, so a permit posts all of its
  // lines or none. Balances are locked in batch order so two permits touching
  // the same pair of batches cannot deadlock each other.
  //
  // A line that asks for more than the chamber holds is not one of these
  // checks any more: the owner's rule is that the paper posts, the balance goes
  // negative, and the app shows that negative with a warning so he can correct
  // it himself. What still stops a permit is a line the app cannot record at
  // all: a batch that is missing, or one that had already expired on the day
  // the line moved.
  const ordered = [...lines].sort((a, b) => (a.batchId < b.batchId ? -1 : a.batchId > b.batchId ? 1 : 0))
  const stock = new Map<string, number>()
  for (const line of ordered) {
    const balance = await movementsRepo.lockBalance(tx, line.batchId)
    const conflict =
      balance === undefined
        ? 'BATCH_MISSING'
        : line.expiryDate !== null && line.expiryDate < movementDate
          ? 'BATCH_EXPIRED'
          : null

    if (conflict !== null) {
      await repo.setLineConflict(tx, line.id, conflict)
      await repo.setStatus(tx, permitId, 'conflict', null)
      await appendAudit(tx, {
        actorUserId: actor.userId,
        roleAtTime: actor.role,
        action: 'permit.conflict',
        entity: 'permit',
        entityId: permitId,
        after: { permitNo: permit.permitNo, lineId: line.id, batchId: line.batchId, qty: line.qty, code: conflict },
        requestId: actor.requestId,
        deviceId: actor.deviceId,
      })
      return {
        status: 'conflict',
        movementIds: [],
        conflict: {
          code: conflict,
          batchId: line.batchId,
          requestedQty: Number(line.qty),
          currentQty: balance === undefined ? 0 : balance.qtyOnHand,
        },
      }
    }

    /* The balance moves the way the movement does. An inbound permit is how
       stock gets added, so its line adds; an outbound line takes. Writing
       "balance - qty" for both directions is what made an inbound permit lower
       the balance while its movement row recorded +qty (fixed 2026-12-09). */
    const delta = direction === 'inflow' ? Number(line.qty) : -Number(line.qty)
    stock.set(line.batchId, (stock.get(line.batchId) ?? balance!.qtyOnHand) + delta)
  }

  const movementIds: string[] = []
  for (const line of lines) {
    const movementId = await repo.insertMovementFromLine(tx, {
      permitId,
      permitLineId: line.id,
      batchId: line.batchId,
      type: direction,
      qty: Number(line.qty),
      movementDate,
      fallbackStorekeeperId: actor.userId,
      deviceId: actor.deviceId ?? 'web',
    })
    await movementsRepo.updateBalance(tx, line.batchId, stock.get(line.batchId)!)
    await repo.markLineMovement(tx, line.id, movementId)
    movementIds.push(movementId)
  }

  const reason = note ?? (mode === 'submit' ? 'auto-approved under the carton threshold' : 'approved')

  await repo.setStatus(tx, permitId, 'approved', { decidedBy: actor.userId, reason })
  await appendAudit(tx, {
    actorUserId: actor.userId,
    roleAtTime: actor.role,
    action: 'permit.approved',
    entity: 'permit',
    entityId: permitId,
    after: {
      permitNo: permit.permitNo,
      total,
      threshold,
      lines: lines.map((line) => ({ batchId: line.batchId, qty: line.qty })),
      movementIds,
    },
    requestId: actor.requestId,
    deviceId: actor.deviceId,
  })

  return { status: 'approved', movementIds }
}

async function decideNow(
  actor: AuthContext,
  permitId: string,
  mode: 'submit' | 'approve',
  note: string | null,
): Promise<PermitDecision> {
  const threshold = await cartonThreshold()
  const result = await withTransaction((tx) => decideInTx(tx, actor, permitId, mode, note, threshold))

  const fresh = await repo.findById(permitId)
  if (fresh === undefined) throw errors.notFound('Permit')
  return { permit: fresh, status: result.status, movementIds: result.movementIds, conflict: result.conflict }
}

/** The storekeeper hands the permit in: posts now, or waits for approval. */
export async function submit(actor: AuthContext, permitId: string): Promise<PermitDecision> {
  return decideNow(actor, permitId, 'submit', null)
}

/** The approver decides a permit that is waiting: every line, or none. */
export async function approve(
  actor: AuthContext,
  permitId: string,
  note?: string,
): Promise<PermitDecision> {
  return decideNow(actor, permitId, 'approve', note ?? null)
}

export async function reject(
  actor: AuthContext,
  permitId: string,
  reason: string,
): Promise<PermitDecision> {
  await withTransaction(async (tx) => {
    const permit = await repo.lockById(tx, permitId)
    if (permit === undefined) throw errors.notFound('Permit')
    if (permit.status !== 'pending' && permit.status !== 'conflict') {
      throw errors.conflict('PERMIT_NOT_OPEN', `A ${permit.status} permit cannot be rejected`, {
        status: permit.status,
      })
    }

    await repo.setStatus(tx, permitId, 'rejected', { decidedBy: actor.userId, reason })
    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'permit.rejected',
      entity: 'permit',
      entityId: permitId,
      after: { permitNo: permit.permitNo, reason },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })
  })

  const fresh = await repo.findById(permitId)
  if (fresh === undefined) throw errors.notFound('Permit')
  return { permit: fresh, status: 'rejected', movementIds: [] }
}

/**
 * The note on a permit: free text that stays with the permit and is not printed.
 * Whoever can see the permit under the chamber rule may write it, at any status,
 * because a note is not part of the figures. Every change is an audit row with
 * the old and the new text, so an edited or cleared note is still findable.
 */
export async function setNote(
  actor: AuthContext,
  permitId: string,
  note: string,
): Promise<{ permit: repo.PermitRow }> {
  const { permit: visible } = await getForActor(actor, permitId)
  assertDraftOwner(actor, visible)
  const next = note.trim() === '' ? null : note.trim()
  await withTransaction(async (tx) => {
    const permit = await repo.lockById(tx, permitId)
    if (permit === undefined) throw errors.notFound('Permit')
    if ((permit.notes ?? null) === next) return
    await repo.setNote(tx, permitId, next)
    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'permit.note_changed',
      entity: 'permit',
      entityId: permitId,
      before: { note: permit.notes },
      after: { permitNo: permit.permitNo, note: next },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })
  })
  const fresh = await repo.findById(permitId)
  if (fresh === undefined) throw errors.notFound('Permit')
  return { permit: fresh }
}

export async function list(
  input: {
    status?: repo.PermitStatus
    year?: string
    search?: string
    from?: string
    to?: string
    direction?: repo.Direction
    limit?: string
    page?: string
  },
  actor: AuthContext,
): Promise<{ data: repo.PermitRow[]; total: number; page: number; pageSize: number }> {
  const scope = chamberScope(actor)
  const filters = {
    status: input.status,
    year: input.year === undefined ? undefined : Number(input.year),
    search: input.search,
    dateFrom: input.from,
    dateTo: input.to,
    direction: input.direction,
    storekeeperUserId: scope === undefined ? undefined : actor.userId,
    scopeWarehouseIds: scope,
  }
  /* The owner reads the register 30 to a page ("خليها اول 30 و اعرف اتنقل بين
     الصفحات"). The total comes from the same filters as the page, so the counter
     cannot promise a page that is not there. */
  const pageSize = readLimit(input.limit, PERMIT_PAGE_SIZE)
  const page = Math.max(1, Number(input.page ?? '1'))
  const [rows, total] = await Promise.all([
    repo.list({ ...filters, limit: pageSize, offset: (page - 1) * pageSize }),
    repo.count(filters),
  ])
  // Which number the row was found by, so the screen can say whether he matched a
  // permit number or a pass number rather than leaving him to guess.
  const needle = input.search?.trim().toLowerCase() ?? ''
  if (needle === '') return { data: rows.map((row) => ({ ...row, matchedOn: null })), total, page, pageSize }
  return {
    data: rows.map((row) => ({
      ...row,
      matchedOn: row.permitNo.toLowerCase().includes(needle) ? ('permit' as const) : ('pass' as const),
    })),
    total,
    page,
    pageSize,
  }
}

export async function get(
  permitId: string,
): Promise<{ permit: repo.PermitRow; lines: repo.PermitLineRow[] }> {
  const permit = await repo.findById(permitId)
  if (permit === undefined) throw errors.notFound('Permit')
  return { permit, lines: await repo.listLines(permitId) }
}

/**
 * The permit and its lines, if the actor may see it.
 *
 * A storekeeper may open a permit that touches one of his chambers, and his own
 * drafts (a draft has no lines yet, so the chamber cannot be read from them).
 * Anything else answers 404: the list already hides other chambers' permits, and
 * a uuid from a shared link should not open one.
 */
export async function getForActor(
  actor: AuthContext,
  permitId: string,
): Promise<{ permit: repo.PermitRow; lines: repo.PermitLineRow[] }> {
  const result = await get(permitId)
  if (chamberScope(actor) !== undefined) {
    const reach = await repo.reachOf(permitId)
    const ownDraft = reach.storekeeperUserId !== null && reach.storekeeperUserId === actor.userId
    const touches = reach.warehouseIds.some((id) => mayUseChamber(actor, id))
    if (!ownDraft && !touches) throw errors.notFound('Permit')
  }
  return result
}

export async function create(
  actor: AuthContext,
  input: {
    permitNo: string
    permitDate: string
    direction: Direction
    destinationId?: string
    receiverName?: string
    notes?: string
    warehouseId?: string
  },
): Promise<{ permit: repo.PermitRow; lines: repo.PermitLineRow[] }> {
  const permitYear = Number(input.permitDate.slice(0, 4))

  const created = await withTransaction(async (tx) => {
    const inserted = await repo.insert(tx, {
      permitYear,
      permitNo: input.permitNo,
      permitDate: input.permitDate,
      direction: input.direction,
      destinationId: input.destinationId ?? null,
      receiverName: input.receiverName ?? null,
      storekeeperUserId: actor.userId,
      notes: input.notes ?? null,
      warehouseId: input.warehouseId ?? null,
    })

    if (inserted === undefined) {
      const holder = await repo.findHolder(permitYear, input.permitNo)
      throw errors.conflict(
        'PERMIT_DUPLICATE',
        `Permit ${input.permitNo} already exists for ${permitYear}`,
        { permitId: holder?.id ?? null, status: holder?.status ?? null },
      )
    }

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'permit.created',
      entity: 'permit',
      entityId: inserted.id,
      after: {
        permitNo: input.permitNo,
        permitYear,
        permitDate: input.permitDate,
        direction: input.direction,
      },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })

    return inserted.id
  })

  const permit = await repo.findById(created)
  if (permit === undefined) throw errors.notFound('Permit')
  return { permit, lines: [] }
}

export async function addLine(
  actor: AuthContext,
  permitId: string,
  input: { batchId: string; qty: number; lineDate?: string; direction: Direction },
): Promise<{ permit: repo.PermitRow; lines: repo.PermitLineRow[] }> {
  const batch = await repo.batchFacts(input.batchId)
  if (batch === undefined) {
    throw errors.validationFailed([{ path: 'batchId', message: 'no batch has that id' }])
  }

  /* No balance check here, on purpose. The owner's rule (2026-12-10) is that the
     paper is not refused for asking more than the chamber holds: the line posts,
     the balance goes negative, and the app marks that negative wherever it shows
     a quantity. Blocking the line hid the shortage; a negative balance points at
     the chamber that is short. */

  await withTransaction(async (tx) => {
    /* The permit row is locked before anything about it is read. Reading the
       status outside the transaction and inserting inside it let a line land on
       a permit a concurrent submit had already decided: the movements were
       posted from the lines that existed then, and the new line stayed behind on
       an approved permit as a line that never became stock. With the row locked
       first, the submit either waits here or this waits for it, and the status
       this code reads is the status it writes against. */
    const permit = await repo.lockById(tx, permitId)
    if (permit === undefined) throw errors.notFound('Permit')

    assertDraftOwner(actor, permit)
    assertChamberAllowed(actor, batch.warehouseId)

    if (permit.status !== 'draft') {
      throw errors.conflict('PERMIT_NOT_DRAFT', 'Only a draft permit takes new lines', {
        status: permit.status,
      })
    }
    if (permit.direction === null) {
      throw errors.conflict('PERMIT_NEEDS_DIRECTION', 'Set the permit direction before adding lines', {})
    }
    if (input.direction !== permit.direction) {
      throw errors.conflict(
        'LINE_DIRECTION_MISMATCH',
        `This permit is ${permit.direction}; a ${input.direction} line does not belong on it`,
        { headerDirection: permit.direction, lineDirection: input.direction },
      )
    }
    /* A permit has one day (owner, 03:33): "ازاي لازم يكون يوم الإذن منطقيا". The
       line belongs to the permit's day, so the server derives the date and any
       lineDate a client still sends is ignored rather than rejected: an older
       app build cannot put a second day on the document, and nothing already in
       the ledger is rewritten. */
    const lineDate = permit.permitDate ?? input.lineDate ?? todayInCairo()

    const position = await repo.nextPositionIn(tx, permitId)
    const line = await repo.insertLine(tx, {
      permitId,
      batchId: batch.id,
      qty: input.qty,
      position,
      lineDate,
      direction: input.direction,
      chamberCode: batch.chamberCode,
      itemCode: batch.itemCode,
      itemNameAr: batch.itemNameAr,
      productionDate: batch.productionDate,
      expiryDate: batch.expiryDate,
    })
    await repo.bumpVersion(tx, permitId)

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'permit.line_added',
      entity: 'permit',
      entityId: permitId,
      after: {
        lineId: line.id,
        batchId: input.batchId,
        qty: input.qty,
        lineDate,
        direction: input.direction,
      },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })
  })

  const fresh = await repo.findById(permitId)
  if (fresh === undefined) throw errors.notFound('Permit')
  return { permit: fresh, lines: await repo.listLines(permitId) }
}

/**
 * Taking a line off a draft.
 *
 * A draft line has not reached the ledger, so removing it is a delete and the
 * document is one line shorter. A line that already became a movement is not
 * erased: that stock exists, so the answer is to reverse the movement instead.
 */
export async function removeLine(
  actor: AuthContext,
  permitId: string,
  lineId: string,
): Promise<{ permit: repo.PermitRow; lines: repo.PermitLineRow[] }> {
  await withTransaction(async (tx) => {
    // Same reason as addLine: the row is locked before its status is read, so a
    // delete cannot race the decision that posts this permit's movements.
    const permit = await repo.lockById(tx, permitId)
    if (permit === undefined) throw errors.notFound('Permit')

    assertDraftOwner(actor, permit)

    if (permit.status !== 'draft') {
      throw errors.conflict('PERMIT_NOT_DRAFT', 'Only a draft permit loses a line', {
        status: permit.status,
      })
    }

    const line = await repo.findLineIn(tx, permitId, lineId)
    if (line === undefined) throw errors.notFound('Permit line')
    if (line.movementId !== null) {
      throw errors.conflict(
        'LINE_ALREADY_MOVED',
        'That line already became a movement; reverse the movement instead',
        { movementId: line.movementId },
      )
    }

    await repo.deleteLine(tx, permitId, lineId)
    await repo.bumpVersion(tx, permitId)

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'permit.line_removed',
      entity: 'permit',
      entityId: permitId,
      before: {
        lineId,
        position: line.position,
        batchId: line.batchId,
        qty: line.qty,
        itemCode: line.itemCode,
        chamberCode: line.chamberCode,
      },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })
  })

  const fresh = await repo.findById(permitId)
  if (fresh === undefined) throw errors.notFound('Permit')
  return { permit: fresh, lines: await repo.listLines(permitId) }
}

export type HeaderChange = {
  permitNo?: string
  permitDate?: string
  /** null clears the destination; leaving the field out keeps it. */
  destinationId?: string | null
  receiverName?: string | null
}

/**
 * Correcting a permit that is still open: its number, its date, its destination
 * or its receiver.
 *
 * This exists because the paper is the truth. The number is one document per
 * year, so a mistyped number used to leave a junk draft holding the number the
 * right permit needed, and there was no way to release it. Only a draft or a
 * pending permit is corrected: once the document is decided, its figures belong
 * to the ledger, and what undoes it is a reversal, not an edit.
 *
 * A corrected date carries the lines that were on the header's own day with it,
 * because a permit has one day. A line dated another day (an imported permit may
 * hold several) keeps its date, and the correction is refused if the header
 * would move past it.
 */
export async function updateHeader(
  actor: AuthContext,
  permitId: string,
  input: HeaderChange,
): Promise<{ permit: repo.PermitRow; lines: repo.PermitLineRow[] }> {
  const { permit: visible } = await getForActor(actor, permitId)
  assertDraftOwner(actor, visible)

  await withTransaction(async (tx) => {
    const permit = await repo.lockById(tx, permitId)
    if (permit === undefined) throw errors.notFound('Permit')
    if (permit.status !== 'draft' && permit.status !== 'pending') {
      throw errors.conflict('PERMIT_NOT_OPEN', `A ${permit.status} permit's header cannot be changed`, {
        status: permit.status,
      })
    }

    const next = {
      permitNo: input.permitNo ?? permit.permitNo,
      permitDate: input.permitDate ?? permit.permitDate,
      destinationId: input.destinationId === undefined ? permit.destinationId : input.destinationId,
      receiverName: input.receiverName === undefined ? permit.receiverName : input.receiverName,
    }
    if (next.permitDate === null) {
      throw errors.validationFailed([{ path: 'permitDate', message: 'a permit needs a date' }])
    }
    const permitDate: string = next.permitDate
    const permitYear = Number(permitDate.slice(0, 4))

    // Nothing typed differently is nothing to write: no row, no version bump, no
    // audit entry claiming a change that did not happen.
    const unchanged =
      next.permitNo === permit.permitNo &&
      permitDate === permit.permitDate &&
      (next.destinationId ?? null) === (permit.destinationId ?? null) &&
      (next.receiverName ?? null) === (permit.receiverName ?? null)
    if (unchanged) return

    if (next.permitNo !== permit.permitNo || permitYear !== permit.permitYear) {
      const holder = await repo.findHolderExcept(permitYear, next.permitNo, permitId)
      if (holder !== undefined) {
        throw errors.conflict('PERMIT_DUPLICATE', `Permit ${next.permitNo} already exists for ${permitYear}`, {
          permitId: holder.id,
          status: holder.status,
        })
      }
    }

    if (permitDate !== permit.permitDate) {
      const earliest = await repo.earliestOtherLineDate(tx, permitId, permit.permitDate)
      if (earliest !== null && earliest < permitDate) {
        throw errors.conflict('LINE_BEFORE_HEADER', 'A line on this permit is dated before the new date', {
          earliestLineDate: earliest,
          permitDate,
        })
      }
      await repo.shiftLineDates(tx, permitId, permit.permitDate, permitDate)
    }

    await repo.updateHeader(tx, permitId, {
      permitYear,
      permitNo: next.permitNo,
      permitDate,
      destinationId: next.destinationId ?? null,
      receiverName: next.receiverName ?? null,
    })

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'permit.header_changed',
      entity: 'permit',
      entityId: permitId,
      before: {
        permitNo: permit.permitNo,
        permitYear: permit.permitYear,
        permitDate: permit.permitDate,
        destinationId: permit.destinationId,
        receiverName: permit.receiverName,
      },
      after: {
        permitNo: next.permitNo,
        permitYear,
        permitDate,
        destinationId: next.destinationId,
        receiverName: next.receiverName,
      },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })
  })

  return get(permitId)
}

export type RemovedPermit = { permitNo: string; permitYear: number; lines: number }

/**
 * A permit that never reached the ledger is removed for real.
 *
 * Deleting is what releases a number typed wrong: the number is free again the
 * moment the row is gone. It is refused for anything the ledger has seen, which
 * is every approved permit and any permit holding a movement: that stock exists,
 * and what undoes it is a reversal, never a delete.
 *
 * The document is not lost. The audit row carries the whole header and every
 * line as it stood, so the log still answers what was there and who removed it.
 */
export async function remove(actor: AuthContext, permitId: string): Promise<RemovedPermit> {
  const { permit: visible } = await getForActor(actor, permitId)
  assertDraftOwner(actor, visible)

  const removed = await withTransaction(async (tx) => {
    const permit = await repo.lockById(tx, permitId)
    if (permit === undefined) throw errors.notFound('Permit')

    const posted = await repo.postedMovementCount(tx, permitId)
    const removable = posted === 0 && (permit.status === 'draft' || permit.lineCount === 0)
    if (!removable) {
      throw errors.conflict(
        'PERMIT_NOT_OPEN',
        `A ${permit.status} permit stays as the record of what happened`,
        { status: permit.status, movements: posted },
      )
    }

    const lines = await repo.listLinesIn(tx, permitId)
    // The paper scans go with the permit: a row pointing at a deleted permit
    // would fail the foreign key, and its file would be left with no owner.
    const scanPaths = await repo.listScanPaths(tx, permitId)
    const scans = await repo.deleteScans(tx, permitId)
    await repo.deletePermit(tx, permitId)

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'permit.deleted',
      entity: 'permit',
      entityId: permitId,
      before: {
        permitNo: permit.permitNo,
        permitYear: permit.permitYear,
        permitDate: permit.permitDate,
        direction: permit.direction,
        status: permit.status,
        destinationId: permit.destinationId,
        receiverName: permit.receiverName,
        notes: permit.notes,
        qtyTotal: permit.qtyTotal,
        scans,
        lines: lines.map((line) => ({
          lineId: line.id,
          position: line.position,
          batchId: line.batchId,
          qty: line.qty,
          chamberCode: line.chamberCode,
          itemCode: line.itemCode,
        })),
      },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })

    return { permitNo: permit.permitNo, permitYear: permit.permitYear, lines: lines.length, scanPaths }
  })

  // The bytes go after the commit: a transaction that rolls back must not take
  // the photos with it, and a file already removed is not an error.
  for (const relativePath of removed.scanPaths) {
    await unlink(absolutePath(relativePath)).catch(() => undefined)
  }
  return { permitNo: removed.permitNo, permitYear: removed.permitYear, lines: removed.lines }
}

export type PermitReversal = {
  permit: repo.PermitRow
  lines: repo.PermitLineRow[]
  /** The reversal movements this call wrote. */
  reversalIds: string[]
  /** Lines that had already been undone one by one, so they were left alone. */
  alreadyReversed: number
}

/**
 * Undoing a whole permit in one action, with one reason.
 *
 * A permit of thirty lines used to take thirty reversals, one at a time. This
 * writes every reversal in the same transaction: either the document is undone
 * or nothing is. A line that was already reversed individually is skipped and
 * counted, so asking twice does not double-reverse anything, and asking for a
 * permit that is entirely undone is answered ALREADY_REVERSED rather than
 * silently doing nothing.
 *
 * The ledger is not edited: each reversal is a new movement pointing at the one
 * it undoes, exactly as the single reversal writes it. The permit's status stays
 * approved, because it was approved; what changed is that its stock came back,
 * and the permit reads that from the ledger.
 */
export async function reverseWhole(
  actor: AuthContext,
  permitId: string,
  reason: string,
): Promise<PermitReversal> {
  await getForActor(actor, permitId)

  const outcome = await withTransaction(async (tx) => {
    const permit = await repo.lockById(tx, permitId)
    if (permit === undefined) throw errors.notFound('Permit')
    if (permit.status !== 'approved') {
      throw errors.conflict('PERMIT_NOT_APPROVED', `A ${permit.status} permit has nothing to reverse`, {
        status: permit.status,
      })
    }

    const lines = await repo.listLinesIn(tx, permitId)
    const posted = lines.filter((line) => line.movementId !== null)
    if (posted.length === 0) {
      throw errors.conflict('PERMIT_NOT_APPROVED', 'No line of this permit reached the ledger', {
        status: permit.status,
      })
    }

    const standing: Array<{ line: repo.PermitLineRow; original: movementsRepo.MovementRow }> = []
    let alreadyReversed = 0
    for (const line of posted) {
      const original = await movementsRepo.findByIdInTx(tx, line.movementId!)
      if (original === undefined) throw errors.notFound('Movement')
      const existing = await movementsRepo.findReversalOf(tx, original.id)
      if (existing !== undefined) {
        alreadyReversed += 1
        continue
      }
      standing.push({ line, original })
    }
    if (standing.length === 0) {
      throw errors.conflict('ALREADY_REVERSED', 'Every line of this permit was already reversed', {
        permitId,
        alreadyReversed,
      })
    }

    // Balances are locked in batch order, the same rule the decision follows, so
    // two people reversing overlapping permits cannot deadlock each other.
    const ordered = [...standing].sort((a, b) =>
      a.original.batchId < b.original.batchId ? -1 : a.original.batchId > b.original.batchId ? 1 : 0,
    )
    const balances = new Map<string, number>()
    for (const { original } of ordered) {
      if (balances.has(original.batchId)) continue
      const balance = await movementsRepo.lockBalance(tx, original.batchId)
      if (balance === undefined) {
        throw errors.conflict('BATCH_MISSING', 'A batch on this permit is no longer in the ledger', {
          batchId: original.batchId,
        })
      }
      balances.set(original.batchId, balance.qtyOnHand)
    }

    const movementDate = todayInCairo()
    const reversalIds: string[] = []
    for (const { original } of ordered) {
      // The reversal undoes exactly what the original did, so the delta is the
      // negative of it rather than a number the caller supplies.
      const delta = -original.qtyDelta
      const next = (balances.get(original.batchId) ?? 0) + delta
      const inserted = await movementsRepo.insertMovement(tx, {
        batchId: original.batchId,
        type: 'reversal',
        qty: Math.abs(delta),
        qtyDelta: delta,
        movementDate,
        permitId,
        destinationId: null,
        receiverName: null,
        storekeeperUserId: actor.userId,
        approvedBy: actor.userId,
        reversesMovementId: original.id,
        reason,
        deviceId: actor.deviceId,
      })
      balances.set(original.batchId, next)
      await movementsRepo.updateBalance(tx, original.batchId, next)
      reversalIds.push(inserted.id)
    }

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'permit.reversed',
      entity: 'permit',
      entityId: permitId,
      before: {
        permitNo: permit.permitNo,
        status: permit.status,
        reversed: standing.map(({ line, original }) => ({
          lineId: line.id,
          movementId: original.id,
          qtyDelta: original.qtyDelta,
        })),
      },
      after: { reversalIds, reason, alreadyReversed, skippedLines: alreadyReversed },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })

    return { reversalIds, alreadyReversed }
  })

  const fresh = await get(permitId)
  return {
    permit: fresh.permit,
    lines: fresh.lines,
    reversalIds: outcome.reversalIds,
    alreadyReversed: outcome.alreadyReversed,
  }
}

export type DispatchInput = {
  clientUuid: string
  permitNo: string
  permitDate?: string
  destinationId?: string
  receiverName?: string
  lines: Array<{ batchId: string; qty: number }>
}

/**
 * A dispatch from the floor: one permit, its lines and the decision on it, all
 * in one transaction.
 *
 * The phone sends one request for the whole dispatch, because a permit is one
 * document even when the stock comes from two chambers. The uuid the phone made
 * is the idempotency key: a resend after a dropped answer returns the first
 * decision instead of posting the same movements twice.
 */
export async function dispatch(
  actor: AuthContext,
  input: DispatchInput,
): Promise<PermitDecision & { replayed: boolean }> {
  const permitDate = input.permitDate ?? todayInCairo()
  const permitYear = Number(permitDate.slice(0, 4))
  const threshold = await cartonThreshold()

  const result = await withTransaction(async (tx) => {
    const already = await repo.findByClientUuid(tx, input.clientUuid)
    if (already !== undefined) {
      return {
        permitId: already.id,
        status: already.status,
        movementIds: await repo.lineMovementIds(tx, already.id),
        conflict: undefined,
        replayed: true,
      }
    }

    const inserted = await repo.insert(tx, {
      permitYear,
      permitNo: input.permitNo,
      permitDate,
      direction: 'outflow',
      destinationId: input.destinationId ?? null,
      receiverName: input.receiverName ?? null,
      storekeeperUserId: actor.userId,
      notes: null,
      warehouseId: null,
      clientUuid: input.clientUuid,
    })
    if (inserted === undefined) {
      const holder = await repo.findHolder(permitYear, input.permitNo)
      throw errors.conflict('PERMIT_DUPLICATE', `Permit ${input.permitNo} already exists for ${permitYear}`, {
        permitId: holder?.id ?? null,
        status: holder?.status ?? null,
      })
    }

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'permit.created',
      entity: 'permit',
      entityId: inserted.id,
      after: { permitNo: input.permitNo, permitYear, permitDate, direction: 'outflow', lines: input.lines.length },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })

    for (const [index, line] of input.lines.entries()) {
      const batch = await repo.batchFacts(line.batchId)
      if (batch === undefined) {
        throw errors.validationFailed([{ path: `lines[${index}].batchId`, message: 'no batch has that id' }])
      }
      // The phone may only dispatch out of the chambers its keeper works in. The
      // check is per line and before anything is written, so a dispatch that
      // names one chamber too many posts nothing at all.
      assertChamberAllowed(actor, batch.warehouseId)
      await repo.insertLine(tx, {
        permitId: inserted.id,
        batchId: batch.id,
        qty: line.qty,
        position: index + 1,
        lineDate: permitDate,
        direction: 'outflow',
        chamberCode: batch.chamberCode,
        itemCode: batch.itemCode,
        itemNameAr: batch.itemNameAr,
        productionDate: batch.productionDate,
        expiryDate: batch.expiryDate,
      })
    }

    const decision = await decideInTx(tx, actor, inserted.id, 'submit', null, threshold)
    return { permitId: inserted.id, ...decision, replayed: false }
  })

  const fresh = await repo.findById(result.permitId)
  if (fresh === undefined) throw errors.notFound('Permit')
  return {
    permit: fresh,
    status: result.status,
    movementIds: result.movementIds,
    conflict: result.conflict,
    replayed: result.replayed,
  }
}

/** The approval queue: the permits waiting for a decision, and the ones stopped on a line. */
export type QueuePermitRow = repo.PermitRow & {
  conflictCode: string | null
  /** What the permit holds, so the queue can say it instead of a dash. */
  chamberCodes: string[]
  itemCodes: string[]
  itemNames: string[]
  /** The tightest line: the least stock any of its batches still has. */
  availableQty: number
  /** Every line, with the balance of its own batch: the queue shows a decision
   *  per line rather than one figure standing for a whole document. */
  lines: repo.QueueLine[]
}

export async function queue(): Promise<{ data: QueuePermitRow[] }> {
  const [pending, stopped] = await Promise.all([
    repo.list({ status: 'pending', limit: 200 }),
    repo.list({ status: 'conflict', limit: 200 }),
  ])
  const rows = [...pending, ...stopped]
  // A queue row used to carry only a line count, so the screen printed "سطر
  // واحد" where the item should be and a dash where the stock should be. The
  // contents are read here, from the same lines the approval will write.
  const contents = await repo.queueContents(rows.map((row) => row.id))
  return {
    data: rows.map((row) => ({
      ...row,
      conflictCode: row.conflictCodes[0] ?? null,
      chamberCodes: contents.get(row.id)?.chamberCodes ?? [],
      itemCodes: contents.get(row.id)?.itemCodes ?? [],
      itemNames: contents.get(row.id)?.itemNames ?? [],
      availableQty: contents.get(row.id)?.availableQty ?? 0,
      lines: contents.get(row.id)?.lines ?? [],
    })),
  }
}

export type BulkDecideResult = {
  decided: number
  totalQty: number
  failed: Array<{ id: string; code: string; message: string }>
}

/**
 * Decides several permits in one action, each one still a whole document.
 *
 * Every permit keeps its own transaction and its own audit entry, so a permit
 * that cannot be approved (a line short of stock, a permit already decided)
 * fails alone and the rest go through. The caller gets the failures by id.
 */
export async function bulkDecide(
  actor: AuthContext,
  ids: string[],
  action: 'approve' | 'reject',
  note: string | null,
  reason: string | null,
): Promise<BulkDecideResult> {
  let decided = 0
  let totalQty = 0
  const failed: Array<{ id: string; code: string; message: string }> = []

  for (const id of ids) {
    try {
      const outcome =
        action === 'approve'
          ? await approve(actor, id, note ?? undefined)
          : await reject(actor, id, reason ?? '')
      decided += 1
      totalQty += Number(outcome.permit.qtyTotal)
    } catch (error) {
      const code = (error as { code?: string }).code ?? 'PERMIT_FAILED'
      const message = error instanceof Error ? error.message : String(error)
      failed.push({ id, code, message })
    }
  }

  return { decided, totalQty, failed }
}

/**
 * The permit as a printable document.
 *
 * A draft prints too: it has no movements and may have no lines yet, and the
 * sheet says so rather than refusing. Nothing here reads the ledger, so a line
 * that never became a movement is still on the paper it was written on.
 */
export async function permitSheetPdf(permitId: string, options: PrintContextOptions = {}): Promise<Buffer> {
  const { permit, lines } = await get(permitId)
  const context = await printContext('permit', permitId, options)
  return renderPermitSheetPdf({
    permitNo: permit.permitNo,
    permitYear: permit.permitYear,
    permitDate: permit.permitDate,
    direction: permit.direction,
    status: permit.status,
    permitPassNo: permit.permitPassNo,
    storekeeperName: permit.storekeeperName,
    receiverName: permit.receiverName,
    destinationName: permit.destinationName,
    // The note is for the people who work the permit. The paper goes to a receiver,
    // so it is not printed there.
    notes: null,
    qtyTotal: permit.qtyTotal,
    lines: lines.map((line) => ({
      position: line.position,
      chamberCode: line.chamberCode,
      itemCode: line.itemCode,
      itemNameAr: line.itemNameAr,
      productionDate: line.productionDate,
      expiryDate: line.expiryDate,
      qty: line.qty,
    })),
  }, context)
}
