/**
 * Settings routes (plan section 7.21 and 7.13). Admin only, read and write.
 */
import type { FastifyInstance } from 'fastify'
import * as controller from './controller.js'

export async function settingsRoutes(app: FastifyInstance): Promise<void> {
  app.get('/settings', { config: { capability: 'settings.read' } }, controller.list)

  app.patch('/settings', { config: { capability: 'settings.manage' } }, controller.update)

  app.get(
    '/settings/approval-rules',
    { config: { capability: 'settings.read' } },
    controller.approvalRules,
  )

  app.put(
    '/settings/approval-rules',
    { config: { capability: 'settings.manage' } },
    controller.updateApprovalRules,
  )
}
