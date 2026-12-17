/**
 * Auth controllers (plan section 3.3: a controller translates HTTP to a service
 * call and back; it contains no rules).
 *
 * The one HTTP detail that lives here is the refresh cookie, because a cookie is
 * an HTTP thing. Everything about tokens, lockout and rotation is in service.ts.
 */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { env } from '../../config/env.js'
import { parse } from '../../lib/validate.js'
import { deviceIdOf } from '../../plugins/auth.js'
import { changePasswordBodySchema, loginBodySchema, sessionParamsSchema, unlockBodySchema } from './schema.js'
import * as service from './service.js'

/**
 * The refresh token lives in an httpOnly cookie scoped to /api/v1/auth (plan
 * section 4.7), so JavaScript in a report screen cannot read it, and the browser
 * only sends it to the auth routes.
 */
export const REFRESH_COOKIE = 'shaheen_refresh'
const REFRESH_COOKIE_PATH = '/api/v1/auth'

function contextOf(request: FastifyRequest): service.RequestContext {
  const agent = request.headers['user-agent']
  return {
    requestId: request.id,
    deviceId: deviceIdOf(request),
    // Trimmed: a header is client input, and the column does not need a novel.
    userAgent: typeof agent === 'string' && agent !== '' ? agent.slice(0, 200) : null,
  }
}

function setRefreshCookie(reply: FastifyReply, token: string, expiresAt: Date): void {
  // A Secure cookie is silently dropped over plain http. The office runs the
  // server on its own machine over http, so the refresh cookie never came back,
  // and every reload (switching language, for one) asked for a sign-in again
  // (owner, 2026-12-14). Secure now follows the request it is answering: kept
  // on https, dropped on http so the session can survive a reload there.
  const secure = env.cookieSecure && reply.request.protocol === 'https'
  reply.setCookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: 'strict',
    path: REFRESH_COOKIE_PATH,
    expires: expiresAt,
  })
}

function clearRefreshCookie(reply: FastifyReply): void {
  reply.clearCookie(REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH })
}

export async function login(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(loginBodySchema, request.body)
  const result = await service.login(body, contextOf(request))

  setRefreshCookie(reply, result.refreshToken, result.refreshExpiresAt)

  // The refresh token is deliberately not in the body: it is the cookie's job.
  return reply.status(200).send({
    accessToken: result.accessToken,
    expiresIn: result.expiresIn,
    user: result.user,
    mustChangePassword: result.mustChangePassword,
  })
}

export async function refresh(request: FastifyRequest, reply: FastifyReply) {
  const presented = request.cookies[REFRESH_COOKIE]
  const result = await service.refresh(presented, contextOf(request))

  setRefreshCookie(reply, result.refreshToken, result.refreshExpiresAt)

  return reply.status(200).send({
    accessToken: result.accessToken,
    expiresIn: result.expiresIn,
  })
}

export async function logout(request: FastifyRequest, reply: FastifyReply) {
  await service.logout(request.cookies[REFRESH_COOKIE], contextOf(request))
  clearRefreshCookie(reply)
  return reply.status(204).send()
}

export async function logoutAll(request: FastifyRequest, reply: FastifyReply) {
  await service.logoutAll(request.auth!.userId, contextOf(request))
  clearRefreshCookie(reply)
  return reply.status(204).send()
}

export async function changePassword(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(changePasswordBodySchema, request.body)
  const session = await service.changePassword(request.auth!.userId, body, contextOf(request))

  // The other sessions were ended; this one continues on a fresh token and cookie.
  setRefreshCookie(reply, session.refreshToken, session.refreshExpiresAt)
  return reply.status(200).send({ accessToken: session.accessToken, expiresIn: session.expiresIn })
}

export async function unlock(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(unlockBodySchema, request.body)
  await service.confirmPassword(request.auth!.userId, body.password)
  return reply.status(204).send()
}

export async function me(request: FastifyRequest, reply: FastifyReply) {
  const result = await service.me(request.auth!.userId)
  return reply.status(200).send(result)
}

/** Where this account is signed in: the caller's own sessions, and nothing else. */
export async function listSessions(request: FastifyRequest, reply: FastifyReply) {
  const auth = request.auth
  if (auth === null) throw new Error('listSessions reached without an auth context')
  return reply.status(200).send({ sessions: await service.listSessions(auth) })
}

/** End one of them. Revoking the session you are on ends this one too. */
export async function revokeSession(request: FastifyRequest, reply: FastifyReply) {
  const auth = request.auth
  if (auth === null) throw new Error('revokeSession reached without an auth context')
  const params = parse(sessionParamsSchema, request.params)
  const result = await service.revokeSession(auth, params.id, contextOf(request))
  if (result.current) clearRefreshCookie(reply)
  return reply.status(200).send(result)
}
