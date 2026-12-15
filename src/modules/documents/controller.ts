/** Document controllers (plan section 4.11). */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { parse } from '../../lib/validate.js'
import {
  asOfQuerySchema,
  countSheetQuerySchema,
  movementsReportQuerySchema,
  ledgerQuerySchema,
  stockSummaryQuerySchema,
  reconciliationQuerySchema,
  agingQuerySchema,
  slowStockQuerySchema,
  storekeeperReportQuerySchema,
  dailyQuerySchema,
  dispatchNoteQuerySchema,
  inboundNoteQuerySchema,
  listQuerySchema,
  verifyParamsSchema,
  verifyQuerySchema,
} from './schema.js'
import { chamberScope } from '../../lib/scope.js'
import { originOf } from '../../lib/http-origin.js'
import type { PrintLanguage } from '../../lib/print-words.js'
import * as movementsService from '../movements/service.js'
import * as service from './service.js'
import * as verify from './verify.js'
import { DOCUMENT_STRINGS, DOCUMENT_STRINGS_EN, TEMPLATE_VERSIONS } from './strings.js'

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
  const document = await service.dailyReport(
    query.date,
    request.auth!.userId,
    { lang: query.lang, baseUrl: originOf(request) },
    chamberScope(request.auth!),
  )
  return sendPdf(reply, document, `daily-${query.date}${suffix(query.lang)}.pdf`)
}

export async function stock(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(asOfQuerySchema, request.query)
  const document = await service.stockReport(query.asOf, request.auth!.userId, chamberScope(request.auth!), {
    lang: query.lang,
    baseUrl: originOf(request),
  })
  return sendPdf(reply, document, `stock-${query.asOf}${suffix(query.lang)}.pdf`)
}

/** المطابقة: one day's reconciliation on its own sheet. */
export async function reconciliation(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(reconciliationQuerySchema, request.query)
  const document = await service.reconciliationSheet(query.date, request.auth!.userId, chamberScope(request.auth!), {
    lang: query.lang,
  })
  return sendPdf(reply, document, `reconciliation-${query.date}${suffix(query.lang)}.pdf`)
}

/** الأعمار: the waiting permits by chamber, on their own sheet. */
export async function aging(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(agingQuerySchema, request.query)
  const document = await service.agingSheet(query.olderThanHours, request.auth!.userId, { lang: query.lang })
  return sendPdf(reply, document, `aging-${query.olderThanHours}${suffix(query.lang)}.pdf`)
}

/** الملخص: the stock report's summary section on its own sheet. */
export async function stockSummary(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(stockSummaryQuerySchema, request.query)
  const document = await service.stockSummary(query.from, query.to, request.auth!.userId, chamberScope(request.auth!), {
    lang: query.lang,
  })
  return sendPdf(reply, document, `stock-summary-${query.to}${suffix(query.lang)}.pdf`)
}

/** الحركات اليدوية: one page of the ledger, as the printed document. */
export async function ledger(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(ledgerQuerySchema, request.query)
  const document = await service.ledgerReport(
    request.auth!,
    {
      ...(query.itemId === undefined ? {} : { itemId: query.itemId }),
      ...(query.expiryDate === undefined ? {} : { expiryDate: query.expiryDate }),
      types: query.types === undefined || query.types === '' ? [] : query.types.split(',').filter((token) => token !== ''),
      page: query.page,
      limit: query.limit,
    },
    { lang: query.lang, baseUrl: originOf(request) },
  )
  return sendPdf(reply, document, `ledger-${query.page}${suffix(query.lang)}.pdf`)
}

/** الأصناف الراكدة: the batches nothing has left, as of a day. */
export async function slowStock(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(slowStockQuerySchema, request.query)
  const document = await service.slowStockReport(query.asOf, request.auth!.userId, chamberScope(request.auth!), {
    lang: query.lang,
    baseUrl: originOf(request),
  })
  return sendPdf(reply, document, `slow-stock-${query.asOf}${suffix(query.lang)}.pdf`)
}

/** تقرير أمين المخزن: one storekeeper's work over a period. */
export async function storekeeperReport(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(storekeeperReportQuerySchema, request.query)
  const document = await service.storekeeperReport(query.userId, query.from, query.to, request.auth!.userId, {
    lang: query.lang,
    baseUrl: originOf(request),
  })
  return sendPdf(reply, document, `storekeeper-${query.from}-${query.to}${suffix(query.lang)}.pdf`)
}

