import { z } from 'zod'

/** A dismissal names the notification by the key the list returned. */
export const dismissSchema = z.object({
  key: z.string().trim().min(1).max(200),
})
