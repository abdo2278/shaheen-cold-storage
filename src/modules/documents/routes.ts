/** Document routes (plan section 4.11). */
import type { FastifyInstance } from 'fastify'
import * as controller from './controller.js'

export async function documentRoutes(app: FastifyInstance): Promise<void> {
  app.get('/documents/daily-report.pdf', { config: { capability: 'masterdata.read' } }, controller.daily)
  app.get('/documents/stock-report.pdf', { config: { capability: 'masterdata.read' } }, controller.stock)
  app.get('/documents/expiry-report.pdf', { config: { capability: 'masterdata.read' } }, controller.expiry)
  app.get('/documents/dispatch-note.pdf', { config: { capability: 'masterdata.read' } }, controller.dispatchNote)
  app.get('/documents', { config: { capability: 'audit.read' } }, controller.list)
  app.get('/documents/wording', { config: { capability: 'masterdata.read' } }, controller.wording)
}
