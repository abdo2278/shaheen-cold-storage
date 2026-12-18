/** Query schemas for the report exports. The same limits the reports use. */
import { z } from 'zod'
import { isoDateSchema } from '../../lib/dates.js'

const isoDate = isoDateSchema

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

/**
 * سجل الحركة: a range, and the same filters the ledger screen offers. The types
 * come as a comma-separated list because the screen lets him pick صادر and مرتجع
 * together, and a workbook should hold what the screen was showing.
 */
export const ledgerExportQuerySchema = z
  .object({
    /**
     * A range is optional here: the ledger screen shows the whole journal, and
     * the file he sends the accountant should be the journal, not the page. When
     * he does give a range it is capped like every other report.
     */
    from: isoDate.optional(),
    to: isoDate.optional(),
    warehouseId: z.string().uuid().optional(),
    itemId: z.string().uuid().optional(),
    storekeeperId: z.string().uuid().optional(),
    destinationId: z.string().uuid().optional(),
    expiryDate: isoDate.optional(),
    types: z
      .string()
      .transform((value) => value.split(',').map((token) => token.trim()).filter((token) => token !== ''))
      .pipe(
        z.array(
          z.enum([
            'inflow',
            'outflow',
            'return',
            'adjustment',
            'adjustmentIn',
            'adjustmentOut',
            'reversal',
            'opening',
          ]),
        ),
      )
      .optional(),
  })
  .strict()
  .refine((value) => (value.from === undefined) === (value.to === undefined), {
    message: 'give both ends of the range, or neither',
    path: ['to'],
  })
  .refine((value) => value.from === undefined || value.to === undefined || value.from <= value.to, {
    message: 'the range ends before it starts',
    path: ['to'],
  })
  .refine(
    (value) =>
      value.from === undefined ||
      value.to === undefined ||
      Date.parse(value.to) - Date.parse(value.from) <= 366 * 86_400_000,
    { message: 'A report covers at most one year', path: ['to'] },
  )

/** التقرير الإداري اليومي: one day, like the printed page. */
export const dailyManagementExportQuerySchema = z.object({ date: isoDate }).strict()
