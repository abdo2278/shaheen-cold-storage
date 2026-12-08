/**
 * Settings controllers (plan section 7.21 and 7.13).
 */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { parse } from '../../lib/validate.js'
import { approvalRulesBodySchema, patchSettingBodySchema } from './schema.js'
import * as service from './service.js'

export async function list(_request: FastifyRequest, reply: FastifyReply) {
  return reply.status(200).send({ data: await service.list() })
}

export async function update(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(patchSettingBodySchema, request.body)
  const setting = await service.update(request.auth!, body)
  return reply.status(200).send(setting)
}

export async function approvalRules(_request: FastifyRequest, reply: FastifyReply) {
  return reply.status(200).send(await service.approvalRules())
}

export async function updateApprovalRules(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(approvalRulesBodySchema, request.body)
  const rules = await service.updateApprovalRules(request.auth!, body)
  return reply.status(200).send(rules)
}
