/**
 * Which chambers a request may touch.
 *
 * A storekeeper works in the chambers the admin assigned to them, and nowhere
 * else. A storekeeper with none sees nothing and writes nothing: the empty list
 * is a real answer, not "no filter". Admin and viewer are not narrowed here.
 */
import type { AuthContext } from '../types/fastify.js'
import { errors } from './errors.js'

/** The chambers this actor is limited to, or undefined when they are not limited. */
export function chamberScope(actor: AuthContext): string[] | undefined {
  return actor.role === 'storekeeper' ? actor.warehouseIds : undefined
}

/** True when the actor may act in this chamber. */
export function mayUseChamber(actor: AuthContext, warehouseId: string): boolean {
  if (actor.role !== 'storekeeper') return true
  return actor.warehouseIds.includes(warehouseId)
}

/** Refuses a write in a chamber the actor is not assigned to. */
export function assertChamberAllowed(actor: AuthContext, warehouseId: string): void {
  if (mayUseChamber(actor, warehouseId)) return
  // The same refusal the dispatch path already uses, so one code means one thing.
  throw errors.warehouseNotAssigned(warehouseId)
}
