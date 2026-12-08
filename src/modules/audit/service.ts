/**
 * Reading and verifying the audit log (plan section 6.6).
 *
 * verify() recomputes the hash chain and reports the first row that does not add
 * up. It is the answer to "was this log edited?", which is the one question a
 * plain table cannot answer about itself.
 */
import { computeRowHash, hashesEqual } from '../../lib/hash-chain.js'
import { errors } from '../../lib/errors.js'
import * as repo from './repository.js'

export type ListFilters = {
  actorId?: string
  action?: string
  entity?: string
  entityId?: string
  from?: string
  to?: string
}

export async function list(
  filters: ListFilters,
  page: { page: number; limit: number },
): Promise<{
  data: repo.AuditListRow[]
  page: { page: number; limit: number; total: number; hasMore: boolean }
}> {
  const offset = (page.page - 1) * page.limit
  const { rows, total } = await repo.list(filters, { limit: page.limit, offset })

  return {
    data: rows,
    page: {
      page: page.page,
      limit: page.limit,
      total,
      hasMore: offset + rows.length < total,
    },
  }
}

export type VerifyResult = { checked: number; firstBrokenId: number | null }

export async function verify(filters: { from?: string; to?: string }): Promise<VerifyResult> {
  const rows = await repo.rowsForVerify(filters)

  if (rows.length === 0) {
    return { checked: 0, firstBrokenId: null }
  }

  // Seed the chain with the row before the window, so a filtered verify still
  // checks that the window hangs off the history before it.
  let previousHash = await repo.hashBefore(rows[0]!.id)

  let checked = 0

  for (const row of rows) {
    const expected = computeRowHash({
      prevHash: previousHash === null ? null : previousHash.toString('hex'),
      occurredAt: row.occurredAt,
      actorUserId: row.actorUserId,
      roleAtTime: row.roleAtTime,
      action: row.action,
      entity: row.entity,
      entityId: row.entityId,
      beforeJson: row.beforeJson,
      afterJson: row.afterJson,
      requestId: row.requestId,
      deviceId: row.deviceId,
    })

    const rowHashMatches = hashesEqual(expected, row.rowHash)
    const linkMatches = hashesEqual(row.prevHash, previousHash)

    if (!rowHashMatches || !linkMatches) {
      return { checked, firstBrokenId: Number(row.id) }
    }

    previousHash = row.rowHash
    checked += 1
  }

  return { checked, firstBrokenId: null }
}

/** Turns the raw query strings into a validated page request. */
export function readPage(page: string | undefined, limit: string | undefined): { page: number; limit: number } {
  const parsedPage = page === undefined ? 1 : Number(page)
  const parsedLimit = limit === undefined ? 50 : Number(limit)

  if (!Number.isInteger(parsedPage) || parsedPage < 1) {
    throw errors.validationFailed([{ path: 'page', message: 'page must be a whole number of at least 1' }])
  }
  if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 200) {
    throw errors.validationFailed([{ path: 'limit', message: 'limit must be between 1 and 200' }])
  }

  return { page: parsedPage, limit: parsedLimit }
}
