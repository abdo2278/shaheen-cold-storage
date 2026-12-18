/** Import schemas (plan section 7.20). */
import { z } from 'zod'
import { isoDateSchema } from '../../lib/dates.js'
import { quantitySchema } from '../../lib/quantities.js'

const isoDate = isoDateSchema

export const commitSchema = z.object({
  token: z.string().uuid(),
  /** Import the valid rows even when the preview rejected some. */
  allowPartial: z.boolean().default(true),
  /** Workbook storekeeper name → user id. Check R7 needs every name mapped. */
  storekeeperMap: z.record(z.string(), z.string().uuid()).default({}),
})

export const listRunsSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  /** Which page of the list, counted from 1. The screen pages at 30. */
  page: z.coerce.number().int().min(1).default(1),
})

export const runIdSchema = z.object({
  id: z.string().uuid(),
})

export const openingCountSchema = z.object({
  warehouseId: z.string().uuid(),
  countDate: isoDate,
  countedBy: z.string().trim().min(1).max(120),
  note: z.string().trim().max(500).optional(),
  lines: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        productionDate: isoDate,
        countedCartons: quantitySchema(0, 1_000_000),
        pallets: z.number().int().min(0).max(100_000).nullable().optional(),
        note: z.string().trim().max(300).optional(),
      }),
    )
    .min(1)
    .max(2_000),
})

export const resolveNegativeSchema = z.object({
  /** 'counted' when a physical count produced the figure, 'adjusted' when the
   *  owner corrected a documented difference. Both post one adjustment. */
  resolution: z.enum(['counted', 'adjusted']),
  targetQty: quantitySchema(0, 1_000_000),
  reason: z.string().trim().min(3).max(300),
})

export const negativeParamsSchema = z.object({
  id: z.string().uuid(),
  batchId: z.string().uuid(),
})
