/** Controllers for the report exports. Each one answers with a workbook. */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { parse } from '../../lib/validate.js'
import { chamberScope } from '../../lib/scope.js'
import {
  dailyExportQuerySchema,
  dailyManagementExportQuerySchema,
  ledgerExportQuerySchema,
  expiryExportQuerySchema,
  keeperExportQuerySchema,
  movementExportQuerySchema,
  stockExportQuerySchema,
} from './schema.js'
import * as service from './service.js'

/**
 * A workbook is downloaded, not displayed, and the file name carries the dates
 * it covers: ten exports in one folder still say which period each one is.
 */
function sendSheet(reply: FastifyReply, sheet: service.Sheet) {
  return reply
    .status(200)
    .header('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    .header('content-disposition', `attachment; filename="${sheet.filename}"`)
    .header('cache-control', 'no-store')
    .send(sheet.buffer)
}

export async function movements(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(movementExportQuerySchema, request.query)
  return sendSheet(
    reply,
    await service.movementsXlsx({ ...query, scopeWarehouseIds: chamberScope(request.auth!) }),
  )
}

export async function dispatchDaily(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(dailyExportQuerySchema, request.query)
  return sendSheet(
    reply,
    await service.dispatchDailyXlsx({ ...query, scopeWarehouseIds: chamberScope(request.auth!) }),
  )
}

export async function stock(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(stockExportQuerySchema, request.query)
  return sendSheet(
    reply,
    await service.stockXlsx({ ...query, scopeWarehouseIds: chamberScope(request.auth!) }),
  )
}

export async function expiry(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(expiryExportQuerySchema, request.query)
  return sendSheet(
    reply,
    await service.expiryXlsx({ ...query, scopeWarehouseIds: chamberScope(request.auth!) }),
  )
}

export async function storekeeper(
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply,
) {
  const query = parse(keeperExportQuerySchema, request.query)
  return sendSheet(
    reply,
    await service.storekeeperXlsx({ userId: request.params.id, from: query.from, to: query.to }),
  )
}

export async function ledger(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(ledgerExportQuerySchema, request.query)
  return sendSheet(
    reply,
    await service.ledgerXlsx({ ...query, scopeWarehouseIds: chamberScope(request.auth!) }),
  )
}

export async function dailyManagement(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(dailyManagementExportQuerySchema, request.query)
  return sendSheet(reply, await service.dailyManagementXlsx({ ...query, scopeWarehouseIds: chamberScope(request.auth!) }))
}
