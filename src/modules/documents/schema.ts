/** Document query schemas (plan section 4.11, Phase 5). */
import { z } from 'zod'
import { isoDateSchema } from '../../lib/dates.js'

const isoDate = isoDateSchema

/** Arabic unless asked for English: the same page, the direction turned. */
const printLanguage = z.enum(['ar', 'en']).optional()

export const dailyQuerySchema = z.object({ date: isoDate, lang: printLanguage }).strict()
export const asOfQuerySchema = z.object({ asOf: isoDate, lang: printLanguage }).strict()
export const dispatchNoteQuerySchema = z
  .object({ movementId: z.string().uuid(), lang: printLanguage })
  .strict()
export const inboundNoteQuerySchema = dispatchNoteQuerySchema
/** المطابقة: one day's reconciliation. */
export const reconciliationQuerySchema = z.object({ date: isoDate, lang: printLanguage }).strict()
/** الأعمار: the waiting permits, older than this many hours. */
export const agingQuerySchema = z
  .object({
    olderThanHours: z.coerce.number().int().min(1).max(720).default(24),
    lang: printLanguage,
  })
  .strict()
/** الملخص: the stock report's summary section, for a period. */
export const stockSummaryQuerySchema = z
  .object({ from: isoDate, to: isoDate, lang: printLanguage })
  .strict()
/** الحركات اليدوية: one page of the ledger, with the screen's filters. */
export const ledgerQuerySchema = z
  .object({
    itemId: z.string().uuid().optional(),
    expiryDate: isoDate.optional(),
    types: z.string().max(200).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(200).default(30),
    lang: printLanguage,
  })
  .strict()
/** الأصناف الراكدة: read as of a day. */
export const slowStockQuerySchema = z
  .object({ asOf: isoDate, warehouseId: z.string().uuid().optional(), lang: printLanguage })
  .strict()
/** تقرير أمين المخزن: one storekeeper and a period. */
export const storekeeperReportQuerySchema = z
  .object({ userId: z.string().uuid(), from: isoDate, to: isoDate, lang: printLanguage })
  .strict()
/** تقرير الحركات: a period, and how the screen grouped it. */
export const movementsReportQuerySchema = z
  .object({
    from: isoDate,
    to: isoDate,
    groupBy: z.enum(['day', 'item', 'warehouse', 'type', 'destination']),
    warehouseId: z.string().uuid().optional(),
    itemId: z.string().uuid().optional(),
    storekeeperId: z.string().uuid().optional(),
    destinationId: z.string().uuid().optional(),
    lang: printLanguage,
  })
  .strict()
/** The blind count sheet is asked for by chamber, not by count: it prints before one is open. */
export const countSheetQuerySchema = z.object({ warehouseId: z.string().uuid(), lang: printLanguage }).strict()
export const listQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(200).default(50) }).strict()

/** The public page a printed sheet's code opens. */
export const verifyParamsSchema = z
  .object({
    kind: z.string().min(1).max(40),
    ref: z.string().min(1).max(80),
    token: z.string().min(1).max(64),
  })
  .strict()
export const verifyQuerySchema = z.object({ lang: printLanguage }).strict()
