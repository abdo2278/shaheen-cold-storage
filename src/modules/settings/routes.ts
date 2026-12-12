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
  //
  // Reading it is every role's: the mark is on the paper a storekeeper prints and
  // in the header of his screen, so asking for settings.read left his header with
  // the app's own tile while everyone else had the company's (owner, 2026-12-12).
  // Uploading it stays the admin's.
  app.get('/settings/company-logo', { config: { capability: 'auth.self' } }, controller.companyLogo)
  app.post('/settings/company-logo', { config: { capability: 'settings.manage' } }, controller.uploadLogo)

  app.get(
    '/settings/approval-rules',
    { config: { capability: 'settings.read' } },
    controller.approvalRules,
  )

  // The reset. Admin only on the server, not by hiding the button: a storekeeper
  // or a supervisor who calls it is refused by the capability check below.
  app.get('/settings/reset', { config: { capability: 'settings.reset' } }, controller.resetScope)
  app.post('/settings/reset', { config: { capability: 'settings.reset' } }, controller.reset)

  app.put(
    '/settings/approval-rules',
    { config: { capability: 'settings.manage' } },
    controller.updateApprovalRules,
  )
}
