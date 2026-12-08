/**
 * Chamber routes (plan section 7.8).
 *
 * The chamber detail is two reads: what the chamber holds now, item by item with
 * the expiry band each quantity falls in, and the movements that touched it. The
 * chamber itself is always the first row of the answer, so a chamber with no
 * stock is a chamber with an empty list, never a missing chamber.
 */
import type { FastifyInstance } from 'fastify'
import * as controller from './controller.js'

export async function warehouseRoutes(app: FastifyInstance): Promise<void> {
  app.get('/warehouses', { config: { capability: 'masterdata.read' } }, controller.list)

  app.post('/warehouses', { config: { capability: 'masterdata.manage' } }, controller.create)

  app.patch('/warehouses/:id', { config: { capability: 'masterdata.manage' } }, controller.update)

  app.get('/warehouses/:id/contents', { config: { capability: 'masterdata.read' } }, controller.contents)

  app.get('/warehouses/:id/movements', { config: { capability: 'masterdata.read' } }, controller.movements)
}
