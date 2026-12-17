/**
 * Request bodies for the auth routes (plan section 7.4).
 */
import { z } from 'zod'

export const loginBodySchema = z
  .object({
    username: z.string().min(1).max(40),
    password: z.string().min(1).max(200),
  })
  .strict()

export type LoginBody = z.infer<typeof loginBodySchema>

export const changePasswordBodySchema = z
  .object({
    currentPassword: z.string().min(1).max(200),
    newPassword: z.string().min(1).max(200),
  })
  .strict()

export const unlockBodySchema = z.object({ password: z.string().min(1).max(200) }).strict()

/** A session is a token family, so its id is that family's uuid. */
export const sessionParamsSchema = z.object({ id: z.string().uuid() }).strict()

export type ChangePasswordBody = z.infer<typeof changePasswordBodySchema>
