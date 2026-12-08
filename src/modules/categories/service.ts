/**
 * Category rules (plan section 7.6).
 *
 * There is almost nothing to decide here, and that is deliberate: categories are
 * a short list the admin curates, and every write is audited.
 */
import { withTransaction } from '../../db/pool.js'
import { appendAudit } from '../../plugins/audit.js'
import { errors } from '../../lib/errors.js'
import type { AuthContext } from '../../types/fastify.js'
import * as repo from './repository.js'

export async function list(): Promise<repo.CategoryRow[]> {
  return repo.list()
}

export async function create(
  actor: AuthContext,
  input: { nameAr: string; nameEn?: string; sortOrder: number },
): Promise<repo.CategoryRow> {
  const id = await withTransaction(async (tx) => {
    const inserted = await repo.insert(tx, {
      nameAr: input.nameAr,
      nameEn: input.nameEn ?? null,
      sortOrder: input.sortOrder,
    })

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'category.created',
      entity: 'category',
      entityId: inserted.id,
      after: input,
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })

    return inserted.id
  })

  const created = await repo.findById(id)
  if (created === undefined) throw errors.notFound('Category')
  return created
}

export async function update(
  actor: AuthContext,
  id: string,
  patch: { nameAr?: string; nameEn?: string | null; sortOrder?: number },
): Promise<repo.CategoryRow> {
  const before = await repo.findById(id)
  if (before === undefined) throw errors.notFound('Category')

  await withTransaction(async (tx) => {
    await repo.update(tx, id, patch)

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'category.updated',
      entity: 'category',
      entityId: id,
      before: { nameAr: before.nameAr, nameEn: before.nameEn, sortOrder: before.sortOrder },
      after: patch,
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })
  })

  const updated = await repo.findById(id)
  if (updated === undefined) throw errors.notFound('Category')
  return updated
}
