/**
 * Request shapes for the audit endpoints (plan section 7.21).
 */
import { z } from 'zod'

const isoDateTime = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), 'use an ISO 8601 date or timestamp')

export const auditListQuerySchema = z
  .object({
    actorId: z.string().uuid().optional(),
    action: z.string().trim().max(80).optional(),
    entity: z.string().trim().max(60).optional(),
    entityId: z.string().trim().max(80).optional(),
    from: isoDateTime.optional(),
    to: isoDateTime.optional(),
    page: z.string().optional(),
    limit: z.string().optional(),
  })
  .strict()

export const auditVerifyQuerySchema = z
  .object({
    from: isoDateTime.optional(),
    to: isoDateTime.optional(),
  })
  .strict()