/** تقرير الحركات: the movement over a period, as the printed document. */
export async function movementsReport(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(movementsReportQuerySchema, request.query)
  const document = await service.movementsReport(
    {
      from: query.from,
      to: query.to,
      groupBy: query.groupBy,
      ...(query.warehouseId === undefined ? {} : { warehouseId: query.warehouseId }),
      ...(query.itemId === undefined ? {} : { itemId: query.itemId }),
      ...(query.storekeeperId === undefined ? {} : { storekeeperId: query.storekeeperId }),
      ...(query.destinationId === undefined ? {} : { destinationId: query.destinationId }),
    },
    request.auth!.userId,
    chamberScope(request.auth!),
    { lang: query.lang, baseUrl: originOf(request) },
  )
  return sendPdf(reply, document, `movements-${query.from}-${query.to}${suffix(query.lang)}.pdf`)
}

/** ورقة الجرد: the blind sheet for one chamber, printed before a count is open. */
export async function countSheet(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(countSheetQuerySchema, request.query)
  const document = await service.countSheet(request.auth!, query.warehouseId, {
    lang: query.lang,
  })
  return sendPdf(reply, document, `count-sheet-${query.warehouseId.slice(0, 8)}${suffix(query.lang)}.pdf`)
}

export async function expiry(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(asOfQuerySchema, request.query)
  const document = await service.expiryReport(query.asOf, request.auth!.userId, chamberScope(request.auth!), {
    lang: query.lang,
    baseUrl: originOf(request),
  })
  return sendPdf(reply, document, `expiry-${query.asOf}${suffix(query.lang)}.pdf`)
}

export async function dispatchNote(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(dispatchNoteQuerySchema, request.query)
  await movementsService.getForActor(request.auth!, query.movementId)
  const document = await service.dispatchNote(query.movementId, request.auth!.userId, {
    lang: query.lang,
    baseUrl: originOf(request),
  })
  return sendPdf(reply, document, `note-${query.movementId}${suffix(query.lang)}.pdf`)
}

/** The other half of the delivery note: goods coming in, signed on arrival. */
export async function inboundNote(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(inboundNoteQuerySchema, request.query)
  await movementsService.getForActor(request.auth!, query.movementId)
  const document = await service.inboundNote(query.movementId, request.auth!.userId, {
    lang: query.lang,
    baseUrl: originOf(request),
  })
  return sendPdf(reply, document, `receipt-${query.movementId}${suffix(query.lang)}.pdf`)
}

function suffix(language: PrintLanguage | undefined): string {
  return language === 'en' ? '-en' : ''
}

export async function list(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(listQuerySchema, request.query)
  return reply.status(200).send({ data: await service.list(query.limit) })
}

/**
 * The wording of every printed document and the version of each template, in one
 * response, so the owner can read the Arabic without opening a PDF. The English
 * column travels beside it, because the same file owns both faces.
 */
export async function wording(_request: FastifyRequest, reply: FastifyReply) {
  return reply.status(200).send({
    strings: DOCUMENT_STRINGS,
    stringsEn: DOCUMENT_STRINGS_EN,
    templateVersions: TEMPLATE_VERSIONS,
  })
}

/**
 * The public page a printed sheet's code opens (lib/print-token.ts).
 *
 * Public on purpose: the phone at the gate has no session. The token is checked
 * before the record is read, and an unknown or wrong code gets the same page
 * saying the sheet could not be confirmed, so the address cannot be used to test
 * whether a document exists.
 */
export async function verifyPage(request: FastifyRequest, reply: FastifyReply) {
  const params = parse(verifyParamsSchema, request.params)
  const query = parse(verifyQuerySchema, request.query)
  // The narrowing is what lets the reader take a kind it knows: a wrong code is
  // never handed to the query at all.
  const kind = params.kind
  const page = verify.tokenAccepted(kind, params.ref, params.token)
    ? await verify.verification(kind, params.ref)
    : undefined
  return reply
    .status(200)
    .header('content-type', 'text/html; charset=utf-8')
    .header('cache-control', 'no-store')
    .send(verify.renderVerifyHtml(page, query.lang))
}
