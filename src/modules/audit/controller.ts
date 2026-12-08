/**
 * Audit controllers (plan section 7.21). Read-only: there is no write path.
 */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { parse } from '../../lib/validate.js'
import { auditListQuerySchema, auditVerifyQuerySchema } from './schema.js'
import * as service from './service.js'

export async function list(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(auditListQuerySchema, request.query)
  const page = service.readPage(query.page, query.limit)

  const result = await service.list(
    {
      actorId: query.actorId,
      action: query.action,
      entity: query.entity,
      entityId: query.entityId,
      from: query.from,
      to: query.to,
    },
    page,
  )

  return reply.status(200).send(result)
}

export async function verify(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(auditVerifyQuerySchema, request.query)
  const result = await service.verify({ from: query.from, to: query.to })
  return reply.status(200).send(result)
}
