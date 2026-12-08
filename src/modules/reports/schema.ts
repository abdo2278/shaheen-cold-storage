/** Report query schemas (plan section 7.17, table 50). */
import { z } from 'zod'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')

export const kpiQuerySchema = z
  .object({
    from: isoDate,
    to: isoDate,
  })
  .strict()

export const permitGapQuerySchema = z
  .object({
    warehouseId: z.string().uuid(),
    year: z.coerce.number().int().min(2000).max(2100),
  })
  .strict()

export const movementReportQuerySchema = z
  .object({
    from: isoDate,
    to: isoDate,
    groupBy: z.enum(['day', 'item', 'warehouse', 'type']).default('day'),
    warehouseId: z.string().uuid().optional(),
    itemId: z.string().uuid().optional(),
    storekeeperId: z.string().uuid().optional(),
    destinationId: z.string().uuid().optional(),
  })
  .strict()
  .refine((value) => Date.parse(value.to) - Date.parse(value.from) <= 366 * 86_400_000, {
    message: 'A report covers at most one year',
    path: ['to'],
  })

export const stockAsOfQuerySchema = z
  .object({
    asOf: isoDate,
    warehouseId: z.string().uuid().optional(),
    itemId: z.string().uuid().optional(),
  })
  .strict()

export const storekeeperReportQuerySchema = z
  .object({
    from: isoDate,
    to: isoDate,
  })
  .strict()

export const dispatchDailyQuerySchema = z
  .object({
    date: isoDate,
  })
  .strict()

export const expiryReportQuerySchema = z
  .object({
    asOf: isoDate,
    warehouseId: z.string().uuid().optional(),
    band: z.enum(['red', 'orange', 'yellow', 'green']).optional(),
  })
  .strict()

export const reconciliationQuerySchema = z
  .object({
    date: isoDate,
    warehouseId: z.string().uuid().optional(),
  })
  .strict()
