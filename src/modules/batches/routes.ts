/**
 * Batch routes (plan section 7.9).
 *
 * GET /batches/:id/drift is not here yet: it compares the stored expiry with a
 * recomputed one, and recomputing needs the shelf-life version history rules
 * that arrive with the Phase 5 reports. Everything else in the table is.
 */
import type { FastifyInstance } from 'fastify'
import * as controller from './controller.js'

export async function batchRoutes(app: FastifyInstance): Promise<void> {
  app.get('/batches', { config: { capability: 'masterdata.read' } }, controller.list)
  app.get('/batches/:id', { config: { capability: 'masterdata.read' } }, controller.get)
  app.post('/batches', { config: { capability: 'batch.create' } }, controller.create)
  // Correcting a batch received wrong: the production date (and with it the
  // expiry) or the chamber. The admin's alone, and the ledger is not touched.
  app.patch('/batches/:id', { config: { capability: 'masterdata.manage' } }, controller.correct)
  app.get('/batches/:id/movements', { config: { capability: 'masterdata.read' } }, controller.movements)
}
