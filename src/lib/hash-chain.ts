/**
 * The audit hash chain (plan section 6.6).
 *
 * Each audit row stores prev_hash (the row_hash of the row before it) and
 * row_hash, which is the SHA-256 of this row's own content plus prev_hash. Edit
 * or delete a row in the middle and every row after it stops matching, so
 * GET /audit/verify can point at the first row that does not add up.
 *
 * The chain proves the log was not quietly edited. It cannot stop someone with
 * Administrator rights on the PC from restoring an old backup, which is the
 * residual risk section 6.6 accepts.
 */
import { createHash, timingSafeEqual } from 'node:crypto'
import { canonicalJson } from './canonical-json.js'

/** The fields that are hashed. Anything not listed here is not protected. */
export type AuditHashInput = {
  prevHash: string | null
  occurredAt: Date | string
  actorUserId: string
  roleAtTime: string
  action: string
  entity: string
  entityId: string | null
  beforeJson: unknown
  afterJson: unknown
  requestId: string | null
  deviceId: string | null
}

/**
 * The exact bytes that get hashed. Kept as its own function so a test can
 * assert the shape, and so a future field cannot be added to the row without a
 * deliberate decision about whether it belongs in the chain.
 */
export function auditHashMaterial(input: AuditHashInput): string {
  return canonicalJson({
    prevHash: input.prevHash,
    occurredAt: new Date(input.occurredAt).toISOString(),
    actorUserId: input.actorUserId,
    roleAtTime: input.roleAtTime,
    action: input.action,
    entity: input.entity,
    entityId: input.entityId,
    beforeJson: input.beforeJson ?? null,
    afterJson: input.afterJson ?? null,
    requestId: input.requestId,
    deviceId: input.deviceId,
  })
}

export function computeRowHash(input: AuditHashInput): Buffer {
  return createHash('sha256').update(auditHashMaterial(input), 'utf8').digest()
}

export function toHex(value: Buffer | null): string | null {
  return value === null ? null : value.toString('hex')
}

export function hexToBuffer(hex: string | null): Buffer | null {
  return hex === null ? null : Buffer.from(hex, 'hex')
}

/** Constant-time comparison of two hashes, so verification leaks nothing. */
export function hashesEqual(a: Buffer | null, b: Buffer | null): boolean {
  if (a === null || b === null) return a === b
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}
