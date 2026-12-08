/** Submission controllers (plan section 7.12). */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { parse } from '../../lib/validate.js'
import {
  agingQuerySchema,
  approveBodySchema,
  bulkApproveBodySchema,
  bulkRejectBodySchema,
  cancelBodySchema,
  createSubmissionBodySchema,
  listSubmissionsQuerySchema,
  pendingQuerySchema,
  rejectBodySchema,
  resolveConflictBodySchema,
} from './schema.js'
import * as bulk from './bulk.js'
import * as service from './service.js'

export async function create(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(createSubmissionBodySchema, request.body)
  const result = await service.create(request.auth!, body)

  return reply
    .status(201)
    .header('Location', `/api/v1/submissions/${result.submission.id}`)
    .send(result)
}

export async function list(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(listSubmissionsQuerySchema, request.query)
  return reply.status(200).send({ data: await service.list(request.auth!, query) })
}

export async function get(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  return reply.status(200).send(await service.get(request.auth!, request.params.id))
}

export async function approve(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const body = parse(approveBodySchema, request.body ?? {})
  return reply.status(200).send(await service.approve(request.auth!, request.params.id, body.note))
}

export async function reject(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const body = parse(rejectBodySchema, request.body)
  return reply.status(200).send(await service.reject(request.auth!, request.params.id, body.reason))
}

export async function cancel(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const body = parse(cancelBodySchema, request.body)
  return reply.status(200).send(await service.cancel(request.auth!, request.params.id, body.reason))
}

export async function bulkApprove(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(bulkApproveBodySchema, request.body)
  return reply.status(200).send(await bulk.bulkApprove(request.auth!, body.ids, body.note))
}

export async function bulkReject(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(bulkRejectBodySchema, request.body)
  return reply.status(200).send(await bulk.bulkReject(request.auth!, body.ids, body.reason, body.notes))
}

export async function pending(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(pendingQuerySchema, request.query)
  return reply.status(200).send({ data: await bulk.pending(query) })
}

export async function aging(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(agingQuerySchema, request.query)
  return reply.status(200).send({ buckets: await bulk.aging(query.olderThanHours, query.groupBy) })
}

export async function resolveConflict(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const body = parse(resolveConflictBodySchema, request.body)
  return reply.status(200).send(await bulk.resolveConflict(request.auth!, request.params.id, body))
}
