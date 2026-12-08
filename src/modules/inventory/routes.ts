/**
 * Inventory routes (plan section 7.10). Every one of them is a read.
 */
import type { FastifyInstance } from 'fastify'
import * as controller from './controller.js'

export async function inventoryRoutes(app: FastifyInstance): Promise<void> {
  app.get('/inventory/stock', { config: { capability: 'masterdata.read' } }, controller.stock)
  app.get('/inventory/fefo', { config: { capability: 'masterdata.read' } }, controller.fefo)
  app.get('/inventory/expiry', { config: { capability: 'masterdata.read' } }, controller.expiry)
  app.get('/inventory/summary', { config: { capability: 'masterdata.read' } }, controller.summary)
  app.get('/inventory/snapshot', { config: { capability: 'masterdata.read' } }, controller.snapshot)
}
