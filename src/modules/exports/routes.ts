/**
 * Report exports (Excel).
 *
 * Reading a report is `masterdata.read`, so exporting one is too: a storekeeper
 * exports the same rows he is allowed to see, and the scope passed into the
 * report functions narrows his workbook exactly as it narrows his screen.
 * A keeper's own activity report is `audit.read`, like the report itself.
 */
import type { FastifyInstance } from 'fastify'
import * as controller from './controller.js'

export async function exportRoutes(app: FastifyInstance): Promise<void> {
  app.get('/exports/movements.xlsx', { config: { capability: 'masterdata.read' } }, controller.movements)
  app.get('/exports/dispatch-daily.xlsx', { config: { capability: 'masterdata.read' } }, controller.dispatchDaily)
  app.get('/exports/stock.xlsx', { config: { capability: 'masterdata.read' } }, controller.stock)
  app.get('/exports/expiry.xlsx', { config: { capability: 'masterdata.read' } }, controller.expiry)
  app.get('/exports/storekeeper/:id.xlsx', { config: { capability: 'audit.read' } }, controller.storekeeper)
  app.get('/exports/ledger.xlsx', { config: { capability: 'masterdata.read' } }, controller.ledger)
  app.get(
    '/exports/daily-management.xlsx',
    { config: { capability: 'masterdata.read' } },
    controller.dailyManagement,
  )
}
