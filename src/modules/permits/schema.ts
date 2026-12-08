/**
 * Request shapes for the permit document.
 */
import { z } from 'zod'

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'use YYYY-MM-DD')
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`)
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
  }, 'that is not a real date')

const directionSchema = z.enum(['inflow', 'outflow', 'return', 'adjustment', 'reversal'])

const permitNoSchema = z
  .string()
  .trim()
  .min(1, 'permit number is required')
  .max(40, 'permit number must be at most 40 characters')

export const listPermitsQuerySchema = z
  .object({
    status: z.enum(['draft', 'pending', 'approved', 'rejected', 'conflict']).optional(),
    year: z.string().regex(/^\d{4}$/).optional(),
    search: z.string().trim().max(40).optional(),
    limit: z.string().optional(),
  })
  .strict()

export const createPermitBodySchema = z
  .object({
    permitNo: permitNoSchema,
    permitDate: isoDateSchema,
    direction: directionSchema,
    destinationId: z.string().uuid().optional(),
    receiverName: z.string().trim().max(200).optional(),
    notes: z.string().trim().max(500).optional(),
    /** The chamber of the first line, kept as the legacy hint the import wrote. */
    warehouseId: z.string().uuid().optional(),
  })
  .strict()

export const addPermitLineBodySchema = z
  .object({
    batchId: z.string().uuid(),
    qty: z.number().positive().max(1_000_000),
    lineDate: isoDateSchema,
    direction: directionSchema,
  })
  .strict()
