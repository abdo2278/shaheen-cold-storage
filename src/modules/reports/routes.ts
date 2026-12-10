/**
 * Reports and KPIs (plan sections 7.17 and table 49). Reads only.
 */
import type { FastifyInstance } from 'fastify'
import * as controller from './controller.js'

export async function reportRoutes(app: FastifyInstance): Promise<void> {
  app.get('/dashboards/kpis', { config: { capability: 'masterdata.read' } }, controller.kpis)
  app.get('/reports/movements', { config: { capability: 'masterdata.read' } }, controller.movements)
  app.get('/reports/dispatch-daily', { config: { capability: 'masterdata.read' } }, controller.dispatchDaily)
  app.get('/reports/stock', { config: { capability: 'masterdata.read' } }, controller.stock)
  app.get('/reports/storekeeper/:id', { config: { capability: 'audit.read' } }, controller.storekeeper)
  app.get('/reports/expiry', { config: { capability: 'masterdata.read' } }, controller.expiry)
  app.get('/reports/slow-stock', { config: { capability: 'masterdata.read' } }, controller.slowMoving)
  app.get('/reports/reconciliation', { config: { capability: 'audit.read' } }, controller.reconciliation)
  app.get('/reports/permit-gaps', { config: { capability: 'audit.read' } }, controller.permitGaps)
}
