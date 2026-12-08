/** Document query schemas (plan section 4.11, Phase 5). */
import { z } from 'zod'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')

export const dailyQuerySchema = z.object({ date: isoDate }).strict()
export const asOfQuerySchema = z.object({ asOf: isoDate }).strict()
export const dispatchNoteQuerySchema = z.object({ movementId: z.string().uuid() }).strict()
export const listQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(200).default(50) }).strict()
