/** Batch controllers (plan section 7.9). */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { parse } from '../../lib/validate.js'
import {
  batchIdParamsSchema,
  correctBatchBodySchema,
  createBatchBodySchema,
  listBatchesQuerySchema,
  movementsQuerySchema,
} from './schema.js'
import * as service from './service.js'

export async function list(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(listBatchesQuerySchema, request.query)
  const page = await service.listPage({
    warehouseId: query.warehouseId,
    itemId: query.itemId,
    band: query.band,
    expiryDate: query.expiryDate,
    expiryBefore: query.expiryBefore,
    hasStock: query.hasStock === undefined ? undefined : query.hasStock === 'true',
    cursor: query.cursor ?? null,
    offset: (query.page - 1) * query.limit,
    orderBy: query.orderBy,
    limit: query.limit,
  }, request.auth!)

  return reply.status(200).send({
    data: page.rows,
    nextCursor: page.nextCursor,
    page: {
      page: query.page,
      limit: query.limit,
      total: page.total,
      hasMore: query.page * query.limit < page.total,
    },
  })
}

export async function get(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const { id } = parse(batchIdParamsSchema, request.params)
  return reply.status(200).send(await service.getForActor(request.auth!, id))
}

export async function create(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(createBatchBodySchema, request.body)
  const batch = await service.create(request.auth!, body)

  return reply.status(201).header('Location', `/api/v1/batches/${batch.id}`).send(batch)
}

/** Correcting a batch that was received wrong. The admin's alone. */
export async function correct(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const { id } = parse(batchIdParamsSchema, request.params)
  const body = parse(correctBatchBodySchema, request.body)
  return reply.status(200).send(await service.correct(request.auth!, id, body))
}

export async function movements(
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply,
) {
  const { id } = parse(batchIdParamsSchema, request.params)
  const { limit, cursor } = parse(movementsQuerySchema, request.query)
  const page = await service.movements(id, limit, cursor, request.auth!)
  return reply.status(200).send({ data: page.rows, nextCursor: page.nextCursor })
}
