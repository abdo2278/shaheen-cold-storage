/** Report query schemas (plan section 7.17, table 50). */
import { z } from 'zod'
import { isoDateSchema } from '../../lib/dates.js'

const isoDate = isoDateSchema

/**
 * A period is two dates in the order a person reads them, and no longer than a
 * year. An inverted range used to be accepted and answered with an empty report:
 * a sheet that says "nothing moved" about a period nobody could have read.
 */
const ordered = (value: { from: string; to: string }) => value.from <= value.to

export const kpiQuerySchema = z
  .object({
    from: isoDate,
    to: isoDate,
  })
  .strict()
  .refine(ordered, { message: 'the range ends before it starts', path: ['to'] })
  .refine((value) => Date.parse(value.to) - Date.parse(value.from) <= 366 * 86_400_000, {
    message: 'A report covers at most one year',
    path: ['to'],
  })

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
    groupBy: z.enum(['day', 'item', 'warehouse', 'type', 'destination']).default('day'),
    warehouseId: z.string().uuid().optional(),
    itemId: z.string().uuid().optional(),
    storekeeperId: z.string().uuid().optional(),
    destinationId: z.string().uuid().optional(),
  })
  .strict()
  .refine(ordered, { message: 'the range ends before it starts', path: ['to'] })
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
  .refine(ordered, { message: 'the range ends before it starts', path: ['to'] })
  .refine((value) => Date.parse(value.to) - Date.parse(value.from) <= 366 * 86_400_000, {
    message: 'A report covers at most one year',
    path: ['to'],
  })

/**
 * The owner's daily sheet is read either for one day or for a range of days.
 * A range is capped at three months: past that it is an export, not a sheet.
 */
export const dispatchDailyQuerySchema = z
  .object({
    date: isoDate.optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
  })
  .strict()
  .refine((value) => value.date !== undefined || (value.from !== undefined && value.to !== undefined), {
    message: 'give a date, or a from and a to',
  })
  .refine((value) => value.from === undefined || value.to === undefined || value.from <= value.to, {
    message: 'the range ends before it starts',
  })
  .refine(
    (value) =>
      value.from === undefined ||
      value.to === undefined ||
      (Date.parse(value.to) - Date.parse(value.from)) / 86_400_000 <= 92,
    { message: 'a range is at most 92 days' },
  )

export const expiryReportQuerySchema = z
  .object({
    asOf: isoDate,
    warehouseId: z.string().uuid().optional(),
    band: z.enum(['expired', 'red', 'orange', 'yellow', 'green']).optional(),
  })
  .strict()

export const reconciliationQuerySchema = z
  .object({
    date: isoDate,
    warehouseId: z.string().uuid().optional(),
  })
  .strict()

/** الأصناف الراكدة: read as of one day, optionally for one chamber. */
export const slowMovingQuerySchema = z
  .object({
    asOf: isoDate,
    warehouseId: z.string().uuid().optional(),
  })
  .strict()
