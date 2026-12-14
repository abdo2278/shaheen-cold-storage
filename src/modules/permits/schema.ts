/**
 * Request shapes for the permit document.
 */
import { z } from 'zod'
import { PERMIT_NO_MAX, normalizePermitNo } from '../../lib/permit-no.js'

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'use YYYY-MM-DD')
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`)
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
  }, 'that is not a real date')

const directionSchema = z.enum(['inflow', 'outflow', 'return', 'adjustment', 'reversal'])

/**
 * The permit number, normalised before it is validated: the screen does the same
 * thing, so the number stored and the number checked for a duplicate are the
 * same string however it was typed (owner, 2026-12-14).
 */
const permitNoSchema = z
  .string()
  .transform((value) => normalizePermitNo(value))
  .pipe(
    z
      .string()
      .min(1, 'permit number is required')
      .max(PERMIT_NO_MAX, `permit number must be at most ${PERMIT_NO_MAX} characters`),
  )

export const permitDecisionBodySchema = z
  .object({ note: z.string().trim().max(500).optional() })
  .strict()

export const permitRejectBodySchema = z
  .object({ reason: z.string().trim().min(3).max(500) })
  .strict()

/** An empty note clears it. */
export const permitNoteBodySchema = z
  .object({ note: z.string().trim().max(500) })
  .strict()

/**
 * The header of a permit that is still open (draft or pending).
 *
 * Every field is optional: the screen sends what he corrected, and a field left
 * out keeps the value it had. The destination and the receiver accept null,
 * because clearing a wrong destination is a correction too.
 */
export const permitHeaderBodySchema = z
  .object({
    permitNo: permitNoSchema.optional(),
    permitDate: isoDateSchema.optional(),
    destinationId: z.string().uuid().nullable().optional(),
    receiverName: z.string().trim().max(200).nullable().optional(),
  })
  .strict()

/** Reversing a whole permit: one reason for every line, in one transaction. */
export const permitReverseBodySchema = z
  .object({ reason: z.string().trim().min(3).max(500) })
  .strict()

export const listPermitsQuerySchema = z
  .object({
    status: z.enum(['draft', 'pending', 'approved', 'rejected', 'conflict']).optional(),
    year: z.string().regex(/^\d{4}$/).optional(),
    search: z.string().trim().max(40).optional(),
    /** The permit date range, inclusive on both ends. Nothing means no bound. */
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
    direction: directionSchema.optional(),
    limit: z.string().optional(),
    /** 1-based page. The register is read a page at a time, 30 by default. */
    page: z.string().regex(/^\d+$/, 'page must be a whole number').optional(),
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
    /** Accepted for older clients and ignored: the line takes the permit's date. */
    lineDate: isoDateSchema.optional(),
    direction: directionSchema,
  })
  .strict()

/** A line is named inside its permit, so both ids are checked as uuids. */
export const permitLineParamsSchema = z
  .object({ id: z.string().uuid(), lineId: z.string().uuid() })
  .strict()

export const dispatchBodySchema = z
  .object({
    /** The phone's idempotency key: the same uuid never posts the same dispatch twice. */
    clientUuid: z.string().uuid(),
    permitNo: permitNoSchema,
    permitDate: isoDateSchema.optional(),
    destinationId: z.string().uuid().optional(),
    receiverName: z.string().trim().max(200).optional(),
    lines: z
      .array(z.object({ batchId: z.string().uuid(), qty: z.number().positive().max(1_000_000) }).strict())
      .min(1, 'a dispatch needs at least one line')
      .max(50, 'a dispatch is at most 50 lines'),
  })
  .strict()

const permitIdsSchema = z.array(z.string().uuid()).min(1, 'pick at least one permit').max(200)

export const bulkApprovePermitsBodySchema = z
  .object({ ids: permitIdsSchema, note: z.string().trim().max(500).optional() })
  .strict()

export const bulkRejectPermitsBodySchema = z
  .object({ ids: permitIdsSchema, reason: z.string().trim().min(3).max(500) })
  .strict()
