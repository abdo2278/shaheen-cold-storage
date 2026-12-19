/**
 * Paper-permit scans attached directly to a permit.
 *
 * Uses the same storage rules as submission attachments (generated filename
 * under UPLOAD_DIR, sha256 recorded in Postgres, max 10 MB, photo or PDF).
 */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { query, queryOne } from '../../db/pool.js'
import { errors } from '../../lib/errors.js'
import { extensionFor, readStored, storeBytes } from '../../lib/uploads.js'
import * as service from './service.js'

export const MAX_PERMIT_SCAN_BYTES = 10 * 1024 * 1024

export type PermitAttachmentRow = {
  id: string
  kind: string
  mimeType: string
  byteSize: number
  sha256: string
  uploadedAt: string
}

/** POST /permits/:id/attachments - one file, field name "file". */
export async function uploadAttachment(
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply,
) {
  await service.getForActor(request.auth!, request.params.id)
  const part = await request.file({ limits: { fileSize: MAX_PERMIT_SCAN_BYTES, files: 1 } })
  if (!part) throw errors.badRequest('Attach one file in the "file" field')
  const bytes = await part.toBuffer()

  const extension = extensionFor(part.mimetype)
  if (!extension) throw errors.badRequest('A permit scan must be a photo (jpeg, png, heic, webp) or a PDF')
  if (bytes.length === 0) throw errors.badRequest('The uploaded file is empty')
  if (bytes.length > MAX_PERMIT_SCAN_BYTES) throw errors.badRequest('The permit scan is larger than 10 MB')

  const { relativePath, sha256 } = await storeBytes(bytes, extension)
  const row = await queryOne<PermitAttachmentRow>(
    `INSERT INTO attachments (permit_id, kind, relative_path, mime_type, byte_size, sha256, uploaded_by, immutable)
     VALUES ($1, 'permit_scan', $2, $3, $4, $5, $6, true)
     RETURNING id, kind, mime_type AS "mimeType", byte_size AS "byteSize",
               encode(sha256, 'hex') AS "sha256", uploaded_at AS "uploadedAt"`,
    [request.params.id, relativePath, part.mimetype, bytes.length, sha256, request.auth!.userId],
  )
  return reply.status(201).send(row!)
}

/** GET /permits/:id/attachments - list scans attached to this permit. */
export async function listAttachments(
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply,
) {
  await service.getForActor(request.auth!, request.params.id)
  const rows = await query<PermitAttachmentRow>(
    `SELECT id, kind, mime_type AS "mimeType", byte_size AS "byteSize",
            encode(sha256, 'hex') AS "sha256", uploaded_at AS "uploadedAt"
       FROM attachments
      WHERE permit_id = $1
      ORDER BY uploaded_at DESC`,
    [request.params.id],
  )
  return reply.status(200).send({ data: rows })
}

/** GET /permits/:id/attachments/:attachmentId - stream the stored scan bytes. */
export async function getAttachment(
  request: FastifyRequest<{ Params: { id: string; attachmentId: string } }>,
  reply: FastifyReply,
) {
  await service.getForActor(request.auth!, request.params.id)
  const row = await queryOne<{ relativePath: string; mimeType: string }>(
    `SELECT relative_path AS "relativePath", mime_type AS "mimeType"
       FROM attachments
      WHERE id = $1 AND permit_id = $2`,
    [request.params.attachmentId, request.params.id],
  )
  if (row === undefined) throw errors.notFound('attachment')
  const bytes = await readStored(row.relativePath)
  return reply
    .status(200)
    .header('content-type', row.mimeType)
    .header('cache-control', 'private, max-age=3600')
    .send(bytes)
}
