/**
 * Category routes (plan section 7.6).
 *
 * The list is open to every role because a storekeeper's item search needs it;
 * the two writes are admin only.
 */
import type { FastifyInstance } from 'fastify'
import * as controller from './controller.js'

export async function categoryRoutes(app: FastifyInstance): Promise<void> {
  app.get('/categories', { config: { capability: 'masterdata.read' } }, controller.list)

  app.post('/categories', { config: { capability: 'masterdata.manage' } }, controller.create)

  app.patch('/categories/:id', { config: { capability: 'masterdata.manage' } }, controller.update)
}
