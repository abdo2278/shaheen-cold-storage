/**
 * Item controllers (plan section 7.6).
 */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { parse } from '../../lib/validate.js'
import {
  createItemBodySchema,
  createShelfLifeBodySchema,
  detailRangeSchema,
  listItemsQuerySchema,
  updateItemBodySchema,
} from './schema.js'
import { todayInCairo } from '../../lib/dates.js'
import * as service from './service.js'
import * as detailService from './detail.js'

export async function list(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(listItemsQuerySchema, request.query)

  const result = await service.list({
    search: query.search,
    categoryId: query.categoryId,
    active: query.active === undefined ? undefined : query.active === 'true',
    sort: query.sort,
    order: query.order,
    limit: query.limit,
    cursor: query.cursor,
    page: query.page,
  })

  return reply.status(200).send(result)
}

export async function get(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const result = await service.get(request.params.id)
  return reply.status(200).send(result)
}

export async function create(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(createItemBodySchema, request.body)
  const result = await service.create(request.auth!, body)

  return reply
    .status(201)
    .header('Location', `/api/v1/items/${result.item.id}`)
    .send(result)
}

export async function update(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const body = parse(updateItemBodySchema, request.body)
  const item = await service.update(request.auth!, request.params.id, body)
  return reply.status(200).send(item)
}

export async function shelfLife(
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply,
) {
  const versions = await service.shelfLife(request.params.id)
  return reply.status(200).send({ data: versions })
}

export async function addShelfLife(
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply,
) {
  const body = parse(createShelfLifeBodySchema, request.body)
  const versions = await service.addShelfLife(request.auth!, request.params.id, body)
  return reply.status(201).send({ data: versions })
}

/**
 * GET /items/:id/detail - one item, its chambers, its batches, its movements.
 *
 * The production-date range narrows all three at once, so a page filtered to a
 * season shows the chambers and the movements of that season only.
 */
export async function detail(request: FastifyRequest, reply: FastifyReply) {
  const params = request.params as { id: string }
  const range = parse(detailRangeSchema, request.query)
  const body = await detailService.detail(request.auth!, params.id, range, todayInCairo())
  return reply.status(200).send(body)
}
