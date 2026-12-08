/**
 * Submission routes (plan section 7.12).
 *
 * The storekeeper's path: POST /submissions is theirs (the phone queue drains
 * into it), and so is cancelling their own pending record. Approving and
 * rejecting are the admin's, one at a time; bulk approval is Phase 4.
 *
 * GET uses the same capability as POST because table 31 has no separate read
 * permission for submissions, and the service narrows a storekeeper to their own
 * rows. Resolve-submission (the admin's conflict path) is Phase 4.
 */
import type { FastifyInstance } from 'fastify'
import * as attachments from './attachments.js'
import * as controller from './controller.js'

export async function submissionRoutes(app: FastifyInstance): Promise<void> {
  app.post('/submissions', { config: { capability: 'submission.create' } }, controller.create)
  app.get('/submissions', { config: { capability: 'submission.create' } }, controller.list)
  app.get('/submissions/:id', { config: { capability: 'submission.create' } }, controller.get)

  app.post('/submissions/:id/approve', { config: { capability: 'approval.decide' } }, controller.approve)
  app.post('/submissions/:id/reject', { config: { capability: 'approval.decide' } }, controller.reject)
  app.post('/submissions/:id/cancel', { config: { capability: 'submission.create' } }, controller.cancel)

  // The paper permit, photographed. Same capability as creating the dispatch:
  // whoever recorded it is the one holding the paper.
  app.post('/submissions/:id/attachments', { config: { capability: 'submission.create' } }, attachments.uploadAttachment)
}
