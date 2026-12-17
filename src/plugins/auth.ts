/**
 * The auth plugin (plan section 3.4, step 3; section 6.4 and 6.5).
 *
 * For every request that is not marked public it:
 *   1. reads the Bearer token and verifies the signature and expiry;
 *   2. loads the user from the database;
 *   3. rejects the request if the user is missing, deactivated, or if the token
 *      was issued before the last password change / role change / forced logout
 *      (the epoch check);
 *   4. rejects everything except the password-change routes while the account
 *      still carries its temporary password.
 *
 * Step 2 costs one indexed primary-key read per request. Plan section 3.4 asks
 * for exactly that ("loads the user, and rejects inactive users before any
 * handler runs"), and it is what makes deactivation take effect immediately
 * instead of waiting for the access token to expire.
 */
import fp from 'fastify-plugin'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { errors } from '../lib/errors.js'
import { verifyAccessToken } from '../lib/tokens.js'
import { queryOne } from '../db/pool.js'
import type { AuthContext } from '../types/fastify.js'
import type { Role } from '../lib/capabilities.js'

type UserRow = {
  id: string
  username: string
  full_name: string
  role: Role
  token_epoch: number
  must_change_password: boolean
  is_active: boolean
  warehouse_ids: string[]
}

export async function loadAuthUser(userId: string): Promise<UserRow | undefined> {
  return queryOne<UserRow>(
    `SELECT u.id,
            u.username,
            u.full_name,
            u.role,
            u.token_epoch,
            u.must_change_password,
            u.is_active,
            COALESCE(array_agg(uw.warehouse_id) FILTER (WHERE uw.warehouse_id IS NOT NULL), '{}') AS warehouse_ids
       FROM users u
       LEFT JOIN user_warehouses uw ON uw.user_id = u.id
      WHERE u.id = $1
      GROUP BY u.id`,
    [userId],
  )
}

function readBearerToken(request: FastifyRequest): string | null {
  const header = request.headers.authorization
  if (typeof header !== 'string') return null
  if (!header.startsWith('Bearer ')) return null
  const token = header.slice('Bearer '.length).trim()
  return token.length > 0 ? token : null
}

export function deviceIdOf(request: FastifyRequest): string | null {
  const header = request.headers['x-device-id']
  return typeof header === 'string' && header.length > 0 ? header.slice(0, 100) : null
}

async function authenticate(request: FastifyRequest): Promise<void> {
  const config = request.routeOptions.config ?? {}

  // A URL with no route has no permission to check. Letting it through here
  // means an unknown path answers 404 instead of 401, which is the honest
  // answer and the one the error catalogue promises.
  if (config.public || request.is404) {
    request.auth = null
    return
  }

  const token = readBearerToken(request)
  if (token === null) {
    throw errors.unauthenticated('An access token is required')
  }

  const claims = await verifyAccessToken(token)
  if (claims === null) {
    throw errors.unauthenticated('The access token is invalid or has expired')
  }

  const user = await loadAuthUser(claims.sub)
  if (user === undefined || !user.is_active) {
    // A deactivated user's token stops working on the next request, not after
    // 15 minutes.
    throw errors.unauthenticated('This account is not active')
  }

  if (claims.epoch !== user.token_epoch) {
    // The password changed, the role changed, or an admin forced a logout.
    throw errors.unauthenticated('This session has ended, please log in again')
  }

  const context: AuthContext = {
    userId: user.id,
    username: user.username,
    fullName: user.full_name,
    role: user.role,
    tokenEpoch: user.token_epoch,
    warehouseIds: user.warehouse_ids,
    mustChangePassword: user.must_change_password,
    requestId: request.id,
    deviceId: deviceIdOf(request),
    sessionId: claims.sid,
  }

  request.auth = context

  if (context.mustChangePassword && !config.allowDuringPasswordChange) {
    throw errors.passwordChangeRequired()
  }
}

export const authPlugin = fp(async (app: FastifyInstance) => {
  app.addHook('onRequest', authenticate)
})
