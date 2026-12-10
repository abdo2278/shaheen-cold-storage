/**
 * Item routes (plan section 7.6).
 *
 * GET /items/:id/drift is not registered in Phase 1: it lists batches whose
 * stored expiry no longer matches the current shelf life, and there are no
 * batches until Phase 2. It arrives with them, together with the recompute
 * endpoints in section 7.7.
 */
import type { FastifyInstance } from 'fastify'
import * as controller from './controller.js'

export async function itemRoutes(app: FastifyInstance): Promise<void> {
  app.get('/items', { config: { capability: 'masterdata.read' } }, controller.list)

  app.post('/items', { config: { capability: 'masterdata.manage' } }, controller.create)

  app.get('/items/:id', { config: { capability: 'masterdata.read' } }, controller.get)

  app.patch('/items/:id', { config: { capability: 'masterdata.manage' } }, controller.update)

  // Everything about one item on one page: chambers, batches, movements. The
  // same read a keeper is allowed on the items list, scoped to his chambers
  // inside the query.
  app.get('/items/:id/detail', { config: { capability: 'masterdata.read' } }, controller.detail)

  app.get('/items/:id/shelf-life', { config: { capability: 'masterdata.read' } }, controller.shelfLife)

  app.post(
    '/items/:id/shelf-life',
    { config: { capability: 'masterdata.manage' } },
    controller.addShelfLife,
  )
}
