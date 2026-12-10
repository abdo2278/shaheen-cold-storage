/** Query schemas for the report exports. The same limits the reports use. */
import { z } from 'zod'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')

export const movementExportQuerySchema = z
  .object({
    from: isoDate,
    to: isoDate,
    groupBy: z.enum(['day', 'item', 'warehouse', 'type', 'destination']).default('day'),
    warehouseId: z.string().uuid().optional(),
    itemId: z.string().uuid().optional(),
    storekeeperId: z.string().uuid().optional(),
    destinationId: z.string().uuid().optional(),
  })
  .strict()
  .refine((value) => value.from <= value.to, {
    message: 'the range ends before it starts',
    path: ['to'],
  })
  .refine((value) => Date.parse(value.to) - Date.parse(value.from) <= 366 * 86_400_000, {
    message: 'A report covers at most one year',
    path: ['to'],
  })

/**
 * A daily-sheet export is a range, always. The screen caps a range at 92 days
 * because it renders every day on the page; a workbook has no page, so a year is
 * allowed here, the same cap as every other report.
 */
export const dailyExportQuerySchema = z
  .object({
    from: isoDate,
    to: isoDate,
  })
  .strict()
  .refine((value) => value.from <= value.to, {
    message: 'the range ends before it starts',
    path: ['to'],
  })
  .refine((value) => Date.parse(value.to) - Date.parse(value.from) <= 366 * 86_400_000, {
    message: 'A report covers at most one year',
    path: ['to'],
  })

export const stockExportQuerySchema = z
  .object({
    asOf: isoDate,
    warehouseId: z.string().uuid().optional(),
    itemId: z.string().uuid().optional(),
  })
  .strict()

export const expiryExportQuerySchema = z
  .object({
    asOf: isoDate,
    warehouseId: z.string().uuid().optional(),
    band: z.enum(['expired', 'red', 'orange', 'yellow', 'green']).optional(),
  })
  .strict()

export const keeperExportQuerySchema = z
  .object({
    from: isoDate,
    to: isoDate,
  })
  .strict()
