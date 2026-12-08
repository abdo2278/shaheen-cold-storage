/** Inventory controllers (plan section 7.10). */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { parse } from '../../lib/validate.js'
import { expiryQuerySchema, fefoQuerySchema, snapshotQuerySchema, stockQuerySchema, summaryQuerySchema } from './schema.js'
import * as service from './service.js'

export async function stock(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(stockQuerySchema, request.query)
  const rows = await service.stock({
    warehouseId: query.warehouseId,
    itemId: query.itemId,
    band: query.band,
    hasStock: query.hasStock === undefined ? undefined : query.hasStock === 'true',
    limit: query.limit,
  })

  return reply.status(200).send({ data: rows })
}

export async function fefo(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(fefoQuerySchema, request.query)
  return reply.status(200).send({ data: await service.fefo(query) })
}

export async function expiry(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(expiryQuerySchema, request.query)
  return reply.status(200).send({
    data: await service.expiry({ warehouseId: query.warehouseId, band: query.band, limit: query.limit }),
  })
}

export async function summary(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(summaryQuerySchema, request.query)
  return reply.status(200).send({ data: await service.summary({ warehouseId: query.warehouseId }) })
}

export async function snapshot(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(snapshotQuerySchema, request.query)
  return reply.status(200).header('Cache-Control', 'private, max-age=300').send(await service.snapshot(query.warehouseId))
}
