/** Movement controllers (plan section 7.11). */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { parse } from '../../lib/validate.js'
import {
  adjustmentBodySchema,
  inflowBodySchema,
  listQuerySchema,
  outflowBodySchema,
  returnBodySchema,
  reverseBodySchema,
} from './schema.js'
import * as service from './service.js'

export async function list(request: FastifyRequest, reply: FastifyReply) {
  const { page = 1, ...query } = parse(listQuerySchema, request.query)
  const result = await service.list({ ...query, offset: (page - 1) * query.limit }, request.auth!)
  return reply.status(200).send({
    data: result.rows,
    page: { page, limit: query.limit, total: result.total, hasMore: page * query.limit < result.total },
  })
}

export async function get(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  return reply.status(200).send(await service.getForActor(request.auth!, request.params.id))
}

export async function inflow(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(inflowBodySchema, request.body)
  const movement = await service.inflow(request.auth!, body)

  return reply.status(201).header('Location', `/api/v1/movements/${movement.id}`).send(movement)
}

export async function outflow(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(outflowBodySchema, request.body)
  const movement = await service.outflow(request.auth!, body)

  return reply.status(201).header('Location', `/api/v1/movements/${movement.id}`).send(movement)
}

export async function returned(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(returnBodySchema, request.body)
  const movement = await service.returned(request.auth!, body)

  return reply.status(201).header('Location', `/api/v1/movements/${movement.id}`).send(movement)
}

export async function adjustment(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(adjustmentBodySchema, request.body)
  const movement = await service.adjustment(request.auth!, body)

  return reply.status(201).header('Location', `/api/v1/movements/${movement.id}`).send(movement)
}

export async function reverse(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const body = parse(reverseBodySchema, request.body)
  const movement = await service.reverse(request.auth!, request.params.id, body.reason)

  return reply.status(201).header('Location', `/api/v1/movements/${movement.id}`).send(movement)
}
