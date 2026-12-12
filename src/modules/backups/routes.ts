/**
 * Backup routes.
 *
 * `backup.read` is the admin's: a copy of the database is every row the system
 * holds, so the button that produces one and the file it produces are both the
 * owner's alone.
 */
import type { FastifyInstance } from 'fastify'
import * as controller from './controller.js'

export async function backupRoutes(app: FastifyInstance): Promise<void> {
  app.get('/backups', { config: { capability: 'backup.read' } }, controller.list)
  app.get('/backups/status', { config: { capability: 'backup.read' } }, controller.status)
  app.post('/backups', { config: { capability: 'backup.read' } }, controller.create)
  app.get('/backups/:id/download', { config: { capability: 'backup.read' } }, controller.download)
  // The restore drill: a copy is loaded into a scratch database of its own, the
  // contents are compared, and the scratch database is dropped. It never touches
  // the live database and it does not run while a copy is being written.
  app.post('/backups/check', { config: { capability: 'backup.read' } }, controller.check)
}
