/**
 * Health controller (plan section 7.21).
 *
 * 200 when the database answers, 503 when it does not, so a monitor can tell the
 * difference between "the API is up" and "the system works".
 */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { buildHealthReport } from './service.js'

export async function health(_request: FastifyRequest, reply: FastifyReply) {
  const report = await buildHealthReport()
  return reply.status(report.status === 'ok' ? 200 : 503).send(report)
}
