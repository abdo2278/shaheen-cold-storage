/**
 * The search box. Reading the ledger and the master data is `masterdata.read`,
 * and searching them is the same read, so it needs the same capability: the
 * service narrows a keeper to his own chambers exactly as the lists do.
 */
import type { FastifyInstance } from 'fastify'
import * as controller from './controller.js'

export async function searchRoutes(app: FastifyInstance): Promise<void> {
  app.get('/search', { config: { capability: 'masterdata.read' } }, controller.search)
}
