/**
 * SQL for the audit log (plan section 7.21).
 *
 * There is no insert here: rows are written by src/plugins/audit.ts, inside the
 * transaction of the change they describe. This file only reads, which is all
 * the API is allowed to do with an append-only table.
 */
import { query } from '../../db/pool.js'
import type { Role } from '../../lib/capabilities.js'

export type AuditListRow = {
  id: string
  occurredAt: Date
  actorUserId: string
  actorName: string | null
  roleAtTime: Role
  action: string
  entity: string
  entityId: string | null
  beforeJson: unknown
  afterJson: unknown
  requestId: string | null
  deviceId: string | null
}

export type AuditVerifyRow = {
  id: string
  occurredAt: Date
  actorUserId: string
  roleAtTime: Role
  action: string
  entity: string
  entityId: string | null
  beforeJson: unknown
  afterJson: unknown
  requestId: string | null
  deviceId: string | null
  prevHash: Buffer | null
  rowHash: Buffer
}

export type AuditFilters = {
  actorId?: string
  action?: string
  entity?: string
  entityId?: string
  from?: string
  to?: string
}

/** A bare `YYYY-MM-DD`, with no time of day on it. */
const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/

function buildWhere(filters: AuditFilters): { where: string; params: unknown[] } {
  const conditions: string[] = []
  const params: unknown[] = []

  if (filters.actorId !== undefined) {
    params.push(filters.actorId)
    conditions.push(`a.actor_user_id = $${params.length}`)
  }
  if (filters.action !== undefined) {
    params.push(filters.action)
    // A prefix match, so ?action=user returns user.created, user.updated and so on.
    conditions.push(`a.action LIKE $${params.length} || '%'`)
  }
  if (filters.entity !== undefined) {
    params.push(filters.entity)
    conditions.push(`a.entity = $${params.length}`)
  }
  if (filters.entityId !== undefined) {
    params.push(filters.entityId)
    conditions.push(`a.entity_id = $${params.length}`)
  }
  if (filters.from !== undefined) {
    params.push(filters.from)
    conditions.push(`a.occurred_at >= $${params.length}`)
  }
  if (filters.to !== undefined) {
    // A date with no time means "through the end of that day", not midnight at
    // its start: the screen's default period ends today, and midnight excluded
    // everything that happened today from the log he was looking at.
    params.push(filters.to)
    conditions.push(
      DAY_ONLY.test(filters.to)
        ? `a.occurred_at < ($${params.length}::date + 1)`
        : `a.occurred_at <= $${params.length}`,
    )
  }

  return {
    where: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
  }
}

/**
 * Offset paging, not cursor paging: plan section 7.1 allows it on the audit list
 * because the admin needs page numbers there.
 */
export async function list(
  filters: AuditFilters,
  page: { limit: number; offset: number },
): Promise<{ rows: AuditListRow[]; total: number }> {
  const { where, params } = buildWhere(filters)

  const totalRows = await query<{ total: number }>(
    `SELECT count(*)::int AS total FROM audit_log a ${where}`,
    params,
  )

  params.push(page.limit, page.offset)

  const rows = await query<AuditListRow>(
    `SELECT a.id::text AS id,
            a.occurred_at AS "occurredAt",
            a.actor_user_id AS "actorUserId",
            u.full_name AS "actorName",
            a.role_at_time AS "roleAtTime",
            a.action,
            a.entity,
            a.entity_id AS "entityId",
            a.before_json AS "beforeJson",
            a.after_json AS "afterJson",
            a.request_id AS "requestId",
            a.device_id AS "deviceId"
       FROM audit_log a
       LEFT JOIN users u ON u.id = a.actor_user_id
       ${where}
      ORDER BY a.id DESC
      LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  )

  return { rows, total: totalRows[0]?.total ?? 0 }
}

/** Every column the hash covers, in id order, for GET /audit/verify. */
export async function rowsForVerify(filters: { from?: string; to?: string }): Promise<AuditVerifyRow[]> {
  const conditions: string[] = []
  const params: unknown[] = []

  if (filters.from !== undefined) {
    params.push(filters.from)
    conditions.push(`occurred_at >= $${params.length}`)
  }
  if (filters.to !== undefined) {
    params.push(filters.to)
    conditions.push(
      DAY_ONLY.test(filters.to) ? `occurred_at < ($${params.length}::date + 1)` : `occurred_at <= $${params.length}`,
    )
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''

  return query<AuditVerifyRow>(
    `SELECT id::text AS id,
            occurred_at AS "occurredAt",
            actor_user_id AS "actorUserId",
            role_at_time AS "roleAtTime",
            action,
            entity,
            entity_id AS "entityId",
            before_json AS "beforeJson",
            after_json AS "afterJson",
            request_id AS "requestId",
            device_id AS "deviceId",
            prev_hash AS "prevHash",
            row_hash AS "rowHash"
       FROM audit_log
       ${where}
      -- The id is selected as text for the API, and ORDER BY resolves an alias
      -- before the column: "ORDER BY id" sorted the rows as strings (1, 10, 11,
      -- 2) and the chain check then compared rows that are not neighbours, so a
      -- log with ten or more rows reported a break in an intact chain. Naming the
      -- table keeps the order numeric.
      ORDER BY audit_log.id ASC`,
    params,
  )
}

/**
 * The hash of the row immediately before a window, so verifying a filtered range
 * still checks the link to the row outside it.
 */
export async function hashBefore(id: string): Promise<Buffer | null> {
  const rows = await query<{ row_hash: Buffer }>(
    'SELECT row_hash FROM audit_log WHERE id < $1 ORDER BY id DESC LIMIT 1',
    [id],
  )
  return rows[0]?.row_hash ?? null
}
