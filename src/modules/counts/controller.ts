/** Controllers for الجرد الفعلي. */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { parse } from '../../lib/validate.js'
import {
  closeCountBodySchema,
  countIdParamsSchema,
  countedBodySchema,
  lineParamsSchema,
  listCountsQuerySchema,
  openCountBodySchema,
  sheetQuerySchema,
} from './schema.js'
import * as service from './service.js'

export async function list(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(listCountsQuerySchema, request.query)
  const page = await service.list(request.auth!, {
    status: query.status,
    limit: query.limit,
    offset: (query.page - 1) * query.limit,
  })
  return reply.status(200).send({
    data: page.rows,
    page: {
      page: query.page,
      limit: query.limit,
      total: page.total,
      hasMore: query.page * query.limit < page.total,
    },
  })
}

export async function get(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const { id } = parse(countIdParamsSchema, request.params)
  return reply.status(200).send(await service.getForActor(request.auth!, id))
}

/** The blank sheet for a chamber, printed without opening a count. */
export async function sheet(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(sheetQuerySchema, request.query)
  return reply.status(200).send(await service.sheetFor(request.auth!, query.warehouseId))
}

export async function open(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(openCountBodySchema, request.body)
  return reply.status(201).send(await service.open(request.auth!, body))
}

export async function setCounted(
  request: FastifyRequest<{ Params: { id: string; batchId: string } }>,
  reply: FastifyReply,
) {
  const { id, batchId } = parse(lineParamsSchema, request.params)
  const body = parse(countedBodySchema, request.body)
  return reply.status(200).send(await service.setCounted(request.auth!, id, batchId, body.countedQty))
}

export async function refresh(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const { id } = parse(countIdParamsSchema, request.params)
  return reply.status(200).send(await service.refresh(request.auth!, id))
}

export async function close(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const { id } = parse(countIdParamsSchema, request.params)
  const body = parse(closeCountBodySchema, request.body ?? {})
  return reply.status(200).send(await service.close(request.auth!, id, body))
}

export async function cancel(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const { id } = parse(countIdParamsSchema, request.params)
  await service.cancel(request.auth!, id)
  return reply.status(204).send()
}
