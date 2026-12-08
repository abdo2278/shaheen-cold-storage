/**
 * A quantity is a decimal with at most three places (plan table 73 as corrected by
 * the owner on 2026-12-08: a carton is not always whole, and 53.9 is a real
 * quantity, not an error).
 *
 * Three places is what the database stores (numeric(12,3), migration 071), so the
 * API refuses a fourth rather than letting the database round it silently.
 */
import { z } from 'zod'

export const QUANTITY_SCALE = 1000

/** True when the value fits in three decimal places. */
export function isQuantity(value: number): boolean {
  if (!Number.isFinite(value)) return false
  return Math.abs(value * QUANTITY_SCALE - Math.round(value * QUANTITY_SCALE)) < 1e-6
}

/** A quantity field: bounded, and no finer than a thousandth of a carton. */
export function quantitySchema(min: number, max: number) {
  return z
    .number()
    .min(min)
    .max(max)
    .refine(isQuantity, { message: 'a quantity has at most three decimal places' })
}
