/**
 * Category controllers (plan section 7.6).
 */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { parse } from '../../lib/validate.js'
import { createCategoryBodySchema, updateCategoryBodySchema } from './schema.js'
import * as service from './service.js'

export async function list(_request: FastifyRequest, reply: FastifyReply) {
  return reply.status(200).send({ data: await service.list() })
}

export async function create(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(createCategoryBodySchema, request.body)
  const category = await service.create(request.auth!, body)

  return reply.status(201).header('Location', `/api/v1/categories/${category.id}`).send(category)
}

export async function update(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const body = parse(updateCategoryBodySchema, request.body)
  const category = await service.update(request.auth!, request.params.id, body)
  return reply.status(200).send(category)
}
