/**
 * Auth routes (plan section 7.4, table 37).
 *
 * Each route declares either `public: true` or the capability it needs; the RBAC
 * plugin refuses anything else. `allowDuringPasswordChange` is set only on the
 * four routes a user needs while they still hold a temporary password.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { env } from '../../config/env.js'
import * as controller from './controller.js'

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    '/auth/login',
    {
      config: {
        public: true,
        // Plan section 6.8: 5 attempts per 15 minutes per username + IP. The
        // limit counts every attempt, successful or not, because the point is to
        // stop a shared-password guessing game on the shop floor.
        rateLimit: {
          max: env.LOGIN_RATE_LIMIT_MAX,
          timeWindow: '15 minutes',
          keyGenerator: (request: FastifyRequest) => {
            const username =
              typeof request.body === 'object' && request.body !== null
                ? String((request.body as { username?: unknown }).username ?? 'unknown').toLowerCase()
                : 'unknown'
            return `login:${username}:${request.ip}`
          },
        },
      },
    },
    controller.login,
  )

  // Public because the access token has expired by definition; the refresh cookie
  // is the credential.
  app.post('/auth/refresh', { config: { public: true } }, controller.refresh)

  app.post(
    '/auth/logout',
    { config: { capability: 'auth.self', allowDuringPasswordChange: true } },
    controller.logout,
  )

  app.post(
    '/auth/logout-all',
    { config: { capability: 'auth.self', allowDuringPasswordChange: true } },
    controller.logoutAll,
  )

  app.post(
    '/auth/change-password',
    { config: { capability: 'auth.self', allowDuringPasswordChange: true } },
    controller.changePassword,
  )

  app.get('/auth/me', { config: { capability: 'auth.self' } }, controller.me)
}
