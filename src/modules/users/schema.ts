/**
 * Request shapes for the users routes (plan section 7.5, table 38).
 */
import { z } from 'zod'
import { ROLES } from '../../lib/capabilities.js'

/**
 * The database requires lowercase usernames of 3 to 40 characters (migration
 * 010). Doing it here too means the admin sees a 422 naming the field instead of
 * a constraint violation.
 */
const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'username must be at least 3 characters')
  .max(40, 'username must be at most 40 characters')
  .regex(/^[a-z0-9._-]+$/, 'use lowercase letters, digits, dot, dash or underscore')

export const createUserBodySchema = z
  .object({
    username: usernameSchema,
    fullName: z.string().trim().min(1).max(120),
    role: z.enum(ROLES),
    warehouseIds: z.array(z.string().uuid()).max(20).default([]),
    /** Omitted: the API generates one and returns it once. */
    temporaryPassword: z.string().min(1).max(200).optional(),
  })
  .strict()

export const updateUserBodySchema = z
  .object({
    fullName: z.string().trim().min(1).max(120).optional(),
    role: z.enum(ROLES).optional(),
    isActive: z.boolean().optional(),
    warehouseIds: z.array(z.string().uuid()).max(20).optional(),
  })
  .strict()

export const resetPasswordBodySchema = z
  .object({
    temporaryPassword: z.string().min(1).max(200).optional(),
  })
  .strict()

export const deactivateBodySchema = z
  .object({
    reason: z.string().trim().min(1).max(500),
  })
  .strict()

export const listUsersQuerySchema = z
  .object({
    role: z.enum(ROLES).optional(),
    active: z.enum(['true', 'false']).optional(),
    search: z.string().trim().max(100).optional(),
    limit: z.string().optional(),
    cursor: z.string().optional(),
    /** Which page of the list, counted from 1. The screen pages at 30. */
    page: z.string().optional(),
  })
  .strict()
