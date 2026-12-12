/** Controllers for النسخ الاحتياطي. */
import { createReadStream } from 'node:fs'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { parse } from '../../lib/validate.js'
import { backupIdParamsSchema, listBackupsQuerySchema } from './schema.js'
import * as service from './service.js'
import * as checks from './checks.js'

export async function list(request: FastifyRequest, reply: FastifyReply) {
  const query = parse(listBackupsQuerySchema, request.query)
  return reply.status(200).send({ data: await service.list(query.limit) })
}

export async function create(request: FastifyRequest, reply: FastifyReply) {
  return reply.status(201).send(await service.runBackup(request.auth!, 'manual'))
}

/**
 * The state of the copies, for the screen and for a monitor: how old the newest
 * one is, whether the run after it failed, where the second copy went, and the
 * last restore drill. It carries a file path, so it is the admin's, not public
 * like /health.
 */
export async function status(_request: FastifyRequest, reply: FastifyReply) {
  const [state, checks] = await Promise.all([service.state(), service.listChecks(10)])
  return reply.status(200).send({ ...state, checks })
}

/**
 * Proves a copy restores: loads the newest one (or the one asked for) into a
 * scratch database, compares every table's row count and digest, and drops the
 * scratch database whatever happened. Answers with the recorded check row.
 */
export async function check(request: FastifyRequest<{ Body?: { backupId?: string } }>, reply: FastifyReply) {
  await service.assertNotRunning()
  const outcome = await checks.runCheck({
    backupId: request.body?.backupId,
    actorId: request.auth?.userId ?? null,
  })
  // 200 either way: a drill that failed is an answer the screen shows, not an
  // error the client has to translate.
  return reply.status(200).send(outcome)
}

/**
 * The copy itself. It is streamed rather than read into memory: a copy of a
 * workshop database is small, but nothing here should depend on that staying
 * true.
 */
export async function download(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const { id } = parse(backupIdParamsSchema, request.params)
  const { row, path } = await service.openFile(id)
  return reply
    .status(200)
    .header('content-type', 'application/gzip')
    .header('content-disposition', `attachment; filename="${row.fileName ?? 'backup.sql.gz'}"`)
    .header('cache-control', 'no-store')
    .send(createReadStream(path))
}
