/**
 * Audit routes (plan section 7.21). Admin only.
 *
 * GET /audit/export.xlsx is Phase 4 (it needs exceljs and the 50,000-row cap);
 * the filterable list and the chain verification are Phase 1.
 */
import type { FastifyInstance } from 'fastify'
import * as controller from './controller.js'

export async function auditRoutes(app: FastifyInstance): Promise<void> {
  app.get('/audit', { config: { capability: 'audit.read' } }, controller.list)

  app.get('/audit/verify', { config: { capability: 'audit.read' } }, controller.verify)
}
