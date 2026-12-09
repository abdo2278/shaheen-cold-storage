/**
 * Notification routes (plan section 8).
 *
 * Both sit behind masterdata.read: every role may see the bell, and a storekeeper
 * sees only their own chambers because the service narrows the queries.
 */
import type { FastifyInstance } from 'fastify'
import * as controller from './controller.js'

export async function notificationRoutes(app: FastifyInstance): Promise<void> {
  app.get('/notifications', { config: { capability: 'masterdata.read' } }, controller.list)
  app.post('/notifications/dismiss', { config: { capability: 'masterdata.read' } }, controller.dismiss)
}
