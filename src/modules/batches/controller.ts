/** Batch controllers (plan section 7.9). */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { parse } from '../../lib/validate.js'
import { batchIdParamsSchema, createBatchBodySchema, listBatchesQuerySchema, movementsQuerySchema } from './schema.js'
import * as service from './service.js'

export async function list(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(listBatchesQuerySchema, request.query)
  const rows = await service.list({
    warehouseId: query.warehouseId,
    itemId: query.itemId,
    band: query.band,
    expiryBefore: query.expiryBefore,
    hasStock: query.hasStock === undefined ? undefined : query.hasStock === 'true',
    cursor: query.cursor ?? null,
    orderBy: query.orderBy,
    limit: query.limit,
  })

  return reply.status(200).send({ data: rows })
}

export async function get(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const { id } = parse(batchIdParamsSchema, request.params)
  return reply.status(200).send(await service.get(id))
}

export async function create(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(createBatchBodySchema, request.body)
  const batch = await service.create(request.auth!, body)

  return reply.status(201).header('Location', `/api/v1/batches/${batch.id}`).send(batch)
}

export async function movements(
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply,
) {
  const { id } = parse(batchIdParamsSchema, request.params)
  const { limit } = parse(movementsQuerySchema, request.query)
  return reply.status(200).send({ data: await service.movements(id, limit) })
}
