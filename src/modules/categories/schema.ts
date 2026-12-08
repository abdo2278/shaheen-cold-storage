/**
 * Request shapes for categories (plan section 7.6).
 */
import { z } from 'zod'

export const createCategoryBodySchema = z
  .object({
    nameAr: z.string().trim().min(1).max(120),
    nameEn: z.string().trim().min(1).max(120).optional(),
    sortOrder: z.number().int().min(0).max(32767).default(0),
  })
  .strict()

export const updateCategoryBodySchema = z
  .object({
    nameAr: z.string().trim().min(1).max(120).optional(),
    nameEn: z.string().trim().min(1).max(120).nullable().optional(),
    sortOrder: z.number().int().min(0).max(32767).optional(),
  })
  .strict()
