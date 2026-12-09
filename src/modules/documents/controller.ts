/** Document controllers (plan section 4.11). */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { parse } from '../../lib/validate.js'
import { asOfQuerySchema, dailyQuerySchema, dispatchNoteQuerySchema, listQuerySchema } from './schema.js'
import { chamberScope } from '../../lib/scope.js'
import * as movementsService from '../movements/service.js'
import * as service from './service.js'
import { DOCUMENT_STRINGS, TEMPLATE_VERSIONS } from './strings.js'

function sendPdf(reply: FastifyReply, document: service.GeneratedDocument, filename: string) {
  return reply
    .status(200)
    .header('content-type', 'application/pdf')
    .header('content-disposition', `inline; filename="${filename}"`)
    // The hash travels with the file, so a printed copy can be matched to the
    // record that produced it.
    .header('x-document-sha256', document.sha256)
    .header('x-template-version', document.templateVersion)
    .send(document.pdf)
}

export async function daily(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(dailyQuerySchema, request.query)
  const document = await service.dailyReport(query.date, request.auth!.userId)
  return sendPdf(reply, document, `daily-${query.date}.pdf`)
}

export async function stock(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(asOfQuerySchema, request.query)
  const document = await service.stockReport(query.asOf, request.auth!.userId, chamberScope(request.auth!))
  return sendPdf(reply, document, `stock-${query.asOf}.pdf`)
}

export async function expiry(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(asOfQuerySchema, request.query)
  const document = await service.expiryReport(query.asOf, request.auth!.userId, chamberScope(request.auth!))
  return sendPdf(reply, document, `expiry-${query.asOf}.pdf`)
}

export async function dispatchNote(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(dispatchNoteQuerySchema, request.query)
  await movementsService.getForActor(request.auth!, query.movementId)
  const document = await service.dispatchNote(query.movementId, request.auth!.userId)
  return sendPdf(reply, document, `note-${query.movementId}.pdf`)
}

export async function list(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(listQuerySchema, request.query)
  return reply.status(200).send({ data: await service.list(query.limit) })
}

/**
 * The wording of every printed document and the version of each template, in one
 * response, so the owner can read the Arabic without opening a PDF.
 */
export async function wording(_request: FastifyRequest, reply: FastifyReply) {
  return reply.status(200).send({ strings: DOCUMENT_STRINGS, templateVersions: TEMPLATE_VERSIONS })
}
