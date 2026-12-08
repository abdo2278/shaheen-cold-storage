/**
 * Ledger routes (plan section 7.11).
 *
 * Every POST here locks one balance row and can answer 409 with the conflict
 * body from section 7.3. The capability comes from table 31: an admin posts
 * movements and adjustments, and a storekeeper's own path is the dispatch
 * submission, which arrives in Phase 3.
 */
import type { FastifyInstance } from 'fastify'
import * as controller from './controller.js'
import * as permit from './permit.js'

export async function movementRoutes(app: FastifyInstance): Promise<void> {
  app.get('/movements', { config: { capability: 'masterdata.read' } }, controller.list)
  app.get('/movements/:id', { config: { capability: 'masterdata.read' } }, controller.get)

  app.post('/movements/inflow', { config: { capability: 'movement.create' } }, controller.inflow)
  app.post('/movements/outflow', { config: { capability: 'movement.create' } }, controller.outflow)
  app.post('/movements/return', { config: { capability: 'movement.create' } }, controller.returned)
  app.post('/movements/adjustment', { config: { capability: 'adjustment.post' } }, controller.adjustment)

  app.post('/movements/:id/reverse', { config: { capability: 'movement.reverse' } }, controller.reverse)

  // The printable permit: rendering it is part of posting a movement, reading the
  // last rendered one is an ordinary ledger read.
  app.post('/movements/:id/permit.pdf', { config: { capability: 'movement.create' } }, permit.generate)
  app.get('/movements/:id/permit.pdf', { config: { capability: 'masterdata.read' } }, permit.download)
}
