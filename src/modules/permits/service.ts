/**
 * The permit document: a header and the lines under it (migrations 077 and 078).
 *
 * Two rules are the owner's and both are answered at the moment of the mistake,
 * not at approval:
 *   - a line added to a draft carries the header's direction, because a paper
 *     permit that says "outflow" cannot quietly hold an inflow line;
 *   - a line may not be dated before its header, because the paper did not exist
 *     yet on that day.
 * What the workbook already contains is not rewritten: imported permits may hold
 * lines dated on different days or moving in both directions, and the header
 * reports that instead of refusing it.
 */
import { withTransaction } from '../../db/pool.js'
import { appendAudit } from '../../plugins/audit.js'
import { errors } from '../../lib/errors.js'
import { readLimit } from '../../lib/pagination.js'
import type { AuthContext } from '../../types/fastify.js'
import * as repo from './repository.js'

export type Direction = repo.Direction

export async function list(input: {
  status?: repo.PermitStatus
  year?: string
  search?: string
  limit?: string
}): Promise<{ data: repo.PermitRow[] }> {
  const rows = await repo.list({
    status: input.status,
    year: input.year === undefined ? undefined : Number(input.year),
    search: input.search,
    limit: readLimit(input.limit),
  })
  return { data: rows }
}

export async function get(
  permitId: string,
): Promise<{ permit: repo.PermitRow; lines: repo.PermitLineRow[] }> {
  const permit = await repo.findById(permitId)
  if (permit === undefined) throw errors.notFound('Permit')
  return { permit, lines: await repo.listLines(permitId) }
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
  input: { batchId: string; qty: number; lineDate: string; direction: Direction },
): Promise<{ permit: repo.PermitRow; lines: repo.PermitLineRow[] }> {
  const permit = await repo.findById(permitId)
  if (permit === undefined) throw errors.notFound('Permit')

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
  if (permit.permitDate !== null && input.lineDate < permit.permitDate) {
    throw errors.conflict(
      'LINE_BEFORE_HEADER',
      `A line cannot be dated before the permit (${permit.permitDate})`,
      { permitDate: permit.permitDate, lineDate: input.lineDate },
    )
  }

  const batch = await repo.batchFacts(input.batchId)
  if (batch === undefined) {
    throw errors.validationFailed([{ path: 'batchId', message: 'no batch has that id' }])
  }

  await withTransaction(async (tx) => {
    const position = await repo.nextPosition(permitId)
    const line = await repo.insertLine(tx, {
      permitId,
      batchId: batch.id,
      qty: input.qty,
      position,
      lineDate: input.lineDate,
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
        lineDate: input.lineDate,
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
