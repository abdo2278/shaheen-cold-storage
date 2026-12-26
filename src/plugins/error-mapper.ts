/**
 * The one error mapper (plan section 3.4, step 9; section 7.1 and 7.2).
 *
 * Every failure leaves the API in the same shape:
 *
 *     { "error": { "code", "message", "details", "requestId" } }
 *
 * Nothing else in the codebase builds an error response. That is the point: the
 * phone has one parser, and a new endpoint cannot invent a second shape.
 */
import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { AppError, errorForPgCode } from '../lib/errors.js'

type ErrorBody = {
  error: {
    code: string
    message: string
    details: Record<string, unknown> | null
    requestId: string
  }
}

/**
 * Constraint names that carry a business rule (plan section 5.5). Services check
 * for these cases first and throw the friendly error; this map is the backstop
 * for the race where two requests pass the check at the same moment and the
 * database is the one that says no.
 */
const UNIQUE_CONSTRAINT_CODES: Record<string, { code: string; message: string }> = {
  users_username_key: { code: 'USERNAME_TAKEN', message: 'That username is already taken' },
  items_code_key: { code: 'ITEM_CODE_TAKEN', message: 'That item code is already taken' },
  warehouses_code_key: { code: 'WAREHOUSE_CODE_TAKEN', message: 'That chamber code is already taken' },
  item_shelf_life_item_id_effective_from_key: {
    code: 'SHELF_LIFE_OVERLAP',
    message: 'A shelf-life version already exists for that effective date',
  },
}

/** SQLSTATE codes that mean "the database is not there", not "your request was wrong". */
const CONNECTION_ERROR_CODES = new Set(['ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', '08000', '08003', '08006', '57P01'])

export function registerErrorMapper(app: FastifyInstance): void {
  app.setErrorHandler((error: FastifyError, request: FastifyRequest, reply: FastifyReply) => {
    const requestId = request.id

    const send = (statusCode: number, code: string, message: string, details: Record<string, unknown> | null) => {
      const body: ErrorBody = { error: { code, message, details, requestId } }
      reply.status(statusCode).send(body)
    }

    if (error instanceof AppError) {
      // A 4xx is the client's problem and is not worth an error log line; a 5xx
      // is ours and gets one, with the request id that ties it to the phone's
      // report.
      if (error.statusCode >= 500) {
        request.log.error({ err: error, code: error.code }, 'request failed')
      } else {
        request.log.info({ code: error.code, details: error.details }, 'request refused')
      }
      send(error.statusCode, error.code, error.message, error.details ?? null)
      return
    }

    // Fastify's own schema validation, if a route ever uses a JSON schema
    // instead of zod. Same 422 shape, so the client sees no difference.
    if (Array.isArray(error.validation)) {
      const fields = error.validation.map((item) => ({
        path: item.instancePath.replace(/^\//, '').replace(/\//g, '.') || 'body',
        message: item.message ?? 'is invalid',
      }))
      send(422, 'VALIDATION_FAILED', 'One or more fields are invalid', { fields })
      return
    }

    const pgCode = (error as { code?: string }).code

    if (pgCode === '23505') {
      const constraint = (error as { constraint?: string }).constraint ?? ''
      const known = UNIQUE_CONSTRAINT_CODES[constraint]
      if (known) {
        send(409, known.code, known.message, { constraint })
        return
      }
      request.log.error({ err: error }, 'unmapped unique constraint violation')
      send(409, 'CONFLICT', 'That record already exists', { constraint })
      return
    }

    if (pgCode === '23503') {
      send(422, 'VALIDATION_FAILED', 'One or more fields refer to a record that does not exist', {
        fields: [{ path: 'reference', message: 'related record not found' }],
      })
      return
    }

    if (pgCode === '23514') {
      send(422, 'VALIDATION_FAILED', 'A value breaks a rule the database enforces', {
        constraint: (error as { constraint?: string }).constraint ?? null,
      })
      return
    }

    // A permission the database refused, or a table, column or function this
    // build expects and the database does not have. All are the operator's to
    // fix, and all used to arrive as "Something went wrong on the server" with
    // the reason only in the log. The sentence stays in English (it goes to the
    // log and to whoever runs the database); the screen speaks the code. The
    // column and table names travel into the log line, so a missing
    // `permits.origin` is named instead of guessed at.
    const named = errorForPgCode(pgCode, {
      table: (error as { table?: string }).table,
      column: (error as { column?: string }).column,
      routine: (error as { routine?: string }).routine,
    })
    if (named !== null) {
      request.log.error({ err: error, code: named.code }, 'database refused the statement')
      send(named.statusCode, named.code, named.message, named.details ?? null)
      return
    }

    if (pgCode !== undefined && CONNECTION_ERROR_CODES.has(pgCode)) {
      request.log.error({ err: error }, 'database is not reachable')
      send(503, 'DB_UNAVAILABLE', 'The database is not reachable', null)
      return
    }

    if (error.statusCode === 400) {
      send(400, 'BAD_REQUEST', error.message || 'Malformed request', null)
      return
    }

    if (error.statusCode === 413) {
      send(413, 'FILE_TOO_LARGE', 'That file is too large', null)
      return
    }

    if (error.statusCode === 415) {
      send(415, 'UNSUPPORTED_MEDIA', 'That file type is not accepted', null)
      return
    }

    // A limit that tripped. @fastify/rate-limit raises a plain error carrying
    // statusCode 429 and no code of ours, so without this branch the phone was
    // told the server had broken instead of being told to slow down - and a
    // client that retries a 500 does exactly what the limit exists to stop.
    if (error.statusCode === 429) {
      send(429, 'RATE_LIMITED', 'Too many attempts. Wait a few minutes and try again.', null)
      return
    }

    // Anything else is a bug. Log it with the request id and tell the client
    // only that id: the message may contain a query or a path we do not want to
    // hand out.
    request.log.error({ err: error }, 'unhandled error')
    send(500, 'INTERNAL', 'Something went wrong on the server', null)
  })

  app.setNotFoundHandler((request: FastifyRequest, reply: FastifyReply) => {
    const body: ErrorBody = {
      error: {
        code: 'NOT_FOUND',
        message: `No route for ${request.method} ${request.url}`,
        details: null,
        requestId: request.id,
      },
    }
    reply.status(404).send(body)
  })
}
