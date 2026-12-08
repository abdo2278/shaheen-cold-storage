/**
 * Request ids (plan section 3.4, step 1 and 2).
 *
 * Caddy forwards X-Request-Id when the client sent one, so a phone can quote it
 * when it reports a bug. Otherwise the API makes one. Either way the id appears
 * on every log line for that request, in the error envelope, and on the audit
 * row, which is what makes "what happened at 07:15" answerable.
 */
import { randomBytes } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import type { FastifyInstance } from 'fastify'

/** 'req_' plus 10 random hex characters, e.g. req_4f2a9c1b7e. */
export function generateRequestId(): string {
  return `req_${randomBytes(5).toString('hex')}`
}

export function genReqId(request: IncomingMessage): string {
  const header = request.headers['x-request-id']
  if (typeof header === 'string' && header.length > 0 && header.length <= 64) {
    return header
  }
  return generateRequestId()
}

export function registerRequestId(app: FastifyInstance): void {
  // Echo the id back so the client can log it next to what it saw.
  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('X-Request-Id', request.id)
    return payload
  })
}
