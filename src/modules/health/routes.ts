/**
 * Health route (plan section 7.21). Public on the LAN, no auth: a monitor has no
 * credentials, and the body contains nothing worth hiding.
 */
import type { FastifyInstance } from 'fastify'
import * as controller from './controller.js'

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get('/health', { config: { public: true, capability: 'health.read' } }, controller.health)
}
