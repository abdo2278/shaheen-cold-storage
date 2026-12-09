/**
 * Item and shelf-life rules (plan sections 7.6 and 5.10).
 *
 * The one rule that matters: a shelf-life change never touches an existing
 * batch. It adds a version with an effective date, and every batch keeps the
 * months it was created with. Recomputing an expiry is a separate, explicit
 * admin action with a reason (that endpoint lands with batches in Phase 2).
 *
 * The current rule for an item is the newest version whose effective date is not
 * in the future, which is the item_shelf_life_current view.
 */
import { withTransaction } from '../../db/pool.js'
import { appendAudit } from '../../plugins/audit.js'
import { todayInCairo } from '../../lib/dates.js'
import { errors } from '../../lib/errors.js'
import { buildPage, decodeCursor, readLimit, type Cursor } from '../../lib/pagination.js'
import type { AuthContext } from '../../types/fastify.js'
import * as repo from './repository.js'

export type ListItemsInput = {
  search?: string
  categoryId?: string
  active?: boolean
  sort?: string
  order?: 'asc' | 'desc'
  limit?: string
  cursor?: string
  page?: string
}

export async function list(input: ListItemsInput): Promise<{
  data: repo.ItemRow[]
  page: { nextCursor: string | null; hasMore: boolean; page?: number; limit?: number; total?: number }
}> {
  const limit = readLimit(input.limit)
  const sort = input.sort ?? 'nameAr'
  const order = input.order ?? 'asc'

  // A page number needs an offset and a count. The screen pages at 30 and shows
  // "صفحة 2 من 4 · 96 صنفًا", which is the number his filters match.
  if (input.page !== undefined) {
    const page = Number(input.page)
    if (!Number.isInteger(page) || page < 1) {
      throw errors.validationFailed([{ path: 'page', message: 'page must be a whole number of at least 1' }])
    }
    const rows = await repo.listItems({
      search: input.search,
      categoryId: input.categoryId,
      active: input.active,
      sort,
      order,
      limit,
      cursor: null,
      offset: (page - 1) * limit,
    })
    const total = await repo.countItems({
      search: input.search,
      categoryId: input.categoryId,
      active: input.active,
    })
    return {
      data: rows,
      page: { nextCursor: null, hasMore: page * limit < total, page, limit, total },
    }
  }

  const cursor = decodeCursor(input.cursor)
  const rows = await repo.listItems({
    search: input.search,
    categoryId: input.categoryId,
    active: input.active,
    sort,
    order,
    limit,
    cursor,
  })

  return buildPage(rows, limit, (row): Cursor => ({
    // The cursor carries the value of the column we sorted by, so the next page
    // starts exactly after the last row the admin saw.
    value: sort === 'code' ? row.code : row.nameAr,
    id: row.id,
  }))
}

export async function get(
  itemId: string,
): Promise<{ item: repo.ItemRow; shelfLife: repo.ShelfLifeRow[] }> {
  const item = await repo.findItemById(itemId)
  if (item === undefined) throw errors.notFound('Item')

  return { item, shelfLife: await repo.listShelfLife(itemId) }
}

export async function create(
  actor: AuthContext,
  input: {
    code: string
    nameAr: string
    nameEn?: string
    categoryId: string
    shelfLifeMonths: number
    effectiveFrom?: string
  },
): Promise<{ item: repo.ItemRow; shelfLife: repo.ShelfLifeRow[] }> {
  if (!(await repo.categoryExists(input.categoryId))) {
    throw errors.validationFailed([{ path: 'categoryId', message: 'no category has that id' }])
  }

  const existing = await repo.findIdByCode(input.code)
  if (existing !== null) {
    throw errors.conflict('ITEM_CODE_TAKEN', 'That item code is already taken', { code: input.code })
  }

  const effectiveFrom = input.effectiveFrom ?? todayInCairo()

  const itemId = await withTransaction(async (tx) => {
    const inserted = await repo.insertItem(tx, {
      code: input.code,
      nameAr: input.nameAr,
      nameEn: input.nameEn ?? null,
      categoryId: input.categoryId,
    })

    // The first shelf-life version is created in the same transaction as the
    // item: an item with no shelf life cannot be given a batch, so it should
    // never exist, not even for a moment.
    await repo.insertShelfLife(tx, {
      itemId: inserted.id,
      months: input.shelfLifeMonths,
      effectiveFrom,
      reason: 'initial version',
      createdBy: actor.userId,
    })

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'item.created',
      entity: 'item',
      entityId: inserted.id,
      after: { ...input, effectiveFrom },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })

    return inserted.id
  })

  return get(itemId)
}

export async function update(
  actor: AuthContext,
  itemId: string,
  patch: {
    nameAr?: string
    nameEn?: string | null
    categoryId?: string
    isActive?: boolean
    minQty?: number | null
  },
): Promise<repo.ItemRow> {
  const before = await repo.findItemById(itemId)
  if (before === undefined) throw errors.notFound('Item')

  if (patch.categoryId !== undefined && !(await repo.categoryExists(patch.categoryId))) {
    throw errors.validationFailed([{ path: 'categoryId', message: 'no category has that id' }])
  }

  if (patch.isActive === false) {
    const stock = await repo.stockOnHand(itemId)
    if (Number(stock) > 0) {
      throw errors.conflict('ITEM_HAS_STOCK', 'This item still has stock in a chamber', {
        qtyOnHand: stock,
      })
    }
  }

  await withTransaction(async (tx) => {
    await repo.updateItem(tx, itemId, patch)

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'item.updated',
      entity: 'item',
      entityId: itemId,
      before: {
        nameAr: before.nameAr,
        nameEn: before.nameEn,
        categoryId: before.categoryId,
        isActive: before.isActive,
        minQty: before.minQty,
      },
      after: patch,
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })
  })

  const updated = await repo.findItemById(itemId)
  if (updated === undefined) throw errors.notFound('Item')
  return updated
}

export async function shelfLife(itemId: string): Promise<repo.ShelfLifeRow[]> {
  const item = await repo.findItemById(itemId)
  if (item === undefined) throw errors.notFound('Item')
  return repo.listShelfLife(itemId)
}

export async function addShelfLife(
  actor: AuthContext,
  itemId: string,
  input: { months: number; effectiveFrom: string; reason: string },
): Promise<repo.ShelfLifeRow[]> {
  const item = await repo.findItemById(itemId)
  if (item === undefined) throw errors.notFound('Item')

  if (await repo.shelfLifeVersionExists(itemId, input.effectiveFrom)) {
    throw errors.conflict(
      'SHELF_LIFE_OVERLAP',
      'A shelf-life version already exists for that effective date',
      { itemId, effectiveFrom: input.effectiveFrom },
    )
  }

  await withTransaction(async (tx) => {
    const inserted = await repo.insertShelfLife(tx, {
      itemId,
      months: input.months,
      effectiveFrom: input.effectiveFrom,
      reason: input.reason,
      createdBy: actor.userId,
    })

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'item.shelf_life_added',
      entity: 'item_shelf_life',
      entityId: inserted.id,
      after: { itemId, ...input },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })
  })

  return repo.listShelfLife(itemId)
}
