/**
 * Types for the two things this codebase adds to Fastify: the authenticated
 * user on the request, and the route config every route must declare.
 *
 * Declaring the config here is what makes `config: { capability: 'users.manage' }`
 * a type error when the capability name is misspelled, and what lets the RBAC
 * plugin read it without casting.
 */
import type { Capability, Role } from '../lib/capabilities.js'

export type AuthContext = {
  userId: string
  username: string
  fullName: string
  role: Role
  tokenEpoch: number
  /** The chambers a storekeeper is assigned to. Empty for admin and viewer. */
  warehouseIds: string[]
  mustChangePassword: boolean
  requestId: string
  /** Sent by the phone as X-Device-Id; null on a browser or curl. */
  deviceId: string | null
  /**
   * The refresh-token family behind this access token: one signed-in session.
   * Null on a token issued before the claim existed, which reads as "not this
   * one" in the session list rather than as an error.
   */
  sessionId: string | null
}

/** One entry per registered route, captured in src/app.ts for the RBAC test. */
export type RouteRecord = {
  method: string
  url: string
  public: boolean
  capability: string | undefined
}

declare module 'fastify' {
  interface FastifyInstance {
    /**
     * Every route this instance registered, with its declared permission. The
     * RBAC test walks this instead of a hand-written list, so a route added
     * without a capability cannot slip through (plan section 14.6).
     */
    routeRecords: RouteRecord[]
  }

  interface FastifyRequest {
    /** Set by the auth plugin. Null only on public routes. */
    auth: AuthContext | null
  }

  interface FastifyContextConfig {
    /** No token required: /auth/login, /auth/refresh, /health. */
    public?: boolean
    /** The capability the route needs. Every non-public route declares one. */
    capability?: Capability
    /**
     * Reachable while must_change_password is true. Only the routes that let a
     * user finish the forced password change set this.
     */
    allowDuringPasswordChange?: boolean
    rateLimit?: { max: number; timeWindow: string | number; keyGenerator?: (request: FastifyRequest) => string }
  }
}
