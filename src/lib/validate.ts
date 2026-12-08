/**
 * Turns a zod result into a value or a 422 (plan section 7.1: validation).
 *
 * Zod is used instead of Fastify's JSON schemas because the same schema gives
 * the runtime check and the TypeScript type (plan section 4.1). The cost is that
 * we have to call it ourselves, so this file is the one place that does.
 *
 * Every schema is strict: an unknown field is an error, not something to ignore.
 * Section 7.1 asks for exactly that ("unknown parameters are rejected, so a typo
 * does not silently return everything").
 */
import type { ZodTypeAny, z } from 'zod'
import { errors } from './errors.js'

export function parse<T extends ZodTypeAny>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value)

  if (!result.success) {
    throw errors.validationFailed(
      result.error.issues.map((issue) => ({
        path: issue.path.length > 0 ? issue.path.join('.') : 'body',
        message: issue.message,
      })),
    )
  }

  return result.data
}
