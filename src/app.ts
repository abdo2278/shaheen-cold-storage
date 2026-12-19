/**
 * The Fastify instance: plugins, error handler, routes (plan section 3.3).
 *
 * The order below is the request lifecycle in plan section 3.4:
 *
 *   request id  ->  auth  ->  rbac  ->  controller  ->  service  ->  response
 *
 * The hooks are registered at the root (through fastify-plugin), so they apply
 * to every route in every module, including routes added later. A module cannot
 * opt out of the auth check by registering in its own scope.
 */
import cookie from '@fastify/cookie'
import multipart from '@fastify/multipart'
import rateLimit from '@fastify/rate-limit'
import Fastify, { type FastifyInstance } from 'fastify'
import { env } from './config/env.js'
import { loggerOptions } from './config/logger.js'
import { auditPlugin } from './plugins/audit.js'
import { authPlugin } from './plugins/auth.js'
import { registerErrorMapper } from './plugins/error-mapper.js'
import { rbacPlugin } from './plugins/rbac.js'
import { genReqId, registerRequestId } from './plugins/request-id.js'
import type { RouteRecord } from './types/fastify.js'

import { auditRoutes } from './modules/audit/routes.js'
import { batchRoutes } from './modules/batches/routes.js'
import { documentRoutes } from './modules/documents/routes.js'
import { exportRoutes } from './modules/exports/routes.js'
import { backupRoutes } from './modules/backups/routes.js'
import { importRoutes } from './modules/import/routes.js'
import { inventoryRoutes } from './modules/inventory/routes.js'
import { reportRoutes } from './modules/reports/routes.js'
import { searchRoutes } from './modules/search/routes.js'
import { movementRoutes } from './modules/movements/routes.js'
import { notificationRoutes } from './modules/notifications/routes.js'
import { countRoutes } from './modules/counts/routes.js'
import { destinationRoutes } from './modules/destinations/routes.js'
import { permitRoutes } from './modules/permits/routes.js'
import { authRoutes } from './modules/auth/routes.js'
import { categoryRoutes } from './modules/categories/routes.js'
import { healthRoutes } from './modules/health/routes.js'
import { itemRoutes } from './modules/items/routes.js'
import { settingsRoutes } from './modules/settings/routes.js'
import { submissionRoutes } from './modules/submissions/routes.js'
import { userRoutes } from './modules/users/routes.js'
import { warehouseRoutes } from './modules/warehouses/routes.js'

export type BuildAppOptions = {
  /** Tests turn this off so the output is only the test results. */
  logging?: boolean
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  // Two shapes because Fastify wants an options object for `logger` and an
  // existing instance for `loggerInstance`. Tests ask for the silent one.
  //
  // exposeHeadRoutes is off so the route table is exactly the routes that are
  // written down: Fastify would otherwise add a HEAD twin for every GET, and the
  // RBAC test walks that table.
  const app: FastifyInstance = Fastify({
    genReqId,
    logger: options.logging === false ? false : loggerOptions,
    exposeHeadRoutes: false,
    /*
     * Caddy terminates HTTPS and forwards to this process over the loopback
     * address (plan section 3.8), so the connection the request arrives on says
     * "http from 127.0.0.1" about every request. Two things are decided from
     * that connection and both were wrong without this line:
     *
     *   - the refresh cookie is marked Secure only when request.protocol is
     *     https (auth/controller.ts), so behind Caddy it never was;
     *   - the rate limiter counts per client address, so the whole shop floor
     *     shared Caddy's bucket.
     *
     * "loopback" trusts X-Forwarded-* only from the proxy on this machine. A
     * header arriving from anywhere else is ignored, so a caller cannot choose
     * its own address and with it its own rate limit.
     */
    trustProxy: 'loopback',
  })

  // Registered first so a failure inside any later plugin still gets the one
  // error envelope.
  registerErrorMapper(app)

  // Record every route with its declared permission as it is added. The RBAC
  // test walks this list, which is what makes "every new route declares a role
  // and has a 403 test" (plan section 14.6) something the suite can check.
  const routeRecords: RouteRecord[] = []
  app.decorate('routeRecords', routeRecords)
  app.addHook('onRoute', (route) => {
    const config = (route.config ?? {}) as { public?: boolean; capability?: string }
    const methods = Array.isArray(route.method) ? route.method : [route.method]

    for (const method of methods) {
      routeRecords.push({
        method,
        url: route.url,
        public: config.public === true,
        capability: config.capability,
      })
    }
  })

  await app.register(cookie)

  // Permit scans arrive as one multipart file. The limit here is the outer bound;
  // the handler checks the mime type and the real size again.
  await app.register(multipart, { limits: { fileSize: 10 * 1024 * 1024, files: 1 } })
  // Rate limits are per route (plan section 6.8 names different limits for login,
  // sync, exports and PDFs), so the global limit is off.
  await app.register(rateLimit, { global: false })

  registerRequestId(app)

  // Baseline security headers for defense-in-depth even when accessed directly
  // without Caddy in front.
  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('x-content-type-options', 'nosniff')
    reply.header('x-frame-options', 'DENY')
    reply.header('referrer-policy', 'strict-origin-when-cross-origin')
    reply.header('permissions-policy', 'camera=(self), microphone=(), geolocation=()')
    return payload
  })

  await app.register(authPlugin)
  await app.register(rbacPlugin)
  await app.register(auditPlugin)

  // Everything the phone calls lives under /api/v1 (plan section 7.1). A
  // breaking change becomes /api/v2 and both run for one phase.
  await app.register(
    async (api) => {
      await api.register(authRoutes)
      await api.register(userRoutes)
      await api.register(categoryRoutes)
      await api.register(destinationRoutes)
      await api.register(itemRoutes)
      await api.register(warehouseRoutes)
      await api.register(batchRoutes)
      await api.register(reportRoutes)
      await api.register(documentRoutes)
      await api.register(exportRoutes)
      await api.register(searchRoutes)
      await api.register(backupRoutes)
      await api.register(importRoutes)
      await api.register(movementRoutes)
      await api.register(permitRoutes)
      await api.register(inventoryRoutes)
      await api.register(submissionRoutes)
      await api.register(notificationRoutes)
      await api.register(countRoutes)
      await api.register(settingsRoutes)
      await api.register(auditRoutes)
    },
    { prefix: '/api/v1' },
  )

  // /health sits at the root because that is the URL the monitor and Caddy check
  // (plan section 3.8 and appendix D: curl https://192.168.1.50/health).
  await app.register(healthRoutes)

  app.log.info({ env: env.NODE_ENV }, 'app built')

  return app
}
