/**
 * Chamber routes (plan section 7.8).
 *
 * GET /warehouses/:id/summary is deliberately absent: it reports batches,
 * cartons and expiry bands, and none of those tables exist until Phase 2. The
 * route arrives with the ledger rather than returning a page of zeros.
 */
import type { FastifyInstance } from 'fastify'
import * as controller from './controller.js'

export async function warehouseRoutes(app: FastifyInstance): Promise<void> {
  app.get('/warehouses', { config: { capability: 'masterdata.read' } }, controller.list)

  app.post('/warehouses', { config: { capability: 'masterdata.manage' } }, controller.create)

  app.patch('/warehouses/:id', { config: { capability: 'masterdata.manage' } }, controller.update)
}
