/** Request shapes for batches (plan section 7.9). */
import { z } from 'zod'
import { quantitySchema } from '../../lib/quantities.js'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected a date as YYYY-MM-DD')

export const createBatchBodySchema = z
  .object({
    warehouseId: z.string().uuid(),
    itemId: z.string().uuid(),
    productionDate: isoDate,
    openingQty: quantitySchema(0, 1_000_000).default(0),
    note: z.string().trim().max(500).optional(),
  })
  .strict()

export const listBatchesQuerySchema = z
  .object({
    warehouseId: z.string().uuid().optional(),
    itemId: z.string().uuid().optional(),
    band: z.enum(['expired', 'red', 'orange', 'yellow', 'ok']).optional(),
    /** Exact expiry date: one item with one expiry date is one batch. */
    expiryDate: isoDate.optional(),
    expiryBefore: isoDate.optional(),
    hasStock: z.enum(['true', 'false']).optional(),
    cursor: z.string().max(200).optional(),
    // Nothing orders by age unless the caller asks: the default is creation order,
    // because a batch is its own unit and the app must not steer a choice by age.
    orderBy: z.enum(['created', 'expiry']).default('created'),
    limit: z.coerce.number().int().min(1).max(200).default(30),
    /** Which page of the list, counted from 1. The screens page at 30. */
    page: z.coerce.number().int().min(1).default(1),
  })
  .strict()

/**
 * Correcting a batch that was received wrong: its production date, or the chamber
 * it sits in. The reason is required, because a corrected production date moves
 * the expiry that every report, colour band and bell reads.
 */
export const correctBatchBodySchema = z
  .object({
    productionDate: isoDate.optional(),
    warehouseId: z.string().uuid().optional(),
    reason: z.string().trim().min(3).max(500),
  })
  .strict()

export const batchIdParamsSchema = z.object({ id: z.string().uuid() })

export const movementsQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).default(50),
    /** Keyset page marker from a previous answer, so "all its movements" is reachable. */
    cursor: z.string().max(300).optional(),
  })
  .strict()
