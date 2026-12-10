/**
 * Destination routes (plan section 7.6).
 *
 * The list is open to every role: the dispatch screen offers it, and a
 * storekeeper cannot record where the goods went without it. The two writes are
 * `destination.manage`, which the permission matrix (table 31) already gives to
 * the admin alone.
 */
import type { FastifyInstance } from 'fastify'
import * as controller from './controller.js'

export async function destinationRoutes(app: FastifyInstance): Promise<void> {
  app.get('/destinations', { config: { capability: 'masterdata.read' } }, controller.list)

  app.post('/destinations', { config: { capability: 'destination.manage' } }, controller.create)

  app.patch('/destinations/:id', { config: { capability: 'destination.manage' } }, controller.update)
}
