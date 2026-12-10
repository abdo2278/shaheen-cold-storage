/** The search endpoint. Read-only, and narrow to the caller's chambers. */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { parse } from '../../lib/validate.js'
import { searchQuerySchema } from './schema.js'
import * as service from './service.js'

export async function search(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(searchQuerySchema, request.query)
  return reply.status(200).send(await service.search(request.auth!, query))
}
