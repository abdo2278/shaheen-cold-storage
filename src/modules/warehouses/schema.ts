/**
 * Request shapes for chambers (plan section 7.8, table 41).
 */
import { z } from 'zod'

const codeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .min(2, 'code must be at least 2 characters')
  .max(10, 'code must be at most 10 characters')
  .regex(/^[A-Z0-9-]+$/, 'use letters, digits or a dash')

export const createWarehouseBodySchema = z
  .object({
    code: codeSchema,
    nameAr: z.string().trim().min(1).max(120),
    nameEn: z.string().trim().min(1).max(120).optional(),
    supervisorUserId: z.string().uuid().optional(),
    sortOrder: z.number().int().min(0).max(32767).default(0),
  })
  .strict()

export const updateWarehouseBodySchema = z
  .object({
    nameAr: z.string().trim().min(1).max(120).optional(),
    nameEn: z.string().trim().min(1).max(120).nullable().optional(),
    supervisorUserId: z.string().uuid().nullable().optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(32767).optional(),
  })
  .strict()

export const listWarehousesQuerySchema = z
  .object({
    active: z.enum(['true', 'false']).optional(),
  })
  .strict()

/** How much of a chamber's history the detail view asks for. */
export const chamberMovementsQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).default(30),
  })
  .strict()
