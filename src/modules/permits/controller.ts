/**
 * Permit controllers.
 */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { parse } from '../../lib/validate.js'
import { addPermitLineBodySchema, createPermitBodySchema, listPermitsQuerySchema } from './schema.js'
import * as service from './service.js'

export async function list(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(listPermitsQuerySchema, request.query)
  return reply.status(200).send(await service.list(query))
}

export async function get(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  return reply.status(200).send(await service.get(request.params.id))
}

export async function create(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(createPermitBodySchema, request.body)
  const result = await service.create(request.auth!, body)
  return reply.status(201).header('Location', `/api/v1/permits/${result.permit.id}`).send(result)
}

export async function addLine(
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply,
) {
  const body = parse(addPermitLineBodySchema, request.body)
  return reply.status(201).send(await service.addLine(request.auth!, request.params.id, body))
}
