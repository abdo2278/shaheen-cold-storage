/**
 * Users routes (plan section 7.5, table 38). Admin only, every one of them.
 */
import type { FastifyInstance } from 'fastify'
import * as controller from './controller.js'

export async function userRoutes(app: FastifyInstance): Promise<void> {
  app.get('/users', { config: { capability: 'users.read' } }, controller.list)

  app.post('/users', { config: { capability: 'users.manage' } }, controller.create)

  app.get('/users/:id', { config: { capability: 'users.read' } }, controller.get)

  app.patch('/users/:id', { config: { capability: 'users.manage' } }, controller.update)

  app.post(
    '/users/:id/reset-password',
    { config: { capability: 'users.manage' } },
    controller.resetPassword,
  )

  // Separate capability because the matrix has its own row for it (plan table
  // 31): deactivation is the one user action that ends someone's access.
  app.post(
    '/users/:id/deactivate',
    { config: { capability: 'users.deactivate' } },
    controller.deactivate,
  )

  app.post(
    '/users/:id/reactivate',
    { config: { capability: 'users.deactivate' } },
    controller.reactivate,
  )

  app.get('/users/:id/activity', { config: { capability: 'users.read' } }, controller.activity)
}
