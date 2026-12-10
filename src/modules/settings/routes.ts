/**
 * Settings routes (plan section 7.21 and 7.13). Admin only, read and write.
 */
import type { FastifyInstance } from 'fastify'
import * as controller from './controller.js'

export async function settingsRoutes(app: FastifyInstance): Promise<void> {
  app.get('/settings', { config: { capability: 'settings.read' } }, controller.list)

  app.patch('/settings', { config: { capability: 'settings.manage' } }, controller.update)

  // The one setting that is a file rather than a word: the mark printed in the
  // header band of every document.
  app.get('/settings/company-logo', { config: { capability: 'settings.read' } }, controller.companyLogo)
  app.post('/settings/company-logo', { config: { capability: 'settings.manage' } }, controller.uploadLogo)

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
