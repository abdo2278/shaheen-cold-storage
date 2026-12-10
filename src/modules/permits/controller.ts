/**
 * Permit controllers.
 */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { parse } from '../../lib/validate.js'
import { originOf } from '../../lib/http-origin.js'
import { isPrintLanguage } from '../../lib/print-words.js'
import {
  bulkApprovePermitsBodySchema,
  bulkRejectPermitsBodySchema,
  dispatchBodySchema,
  permitDecisionBodySchema,
  permitHeaderBodySchema,
  permitNoteBodySchema,
  permitRejectBodySchema,
  permitReverseBodySchema,
} from './schema.js'
import {
  addPermitLineBodySchema,
  createPermitBodySchema,
  listPermitsQuerySchema,
  permitLineParamsSchema,
} from './schema.js'
import * as service from './service.js'

export async function list(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(listPermitsQuerySchema, request.query)
  return reply.status(200).send(await service.list(query, request.auth!))
}

export async function get(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  return reply.status(200).send(await service.getForActor(request.auth!, request.params.id))
}

/**
 * The permit as a document. The file name carries the permit's own number and
 * year, so ten downloads in a folder still say which إذن is which.
 */
export async function pdf(
  request: FastifyRequest<{ Params: { id: string }; Querystring: { lang?: string } }>,
  reply: FastifyReply,
) {
  const permit = await service.getForActor(request.auth!, request.params.id)
  const lang = isPrintLanguage(request.query?.lang) ? request.query.lang : undefined
  const buffer = await service.permitSheetPdf(request.params.id, { lang, baseUrl: originOf(request) })
  const name = `permit-${permit.permit.permitYear}-${permit.permit.permitNo}.pdf`
  return reply
    .status(200)
    .header('Content-Type', 'application/pdf')
    .header('Content-Disposition', `attachment; filename="${name}"`)
    .send(buffer)
}

export async function submit(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  return reply.status(200).send(await service.submit(request.auth!, request.params.id))
}

export async function approve(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const body = parse(permitDecisionBodySchema, request.body ?? {})
  return reply.status(200).send(await service.approve(request.auth!, request.params.id, body.note))
}

export async function reject(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const body = parse(permitRejectBodySchema, request.body ?? {})
  return reply.status(200).send(await service.reject(request.auth!, request.params.id, body.reason))
}

export async function setNote(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const body = parse(permitNoteBodySchema, request.body ?? {})
  return reply.status(200).send(await service.setNote(request.auth!, request.params.id, body.note))
}

export async function create(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(createPermitBodySchema, request.body)
  const result = await service.create(request.auth!, body)
  return reply.status(201).header('Location', `/api/v1/permits/${result.permit.id}`).send(result)
}

export async function addLine(
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply,
) {
  const body = parse(addPermitLineBodySchema, request.body)
  return reply.status(201).send(await service.addLine(request.auth!, request.params.id, body))
}

/** Taking a line off a draft: the storekeeper's own correction, before the document moves. */
export async function removeLine(
  request: FastifyRequest<{ Params: { id: string; lineId: string } }>,
  reply: FastifyReply,
) {
  const params = parse(permitLineParamsSchema, request.params)
  return reply.status(200).send(await service.removeLine(request.auth!, params.id, params.lineId))
}

/**
 * The floor's dispatch: one permit with its lines, decided in the same request.
 *
 * A permit that stopped on a line is stored as conflicted and answered 409, so
 * the phone keeps the dispatch in its outbox as a conflict the storekeeper can
 * see, instead of losing it behind a 200.
 */
export async function dispatch(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(dispatchBodySchema, request.body)
  const result = await service.dispatch(request.auth!, body)
  if (result.status === 'conflict' && result.conflict !== undefined) {
    return reply.status(409).send({
      code: 'CONFLICT',
      reason: result.conflict.code,
      requestedQty: result.conflict.requestedQty,
      currentQty: result.conflict.currentQty,
      permitId: result.permit.id,
      permitNo: result.permit.permitNo,
    })
  }
  return reply.status(result.replayed ? 200 : 201).send(result)
}

export async function queue(_request: FastifyRequest, reply: FastifyReply) {
  return reply.status(200).send(await service.queue())
}

/** Several permits approved at once: each one a whole document, its own audit row. */
export async function bulkApprove(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(bulkApprovePermitsBodySchema, request.body)
  return reply.status(200).send(await service.bulkDecide(request.auth!, body.ids, 'approve', body.note ?? null, null))
}

/** Several permits rejected at once, same rule: one decision per permit. */
export async function bulkReject(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(bulkRejectPermitsBodySchema, request.body)
  return reply.status(200).send(await service.bulkDecide(request.auth!, body.ids, 'reject', null, body.reason))
}

/**
 * Correcting a permit that is still open. The document keeps its identity and
 * its lines; what changes is the header a mistake was typed into.
 */
export async function updateHeader(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const body = parse(permitHeaderBodySchema, request.body ?? {})
  return reply.status(200).send(await service.updateHeader(request.auth!, request.params.id, body))
}

/** A permit that never reached the ledger, removed so its number is free again. */
export async function remove(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  return reply.status(200).send({ data: await service.remove(request.auth!, request.params.id) })
}

/** Undoing every line of an approved permit in one action, with one reason. */
export async function reverseWhole(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const body = parse(permitReverseBodySchema, request.body ?? {})
  return reply.status(200).send(await service.reverseWhole(request.auth!, request.params.id, body.reason))
}
