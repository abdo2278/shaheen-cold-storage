/**
 * The audit plugin (plan section 6.6).
 *
 * Every non-GET route writes at least one audit row, in the same transaction as
 * the change it describes. If the transaction rolls back, the audit row goes
 * with it, so the log never claims something that did not happen.
 *
 * The rows are hash-chained: row_hash covers this row's content plus the
 * previous row's hash. Editing or deleting a row in the middle breaks every
 * later row, and GET /audit/verify reports the first id that does not add up.
 *
 * Why the advisory lock: two transactions inserting at the same moment would
 * both read the same "last row" and build two competing links in the chain.
 * pg_advisory_xact_lock serialises the append for the length of the
 * transaction. At this volume (about 500k rows over five years) that costs
 * nothing, and it is far simpler than a queue.
 */
import fp from 'fastify-plugin'
import type { FastifyInstance } from 'fastify'
import type { Tx } from '../db/pool.js'
import { queryOne } from '../db/pool.js'
import { computeRowHash } from '../lib/hash-chain.js'
import type { Role } from '../lib/capabilities.js'

/** Any constant works; it only has to be unique inside this database. */
const AUDIT_CHAIN_LOCK = 90210

export type AuditEntry = {
  actorUserId: string
  roleAtTime: Role
  /** Dotted verb, e.g. 'user.created', 'auth.login_succeeded', 'settings.updated'. */
  action: string
  /** Table or concept the row is about, e.g. 'user', 'item'. */
  entity: string
  entityId?: string | null
  before?: unknown
  after?: unknown
  requestId?: string | null
  deviceId?: string | null
}

export type AuditAppendResult = { id: number; rowHash: Buffer }

export async function appendAudit(tx: Tx, entry: AuditEntry): Promise<AuditAppendResult> {
  // Serialise the append so the chain has exactly one tip at a time.
  await tx.query('SELECT pg_advisory_xact_lock($1)', [AUDIT_CHAIN_LOCK])

  const previous = await tx.query<{ row_hash: Buffer }>(
    'SELECT row_hash FROM audit_log ORDER BY id DESC LIMIT 1',
  )
  const prevHash = previous.rows[0]?.row_hash ?? null

  // The timestamp is generated here, not by the column default, because the same
  // value has to go into the hash. A database-generated now() could not be
  // hashed before the insert.
  const occurredAt = new Date()

  const rowHash = computeRowHash({
    prevHash: prevHash === null ? null : prevHash.toString('hex'),
    occurredAt,
    actorUserId: entry.actorUserId,
    roleAtTime: entry.roleAtTime,
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId ?? null,
    beforeJson: entry.before ?? null,
    afterJson: entry.after ?? null,
    requestId: entry.requestId ?? null,
    deviceId: entry.deviceId ?? null,
  })

  const inserted = await tx.query<{ id: string }>(
    `INSERT INTO audit_log
       (occurred_at, actor_user_id, role_at_time, action, entity, entity_id,
        before_json, after_json, request_id, device_id, prev_hash, row_hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     RETURNING id`,
    [
      occurredAt,
      entry.actorUserId,
      entry.roleAtTime,
      entry.action,
      entry.entity,
      entry.entityId ?? null,
      entry.before === undefined || entry.before === null ? null : JSON.stringify(entry.before),
      entry.after === undefined || entry.after === null ? null : JSON.stringify(entry.after),
      entry.requestId ?? null,
      entry.deviceId ?? null,
      prevHash,
      rowHash,
    ],
  )

  return { id: Number(inserted.rows[0]?.id), rowHash }
}

/**
 * Startup self-check. A restored database, or a migration run against the wrong
 * schema, can leave the audit table without its append-only trigger. The API
 * refuses to start in that case rather than quietly accepting an editable log.
 */
export const auditPlugin = fp(async (app: FastifyInstance) => {
  const trigger = await queryOne<{ count: number }>(
    "SELECT count(*)::int AS count FROM pg_trigger WHERE tgname = 'audit_log_append_only'",
  )

  if ((trigger?.count ?? 0) === 0) {
    throw new Error(
      'audit_log is missing its append-only trigger. Run the migrations before starting the API.',
    )
  }

  app.log.info('audit log ready: append-only trigger present')
})
