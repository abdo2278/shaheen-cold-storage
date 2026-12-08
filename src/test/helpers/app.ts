/**
 * Builds the API for a test, with logging off and the route table captured.
 *
 * The route capture is what lets the RBAC test walk every registered route
 * instead of a hand-written list: a route added without a declared capability
 * shows up there, which is the plan's "every new route declares a role" rule
 * (section 14.6) made mechanical.
 */
import './env.js'
import type { FastifyInstance } from 'fastify'
import { buildApp as build } from '../../app.js'
import type { RouteRecord } from '../../types/fastify.js'

export type CapturedRoute = RouteRecord

export async function buildTestApp(): Promise<{ app: FastifyInstance; routes: CapturedRoute[] }> {
  const app = await build({ logging: false })

  // The app records its own route table as it registers routes (see src/app.ts),
  // so the RBAC test reads it instead of keeping a list that could drift.
  await app.ready()

  return { app, routes: app.routeRecords }
}

export { authHeader, loginAs, TEST_PASSWORD } from './factories.js'
