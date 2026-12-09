/** Query schema for the backup list. */
import { z } from 'zod'

export const listBackupsQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict()

export const backupIdParamsSchema = z.object({ id: z.string().uuid() }).strict()
