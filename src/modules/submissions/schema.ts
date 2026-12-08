/** Request shapes for dispatch submissions (plan section 7.12). */
import { z } from 'zod'
import { quantitySchema } from '../../lib/quantities.js'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected a date as YYYY-MM-DD')

export const createSubmissionBodySchema = z
  .object({
    clientUuid: z.string().uuid(),
    batchId: z.string().uuid(),
    qty: quantitySchema(0.001, 1_000_000),
    movementDate: isoDate,
    permitNo: z.string().trim().min(1).max(40),
    permitPassNo: z.string().trim().max(40).optional(),
    destinationId: z.string().uuid().optional(),
    receiverName: z.string().trim().max(200).optional(),
    note: z.string().trim().max(500).optional(),
    snapshotQty: z.number().int().min(0).max(1_000_000).optional(),
    recordedAtDevice: z.string().datetime(),
    deviceId: z.string().trim().min(1).max(120),
  })
  .strict()

export const listSubmissionsQuerySchema = z
  .object({
    status: z.enum(['pending', 'approved', 'rejected', 'conflict', 'cancelled']).optional(),
    warehouseId: z.string().uuid().optional(),
    storekeeperId: z.string().uuid().optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
  })
  .strict()

export const approveBodySchema = z.object({ note: z.string().trim().max(500).optional() }).strict()

export const rejectBodySchema = z.object({ reason: z.string().trim().min(3).max(500) }).strict()

export const cancelBodySchema = z.object({ reason: z.string().trim().min(3).max(500) }).strict()

/** Bulk decisions (plan table 46): a shared note or reason, up to 100 ids. */
export const bulkApproveBodySchema = z
  .object({
    ids: z.array(z.string().uuid()).min(1).max(100),
    note: z.string().trim().max(500).optional(),
    overrideReason: z.string().trim().max(500).nullish(),
  })
  .strict()

export const bulkRejectBodySchema = z
  .object({
    ids: z.array(z.string().uuid()).min(1).max(100),
    reason: z.string().trim().min(3).max(500),
    notes: z.record(z.string().uuid(), z.string().trim().max(500)).optional(),
  })
  .strict()

export const pendingQuerySchema = z
  .object({
    warehouseId: z.string().uuid().optional(),
    storekeeperId: z.string().uuid().optional(),
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    sort: z.enum(['recordedAt']).default('recordedAt'),
    limit: z.coerce.number().int().min(1).max(200).default(100),
  })
  .strict()

export const agingQuerySchema = z
  .object({
    olderThanHours: z.coerce.number().int().min(1).max(720).default(24),
    groupBy: z.enum(['warehouse', 'storekeeper']).default('warehouse'),
  })
  .strict()

export const resolveConflictBodySchema = z
  .object({
    action: z.enum(['accept_current', 'reject', 'amend']),
    qty: quantitySchema(0.001, 1_000_000).optional(),
    reason: z.string().trim().max(500).optional(),
  })
  .strict()
