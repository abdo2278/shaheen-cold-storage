/**
 * Destination rules (plan section 7.6: master data).
 *
 * Three rules, and nothing else:
 *
 *   1. two destinations may not carry the same name, because the whole point of
 *      the list is that one name means one customer in a report;
 *   2. a destination in use is retired, never deleted, so last year's movements
 *      still say where the goods went;
 *   3. every write is audited, like every other master-data write.
 */
import { withTransaction } from '../../db/pool.js'
import { appendAudit } from '../../plugins/audit.js'
import { errors } from '../../lib/errors.js'
import type { AuthContext } from '../../types/fastify.js'
import * as repo from './repository.js'

export async function list(input: { active?: boolean }): Promise<repo.DestinationRow[]> {
  return repo.list(input)
}

export async function create(
  actor: AuthContext,
  input: { nameAr: string; nameEn?: string },
): Promise<repo.DestinationRow> {
  const existing = await repo.findByName(input.nameAr)
  if (existing !== undefined) {
    throw errors.conflict('CONFLICT', 'A destination with that name already exists', {
      destinationId: existing.id,
    })
  }

  const id = await withTransaction(async (tx) => {
    const inserted = await repo.insert(tx, {
      nameAr: input.nameAr,
      nameEn: input.nameEn ?? null,
    })

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'destination.created',
      entity: 'destination',
      entityId: inserted.id,
      after: { nameAr: input.nameAr, nameEn: input.nameEn ?? null },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })

    return inserted.id
  })

  const created = await repo.findById(id)
  if (created === undefined) throw errors.notFound('Destination')
  return created
}

export async function update(
  actor: AuthContext,
  id: string,
  patch: { nameAr?: string; nameEn?: string | null; isActive?: boolean },
): Promise<repo.DestinationRow> {
  const before = await repo.findById(id)
  if (before === undefined) throw errors.notFound('Destination')

  if (patch.nameAr !== undefined) {
    const clash = await repo.findByName(patch.nameAr, id)
    if (clash !== undefined) {
      throw errors.conflict('CONFLICT', 'A destination with that name already exists', {
        destinationId: clash.id,
      })
    }
  }

  await withTransaction(async (tx) => {
    await repo.update(tx, id, patch)

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'destination.updated',
      entity: 'destination',
      entityId: id,
      before: { nameAr: before.nameAr, nameEn: before.nameEn, isActive: before.isActive },
      after: patch,
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })
  })

  const updated = await repo.findById(id)
  if (updated === undefined) throw errors.notFound('Destination')
  return updated
}
