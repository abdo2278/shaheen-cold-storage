/**
 * Access tokens and refresh tokens (plan section 4.7 and table 32).
 *
 * Access token: a JWT, HS256, 15 minutes. It carries sub, role, epoch and wids
 * so the RBAC check can answer from the token alone, and the epoch so a revoked
 * session stops working within one token lifetime.
 *
 * Refresh token: 256 random bits, opaque, 30 days, stored in the database only
 * as a SHA-256 hash. It is rotated on every use; presenting an old one revokes
 * the whole family.
 *
 * Why the refresh token is hashed: a database dump, or a backup drive that
 * leaves the building, must not contain anything that can be replayed as a
 * login. A hash cannot be turned back into the token.
 */
import { createHash, randomBytes } from 'node:crypto'
import { SignJWT, jwtVerify } from 'jose'
import { env } from '../config/env.js'
import type { Role } from './capabilities.js'

const signingKey = new TextEncoder().encode(env.JWT_SECRET)

export type AccessTokenClaims = {
  sub: string
  role: Role
  epoch: number
  wids: string[]
  /** The token family this access token belongs to: one signed-in session. */
  sid: string | null
}

export async function signAccessToken(claims: AccessTokenClaims): Promise<string> {
  return new SignJWT({
    role: claims.role,
    epoch: claims.epoch,
    wids: claims.wids,
    // Present so the session list can say "this one" without a second lookup,
    // and so revoking the session you are on is answerable from the token.
    ...(claims.sid === null ? {} : { sid: claims.sid }),
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime(`${env.ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(signingKey)
}

/**
 * Returns the claims, or null for anything wrong with the token. Expiry, a bad
 * signature and a malformed token are all the same answer to the client: 401
 * UNAUTHENTICATED, refresh and retry once (plan section 7.2).
 */
export async function verifyAccessToken(token: string): Promise<AccessTokenClaims | null> {
  try {
    const { payload } = await jwtVerify(token, signingKey, { algorithms: ['HS256'] })

    if (typeof payload.sub !== 'string') return null
    if (typeof payload.role !== 'string') return null
    if (typeof payload.epoch !== 'number') return null

    const wids = Array.isArray(payload.wids) ? payload.wids.filter((id): id is string => typeof id === 'string') : []

    return {
      sub: payload.sub,
      role: payload.role as Role,
      epoch: payload.epoch,
      wids,
      sid: typeof payload.sid === 'string' ? payload.sid : null,
    }
  } catch {
    return null
  }
}

/** 32 bytes = 256 bits, base64url so it is safe in a cookie. */
export function generateRefreshToken(): { token: string; hash: Buffer } {
  const token = randomBytes(32).toString('base64url')
  return { token, hash: hashRefreshToken(token) }
}

export function hashRefreshToken(token: string): Buffer {
  return createHash('sha256').update(token, 'utf8').digest()
}
