/**
 * Users controllers (plan section 7.5). HTTP in, HTTP out, no rules.
 */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { parse } from '../../lib/validate.js'
import {
  createUserBodySchema,
  deactivateBodySchema,
  listUsersQuerySchema,
  resetPasswordBodySchema,
  updateUserBodySchema,
} from './schema.js'
import * as service from './service.js'

export async function list(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(listUsersQuerySchema, request.query)

  const result = await service.list({
    role: query.role,
    active: query.active === undefined ? undefined : query.active === 'true',
    search: query.search,
    limit: query.limit,
    cursor: query.cursor,
    page: query.page,
  })

  return reply.status(200).send(result)
}

export async function create(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(createUserBodySchema, request.body)
  const result = await service.create(request.auth!, body)

  return reply
    .status(201)
    .header('Location', `/api/v1/users/${result.user.id}`)
    .send(result)
}

export async function get(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const user = await service.get(request.params.id)
  return reply.status(200).send(user)
}

export async function update(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const body = parse(updateUserBodySchema, request.body)
  const user = await service.update(request.auth!, request.params.id, body)
  return reply.status(200).send(user)
}

export async function resetPassword(
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply,
) {
  const body = parse(resetPasswordBodySchema, request.body ?? {})
  const result = await service.resetPassword(request.auth!, request.params.id, body.temporaryPassword)
  return reply.status(200).send(result)
}

export async function deactivate(
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply,
) {
  const body = parse(deactivateBodySchema, request.body)
  const user = await service.deactivate(request.auth!, request.params.id, body.reason)
  return reply.status(200).send(user)
}

export async function reactivate(
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply,
) {
  const user = await service.reactivate(request.auth!, request.params.id)
  return reply.status(200).send(user)
}

export async function activity(
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply,
) {
  const result = await service.activity(request.params.id)
  return reply.status(200).send(result)
}
