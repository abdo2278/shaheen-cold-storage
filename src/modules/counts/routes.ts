/**
 * Routes for الجرد الفعلي.
 *
 * Reading a count is `masterdata.read`, the same as every other list. Opening,
 * counting, refreshing and closing are `count.post`, which the matrix gives the
 * admin: a count settles the ledger, so it is the admin's action.
 */
import type { FastifyInstance } from 'fastify'
import * as controller from './controller.js'

export async function countRoutes(app: FastifyInstance): Promise<void> {
  app.get('/counts', { config: { capability: 'masterdata.read' } }, controller.list)
  // Before `/counts/:id`, or "sheet" would be read as a count id.
  app.get('/counts/sheet', { config: { capability: 'masterdata.read' } }, controller.sheet)
  app.get('/counts/:id', { config: { capability: 'masterdata.read' } }, controller.get)
  app.post('/counts', { config: { capability: 'count.post' } }, controller.open)
  app.patch('/counts/:id/lines/:batchId', { config: { capability: 'count.post' } }, controller.setCounted)
  app.post('/counts/:id/refresh', { config: { capability: 'count.post' } }, controller.refresh)
  app.post('/counts/:id/close', { config: { capability: 'count.post' } }, controller.close)
  app.delete('/counts/:id', { config: { capability: 'count.post' } }, controller.cancel)
}
