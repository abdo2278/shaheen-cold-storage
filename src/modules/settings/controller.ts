/**
 * Settings controllers (plan section 7.21 and 7.13).
 */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { parse } from '../../lib/validate.js'
import { errors } from '../../lib/errors.js'
import { approvalRulesBodySchema, patchSettingBodySchema, resetBodySchema } from './schema.js'
import * as logo from './logo.js'
import * as service from './service.js'
import * as resetService from './reset.js'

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

/**
 * POST /settings/company-logo - the logo, in the "file" field.
 *
 * The company's identity is a setting like any other, except that the mark is a
 * file: this stores it and points `company.logoPath` at it, so every printed page
 * carries it without anybody typing a path.
 */
export async function uploadLogo(request: FastifyRequest, reply: FastifyReply) {
  const part = await request.file({ limits: { fileSize: logo.MAX_LOGO_BYTES, files: 1 } })
  if (!part) throw errors.badRequest('Attach the logo in the "file" field')
  const bytes = await part.toBuffer()
  const company = await logo.uploadLogo(request.auth!, { bytes, mimeType: part.mimetype })
  return reply.status(201).send(company)
}

/** GET /settings/company-logo - the bytes, for the preview on the screen. */
export async function companyLogo(_request: FastifyRequest, reply: FastifyReply) {
  const stored = await logo.storedLogo()
  if (stored === undefined) throw errors.notFound('logo')
  return reply
    .status(200)
    .header('content-type', stored.mimeType)
    .header('cache-control', 'no-store')
    .send(stored.bytes)
}

/**
 * POST /settings/reset - the wipe.
 *
 * Two deliberate steps on the screen (press, then the password), and the
 * password is checked here against the account that is asking, so a stolen
 * session alone cannot empty the warehouse.
 */
export async function reset(request: FastifyRequest, reply: FastifyReply) {
  const body = parse(resetBodySchema, request.body)
  const result = await resetService.runReset(request.auth!, body.password, request.auth!.requestId ?? null)
  return reply.status(200).send(result)
}

/** GET /settings/reset - what the screen names before anybody presses. */
export async function resetScope(_request: FastifyRequest, reply: FastifyReply) {
  return reply.status(200).send(resetService.describe())
}
