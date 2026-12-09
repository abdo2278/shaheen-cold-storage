/** Import controllers (plan section 7.20). */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { parse } from '../../lib/validate.js'
import { AppError, errors } from '../../lib/errors.js'
import {
  commitSchema,
  listRunsSchema,
  negativeParamsSchema,
  openingCountSchema,
  resolveNegativeSchema,
  runIdSchema,
} from './schema.js'
import * as service from './service.js'
import { undoRun } from './undo.js'
import { discardRun } from './discard.js'
import * as opening from './opening.js'
import { createMissingChambers } from './chambers.js'

/** The biggest workbook the importer accepts (plan 7.20: 413 over 20 MB). */
const MAX_WORKBOOK_BYTES = 20 * 1024 * 1024

function actorOf(request: FastifyRequest): service.ImportActor {
  const auth = request.auth!
  return { userId: auth.userId, role: auth.role, requestId: auth.requestId, deviceId: auth.deviceId }
}

/**
 * Upload and preview. Writes the run and its staging rows and nothing else, so a
 * preview can be repeated as often as the workbook is corrected.
 */
export async function preview(request: FastifyRequest, reply: FastifyReply) {
  const part = await request.file({ limits: { fileSize: MAX_WORKBOOK_BYTES, files: 1 } })
  if (part === undefined) throw errors.badRequest('Expected one .xlsx file in the request body')
  if (!part.filename.toLowerCase().endsWith('.xlsx')) {
    throw new AppError('UNSUPPORTED_MEDIA_TYPE', 415, 'Only .xlsx workbooks can be imported')
  }
  const buffer = await part.toBuffer()
  if (buffer.byteLength > MAX_WORKBOOK_BYTES) {
    throw new AppError('PAYLOAD_TOO_LARGE', 413, 'The workbook is larger than 20 MB')
  }
  const result = await service.preview({ fileName: part.filename, buffer, actor: actorOf(request) })
  return reply.status(201).send(result)
}

export async function commit(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(commitSchema, request.body)
  const result = await service.commit({
    token: body.token,
    allowPartial: body.allowPartial,
    storekeeperMap: body.storekeeperMap,
    actor: actorOf(request),
  })
  return reply.status(200).send(result)
}

export async function runs(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(listRunsSchema, request.query)
  return reply.status(200).send(await service.listRuns({ limit: query.limit, page: query.page }))
}

export async function run(request: FastifyRequest, reply: FastifyReply) {
  const params = parse(runIdSchema, request.params)
  const data = await service.getRun(params.id)
  return reply.status(200).send(data)
}

export async function negativeBatches(request: FastifyRequest, reply: FastifyReply) {
  const params = parse(runIdSchema, request.params)
  const data = await service.negativeBatches(params.id)
  return reply.status(200).send({ data })
}

/** Undo a committed run: removes exactly what it created (plan 11.9, trial). */
export async function undo(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { id } = runIdSchema.parse(request.params)
  const result = await undoRun(id, actorOf(request))
  reply.status(200).send(result)
}

/**
 * Removing an attempt that never wrote anything: its record and its staged rows
 * go, no stock history is touched. A committed run is refused here and keeps the
 * تراجع action instead.
 */
export async function discard(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { id } = runIdSchema.parse(request.params)
  const result = await discardRun(id, actorOf(request))
  reply.status(200).send(result)
}

export async function resolveNegative(request: FastifyRequest, reply: FastifyReply) {
  const params = parse(negativeParamsSchema, request.params)
  const body = parse(resolveNegativeSchema, request.body)
  const result = await opening.resolveNegativeBatch({
    runId: params.id,
    batchId: params.batchId,
    resolution: body.resolution,
    targetQty: body.targetQty,
    reason: body.reason,
    actor: actorOf(request),
  })
  return reply.status(200).send(result)
}

export async function openingInventory(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(openingCountSchema, request.body)
  const result = await opening.postOpeningCount({ ...body, actor: actorOf(request) })
  return reply.status(201).send(result)
}

/** Adds the chambers the preview listed as missing. Nothing else is created. */
export async function createChambers(request: FastifyRequest, reply: FastifyReply) {
  const params = parse(runIdSchema, request.params)
  const result = await createMissingChambers(params.id, actorOf(request))
  return reply.status(201).send(result)
}
