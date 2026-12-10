/** Query shape for the search box. */
import { z } from 'zod'

/**
 * The box asks for a few rows per group as he types, so the cap is small: a
 * search that answers with two hundred rows is a search he has to read.
 */
export const searchQuerySchema = z
  .object({
    q: z.string().trim().min(1, 'type something to search for').max(60),
    limit: z.coerce.number().int().min(1).max(10).default(5),
  })
  .strict()
