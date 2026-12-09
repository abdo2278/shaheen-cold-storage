/** Notification controllers (plan section 8). The bell reads; it never writes data. */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { parse } from '../../lib/validate.js'
import { dismissSchema } from './schema.js'
import * as service from './service.js'

export async function list(request: FastifyRequest, reply: FastifyReply) {
  return reply.status(200).send(await service.list(request.auth!))
}

export async function dismiss(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(dismissSchema, request.body)
  await service.dismiss(request.auth!, body.key)
  return reply.status(204).send()
}
