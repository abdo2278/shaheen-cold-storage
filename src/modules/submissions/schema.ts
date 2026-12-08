/** Request shapes for dispatch submissions (plan section 7.12). */
import { z } from 'zod'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected a date as YYYY-MM-DD')

export const createSubmissionBodySchema = z
  .object({
    clientUuid: z.string().uuid(),
    batchId: z.string().uuid(),
    qty: z.number().int().min(1).max(1_000_000),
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
