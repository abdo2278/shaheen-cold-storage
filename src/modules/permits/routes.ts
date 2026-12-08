/**
 * Permit routes. Reading is open to every role that can read master data;
 * building a permit is the storekeeper's own work, so the writes carry the same
 * capability as sending a dispatch (submission.create: admin and storekeeper).
 */
import type { FastifyInstance } from 'fastify'
import * as controller from './controller.js'

export async function permitRoutes(app: FastifyInstance): Promise<void> {
  app.get('/permits', { config: { capability: 'masterdata.read' } }, controller.list)
  app.get('/permits/:id', { config: { capability: 'masterdata.read' } }, controller.get)
  app.post('/permits', { config: { capability: 'submission.create' } }, controller.create)
  app.post('/permits/:id/lines', { config: { capability: 'submission.create' } }, controller.addLine)
}
