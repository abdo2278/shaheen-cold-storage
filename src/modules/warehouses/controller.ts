/**
 * Chamber controllers (plan section 7.8).
 */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { parse } from '../../lib/validate.js'
import {
  chamberMovementsQuerySchema,
  createWarehouseBodySchema,
  listWarehousesQuerySchema,
  updateWarehouseBodySchema,
} from './schema.js'
import * as service from './service.js'

export async function list(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(listWarehousesQuerySchema, request.query)

  const rows = await service.list(request.auth!, {
    active: query.active === undefined ? undefined : query.active === 'true',
  })

  return reply.status(200).send({ data: rows })
}

export async function contents(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  return reply.status(200).send(await service.contents(request.auth!, request.params.id))
}

export async function movements(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const query = parse(chamberMovementsQuerySchema, request.query)
  return reply
    .status(200)
    .send({ data: await service.movements(request.auth!, request.params.id, query.limit) })
}

export async function create(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(createWarehouseBodySchema, request.body)
  const warehouse = await service.create(request.auth!, body)

  return reply
    .status(201)
    .header('Location', `/api/v1/warehouses/${warehouse.id}`)
    .send(warehouse)
}

export async function update(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const body = parse(updateWarehouseBodySchema, request.body)
  const warehouse = await service.update(request.auth!, request.params.id, body)
  return reply.status(200).send(warehouse)
}
