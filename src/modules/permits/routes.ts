/**
 * Permit routes. Reading is open to every role that can read master data;
 * building a permit is the storekeeper's own work, so the writes carry the same
 * capability as sending a dispatch (submission.create: admin and storekeeper).
 */
import type { FastifyInstance } from 'fastify'
import * as attachments from './attachments.js'
import * as controller from './controller.js'

export async function permitRoutes(app: FastifyInstance): Promise<void> {
  app.get('/permits', { config: { capability: 'masterdata.read' } }, controller.list)
  app.get('/permits/:id', { config: { capability: 'masterdata.read' } }, controller.get)
  // The printed permit: the whole إذن as a PDF the server renders, not the page.
  app.get('/permits/:id/pdf', { config: { capability: 'masterdata.read' } }, controller.pdf)
  // Paper-permit scans attached directly to a permit.
  app.get('/permits/:id/attachments', { config: { capability: 'masterdata.read' } }, attachments.listAttachments)
  app.get('/permits/:id/attachments/:attachmentId', { config: { capability: 'masterdata.read' } }, attachments.getAttachment)
  app.post('/permits/:id/attachments', { config: { capability: 'submission.create' } }, attachments.uploadAttachment)
  app.post('/permits', { config: { capability: 'submission.create' } }, controller.create)
  app.post('/permits/:id/submit', { config: { capability: 'submission.create' } }, controller.submit)
  app.post('/permits/:id/approve', { config: { capability: 'approval.decide' } }, controller.approve)
  app.post('/permits/:id/reject', { config: { capability: 'approval.decide' } }, controller.reject)
  // The note that stays with the permit. Same people who write a permit, same chamber rule.
  app.put('/permits/:id/note', { config: { capability: 'submission.create' } }, controller.setNote)
  app.post('/permits/:id/lines', { config: { capability: 'submission.create' } }, controller.addLine)

  // Correcting a permit that is still open, and removing one the ledger never saw.
  // Both are the storekeeper's own work: he is the one who reads the number off
  // the paper and types it, so he is the one who can fix it before it is decided.
  app.patch('/permits/:id', { config: { capability: 'submission.create' } }, controller.updateHeader)
  app.delete('/permits/:id', { config: { capability: 'submission.create' } }, controller.remove)

  // Undoing a whole approved permit: the admin's alone, the same capability as
  // reversing one movement, because it is the same act on every line at once.
  app.post('/permits/:id/reverse', { config: { capability: 'movement.reverse' } }, controller.reverseWhole)
  // A line the storekeeper wants off a draft. The line's stock only moves when the
  // permit is decided, so this deletes the line and never touches the ledger.
  app.delete('/permits/:id/lines/:lineId', { config: { capability: 'submission.create' } }, controller.removeLine)

  // The dispatch itself: the permit and its lines in one request, so a dispatch
  // that leaves two chambers is still one document and one decision.
  app.post('/dispatch', { config: { capability: 'submission.create' } }, controller.dispatch)

  // Several permits at once. Each is still decided as one document, with its own
  // lines and its own audit entry; one failure does not stop the others.
  app.post('/permits/bulk-approve', { config: { capability: 'approval.decide' } }, controller.bulkApprove)
  app.post('/permits/bulk-reject', { config: { capability: 'approval.decide' } }, controller.bulkReject)

  // The approval queue, read from permits rather than from the old submissions.
  app.get('/permits/queue', { config: { capability: 'approval.decide' } }, controller.queue)
}
