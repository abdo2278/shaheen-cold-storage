/**
 * The RBAC plugin (plan section 3.4, step 4; section 6.1 and 6.2).
 *
 * Every route declares the capability it needs in its config:
 *
 *     config: { capability: 'users.manage' }
 *
 * This hook looks the capability up in the permission matrix and answers 403
 * FORBIDDEN naming the missing capability, which is the body section 6.2 shows.
 * A route that forgets to declare a capability is refused rather than left open,
 * and a test walks the route table to prove none was forgotten.
 */
import fp from 'fastify-plugin'
import type { FastifyInstance } from 'fastify'
import { can, requiredRoleMessage } from '../lib/capabilities.js'
import { errors } from '../lib/errors.js'

export const rbacPlugin = fp(async (app: FastifyInstance) => {
  app.addHook('preHandler', async (request) => {
    const config = request.routeOptions.config ?? {}

    if (config.public || request.is404) return

    const auth = request.auth
    if (auth === null) {
      // The auth hook runs first and would already have thrown; this is the
      // belt-and-braces case if a route is ever registered out of order.
      throw errors.unauthenticated()
    }

    const capability = config.capability
    if (capability === undefined) {
      // Fail closed. A route with no declared capability is a bug, not a
      // decision, so it must not be reachable by whoever happens to be logged in.
      request.log.error(
        { method: request.routeOptions.method, url: request.routeOptions.url },
        'route declares no capability; refusing the request',
      )
      throw errors.forbidden('route.unconfigured', 'This route has no permission configured')
    }

    if (!can(auth.role, capability)) {
      throw errors.forbidden(capability, requiredRoleMessage(capability))
    }
  })
})
