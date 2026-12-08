/** Request shapes for the inventory reads (plan section 7.10). */
import { z } from 'zod'

const band = z.enum(['expired', 'red', 'orange', 'yellow', 'ok'])

export const stockQuerySchema = z
  .object({
    warehouseId: z.string().uuid().optional(),
    itemId: z.string().uuid().optional(),
    band: band.optional(),
    hasStock: z.enum(['true', 'false']).optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
  })
  .strict()

export const fefoQuerySchema = z
  .object({
    warehouseId: z.string().uuid(),
    itemId: z.string().uuid(),
    qty: z.coerce.number().int().min(1).max(1_000_000),
  })
  .strict()

export const expiryQuerySchema = z
  .object({
    warehouseId: z.string().uuid().optional(),
    band: band.optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
  })
  .strict()

export const summaryQuerySchema = z.object({ warehouseId: z.string().uuid().optional() }).strict()

export const snapshotQuerySchema = z.object({ warehouseId: z.string().uuid() }).strict()
