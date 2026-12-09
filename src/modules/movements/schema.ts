/** Request shapes for the ledger (plan section 7.11). */
import { z } from 'zod'
import { quantitySchema } from '../../lib/quantities.js'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected a date as YYYY-MM-DD')

export const inflowBodySchema = z
  .object({
    batchId: z.string().uuid(),
    qty: quantitySchema(0.001, 1_000_000),
    movementDate: isoDate,
    note: z.string().trim().max(500).optional(),
  })
  .strict()

export const outflowBodySchema = z
  .object({
    batchId: z.string().uuid(),
    qty: quantitySchema(0.001, 1_000_000),
    movementDate: isoDate,
    permitNo: z.string().trim().min(1).max(40),
    permitPassNo: z.string().trim().max(40).optional(),
    destinationId: z.string().uuid().optional(),
    receiverName: z.string().trim().max(200).optional(),
    note: z.string().trim().max(500).optional(),
    overrideReason: z.string().trim().max(500).optional(),
  })
  .strict()

export const returnBodySchema = z
  .object({
    batchId: z.string().uuid(),
    qty: quantitySchema(0.001, 1_000_000),
    movementDate: isoDate,
    note: z.string().trim().max(500).optional(),
  })
  .strict()

export const adjustmentBodySchema = z
  .object({
    batchId: z.string().uuid(),
    qtyDelta: quantitySchema(-1_000_000, 1_000_000).refine((value) => value !== 0, {
      message: 'An adjustment of zero changes nothing',
    }),
    reason: z.string().trim().min(3).max(500),
    movementDate: isoDate,
  })
  .strict()

export const reverseBodySchema = z
  .object({
    reason: z.string().trim().min(3).max(500),
  })
  .strict()

export const listQuerySchema = z
  .object({
    warehouseId: z.string().uuid().optional(),
    itemId: z.string().uuid().optional(),
    /** One item with one expiry date is one batch's history. */
    expiryDate: isoDate.optional(),
    batchId: z.string().uuid().optional(),
    type: z.enum(['inflow', 'outflow', 'return', 'adjustment', 'reversal']).optional(),
    /**
     * The type filter the ledger offers, as a comma-separated list so one
     * request can ask for صادر and مرتجع together. `adjustmentIn`/`adjustmentOut`
     * split a تسوية by its direction, and `opening` is the opening balance,
     * which is an inflow carrying its own source rather than a type of its own.
     */
    types: z
      .string()
      .transform((value) => value.split(',').map((token) => token.trim()).filter((token) => token !== ''))
      .pipe(
        z.array(
          z.enum(['inflow', 'outflow', 'return', 'adjustment', 'adjustmentIn', 'adjustmentOut', 'reversal', 'opening']),
        ),
      )
      .optional(),
    storekeeperId: z.string().uuid().optional(),
    destinationId: z.string().uuid().optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
    permitNo: z.string().trim().max(40).optional(),
    limit: z.coerce.number().int().min(1).max(200).default(30),
    /** Which page of the list, counted from 1. The screens page at 30. */
    page: z.coerce.number().int().min(1).default(1),
  })
  .strict()
