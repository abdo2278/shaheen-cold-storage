/**
 * Request shapes for destinations (plan section 7.6: master data).
 *
 * A destination is where the goods went: a customer, a shop, a branch. It is a
 * short list the admin curates, and every dispatch picks from it, which is what
 * lets a report say how much went to one customer in a period.
 *
 * `nameAr` is the name that prints on the permit and the sheet, so it is the one
 * field a destination cannot exist without. `nameEn` is for the English paper.
 */
import { z } from 'zod'

export const createDestinationBodySchema = z
  .object({
    nameAr: z.string().trim().min(1, 'the Arabic name is required').max(120),
    nameEn: z.string().trim().min(1).max(120).optional(),
  })
  .strict()

export const updateDestinationBodySchema = z
  .object({
    nameAr: z.string().trim().min(1).max(120).optional(),
    nameEn: z.string().trim().min(1).max(120).nullable().optional(),
    /**
     * Retiring a destination is `isActive: false`, never a delete: the movements
     * that already name it must keep pointing at it (the column is ON DELETE
     * RESTRICT, and a report over last year must still say where the goods went).
     */
    isActive: z.boolean().optional(),
  })
  .strict()

export const listDestinationsQuerySchema = z
  .object({
    /** `active=true` is the list a form offers; without it the admin sees all. */
    active: z.enum(['true', 'false']).optional(),
  })
  .strict()
