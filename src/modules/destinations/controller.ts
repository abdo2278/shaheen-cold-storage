/**
 * Destination controllers (plan section 7.6).
 */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { parse } from '../../lib/validate.js'
import {
  createDestinationBodySchema,
  listDestinationsQuerySchema,
  updateDestinationBodySchema,
} from './schema.js'
import * as service from './service.js'

export async function list(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(listDestinationsQuerySchema, request.query)

  const rows = await service.list({
    active: query.active === undefined ? undefined : query.active === 'true',
  })

  return reply.status(200).send({ data: rows })
}

export async function create(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(createDestinationBodySchema, request.body)
  const destination = await service.create(request.auth!, body)

  return reply
    .status(201)
    .header('Location', `/api/v1/destinations/${destination.id}`)
    .send(destination)
}

export async function update(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const body = parse(updateDestinationBodySchema, request.body)
  const destination = await service.update(request.auth!, request.params.id, body)
  return reply.status(200).send(destination)
}
