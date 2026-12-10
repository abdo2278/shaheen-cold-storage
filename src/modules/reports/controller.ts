/** Report controllers (plan section 7.17). */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { parse } from '../../lib/validate.js'
import {
  dispatchDailyQuerySchema,
  expiryReportQuerySchema,
  kpiQuerySchema,
  movementReportQuerySchema,
  permitGapQuerySchema,
  reconciliationQuerySchema,
  slowMovingQuerySchema,
  stockAsOfQuerySchema,
  storekeeperReportQuerySchema,
} from './schema.js'
import { chamberScope } from '../../lib/scope.js'
import * as service from './service.js'

export async function kpis(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(kpiQuerySchema, request.query)
  return reply.status(200).send(await service.kpis(query.from, query.to, chamberScope(request.auth!)))
}

export async function permitGaps(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(permitGapQuerySchema, request.query)
  return reply.status(200).send(await service.permitGaps(query.warehouseId, query.year))
}

export async function movements(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(movementReportQuerySchema, request.query)
  return reply.status(200).send(await service.movements({ ...query, scopeWarehouseIds: chamberScope(request.auth!) }))
}

export async function stock(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(stockAsOfQuerySchema, request.query)
  return reply.status(200).send({ data: await service.stockAsOf({ ...query, scopeWarehouseIds: chamberScope(request.auth!) }) })
}

export async function storekeeper(
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply,
) {
  const query = parse(storekeeperReportQuerySchema, request.query)
  return reply.status(200).send(await service.storekeeperReport(request.params.id, query.from, query.to))
}

export async function dispatchDaily(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(dispatchDailyQuerySchema, request.query)
  // One day keeps the sheet it always returned; a range answers with one sheet
  // per day, so a caller that asks for a day is not made to unwrap a list.
  if (query.date !== undefined) {
    return reply.status(200).send(await service.dispatchDaily(query.date, chamberScope(request.auth!)))
  }
  return reply.status(200).send(await service.dispatchDailyRange(query.from!, query.to!, chamberScope(request.auth!)))
}

export async function expiry(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(expiryReportQuerySchema, request.query)
  return reply.status(200).send({ data: await service.expiryReport({ ...query, scopeWarehouseIds: chamberScope(request.auth!) }) })
}

/** الأصناف الراكدة: read-only, and a storekeeper sees only his own chambers. */
export async function slowMoving(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(slowMovingQuerySchema, request.query)
  const report = await service.slowMovingReport({ ...query, scopeWarehouseIds: chamberScope(request.auth!) })
  return reply.status(200).send({ days: report.days, data: report.rows })
}

export async function reconciliation(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(reconciliationQuerySchema, request.query)
  return reply.status(200).send(await service.reconciliation(query.date, query.warehouseId))
}
