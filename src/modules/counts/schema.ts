/** Request shapes for الجرد الفعلي. */
import { z } from 'zod'
import { quantitySchema } from '../../lib/quantities.js'

/** The chamber whose blank sheet is printed. */
export const sheetQuerySchema = z
  .object({
    warehouseId: z.string().uuid(),
  })
  .strict()

export const openCountBodySchema = z
  .object({
    warehouseId: z.string().uuid(),
    note: z.string().trim().min(1).max(500).optional(),
  })
  .strict()

export const listCountsQuerySchema = z
  .object({
    status: z.enum(['draft', 'closed']).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(200).default(30),
  })
  .strict()

export const countIdParamsSchema = z.object({ id: z.string().uuid() })

export const lineParamsSchema = z.object({ id: z.string().uuid(), batchId: z.string().uuid() })

export const countedBodySchema = z
  .object({
    /** null clears the line, so a number typed by mistake can be taken back. */
    countedQty: quantitySchema(0, 1_000_000).nullable(),
  })
  .strict()

export const closeCountBodySchema = z
  .object({
    note: z.string().trim().min(1).max(500).optional(),
  })
  .strict()
