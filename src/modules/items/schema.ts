/**
 * Request shapes for items and shelf life (plan section 7.6, table 39).
 */
import { z } from 'zod'

const itemCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .min(1, 'code is required')
  .max(40, 'code must be at most 40 characters')
  .regex(/^[A-Z0-9][A-Z0-9-]*$/, 'use uppercase letters, digits or a dash')

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'use YYYY-MM-DD')
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`)
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
  }, 'that is not a real date')

export const createItemBodySchema = z
  .object({
    code: itemCodeSchema,
    nameAr: z.string().trim().min(1).max(200),
    nameEn: z.string().trim().min(1).max(200).optional(),
    categoryId: z.string().uuid(),
    shelfLifeMonths: z.number().int().min(1).max(60),
    /** Defaults to today in Cairo. */
    effectiveFrom: isoDateSchema.optional(),
  })
  .strict()

export const updateItemBodySchema = z
  .object({
    nameAr: z.string().trim().min(1).max(200).optional(),
    nameEn: z.string().trim().min(1).max(200).nullable().optional(),
    categoryId: z.string().uuid().optional(),
    isActive: z.boolean().optional(),
    /** Cartons. The bell warns at or below this figure; null stops watching it. */
    minQty: z.number().int().min(0).max(100_000).nullable().optional(),
  })
  .strict()

export const createShelfLifeBodySchema = z
  .object({
    months: z.number().int().min(1).max(60),
    effectiveFrom: isoDateSchema,
    reason: z.string().trim().min(1).max(500),
  })
  .strict()

export const listItemsQuerySchema = z
  .object({
    search: z.string().trim().max(100).optional(),
    categoryId: z.string().uuid().optional(),
    active: z.enum(['true', 'false']).optional(),
    sort: z.enum(['nameAr', 'code']).optional(),
    order: z.enum(['asc', 'desc']).optional(),
    limit: z.string().optional(),
    cursor: z.string().optional(),
    /** Which page of the list, counted from 1. The screen pages at 30. */
    page: z.string().optional(),
  })
  .strict()

/** The production-date range on the item page: both ends optional. */
export const detailRangeSchema = z
  .object({
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  })
  .strict()
