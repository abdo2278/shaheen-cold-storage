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
import * as service from './service.js'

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
          // preHandler, not the default onRequest, so the lock check below runs
          // first: a locked account is answered with 423 and never counts here.
          hook: 'preHandler',
          keyGenerator: (request: FastifyRequest) => {
            const username =
              typeof request.body === 'object' && request.body !== null
                ? String((request.body as { username?: unknown }).username ?? 'unknown').toLowerCase()
                : 'unknown'
            return `login:${username}:${request.ip}`
          },
        },
      },
      preHandler: async (request: FastifyRequest) => {
        const username =
          typeof request.body === 'object' && request.body !== null
            ? String((request.body as { username?: unknown }).username ?? '').toLowerCase()
            : ''
        if (username !== '') await service.assertNotLocked(username)
      },
    },
    controller.login,
  )

  // Public because the access token has expired by definition; the refresh cookie
  // is the credential. It carries a limit of its own because it is the one public
  // route that takes a long-lived credential: without one, an attacker could try
  // tokens as fast as the connection allows.
  app.post(
    '/auth/refresh',
    {
      config: {
        public: true,
        rateLimit: {
          max: env.REFRESH_RATE_LIMIT_MAX,
          timeWindow: '15 minutes',
          keyGenerator: (request: FastifyRequest) => `refresh:${request.ip}`,
        },
      },
    },
    controller.refresh,
  )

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
    {
      config: {
        capability: 'auth.self',
        allowDuringPasswordChange: true,
        // This route takes the current password, so it is a guessing surface for
        // whoever holds a stolen token. The per-account lockout does not cover it.
        rateLimit: {
          max: env.CHANGE_PASSWORD_RATE_LIMIT_MAX,
          timeWindow: '15 minutes',
          keyGenerator: (request: FastifyRequest) => `change-password:${request.ip}`,
        },
      },
    },
    controller.changePassword,
  )

  // The idle lock asks for the password again. It is a guessing surface for whoever
  // finds a signed-in screen, so it carries the same limit as the password change.
  app.post(
    '/auth/unlock',
    {
      config: {
        capability: 'auth.self',
        rateLimit: {
          max: env.CHANGE_PASSWORD_RATE_LIMIT_MAX,
          timeWindow: '15 minutes',
          keyGenerator: (request: FastifyRequest) => `unlock:${request.ip}`,
        },
      },
    },
    controller.unlock,
  )

  // The sessions screen: where this account is signed in, and the way to end one
  // of them. Own sessions only; the capability is the same one /auth/me uses.
  app.get('/auth/sessions', { config: { capability: 'auth.self' } }, controller.listSessions)
  app.post('/auth/sessions/:id/revoke', { config: { capability: 'auth.self' } }, controller.revokeSession)

  app.get('/auth/me', { config: { capability: 'auth.self' } }, controller.me)
}
