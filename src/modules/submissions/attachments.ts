/**
 * The permit scan (plan section 8.1: the paper permit is photographed at the
 * desk and attached to the dispatch it belongs to).
 *
 * Why the scan hangs off the submission and not only off the movement: the paper
 * arrives with the dispatch, before anyone has approved it. When the submission
 * is already approved the scan is attached to the movement instead, because that
 * is the record that will be looked at years later; the attachments table's
 * CHECK keeps exactly one of the two set.
 *
 * The bytes go to disk under a generated name (src/lib/uploads.ts) and the row
 * keeps the sha256, so a scan can be proven unmodified later.
 */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { queryOne } from '../../db/pool.js'
import { errors } from '../../lib/errors.js'
import { extensionFor, storeBytes } from '../../lib/uploads.js'
import type { AuthContext } from '../../types/fastify.js'
import * as repo from './repository.js'

/** 10 MB: a phone photo of an A5 permit, with room to spare. */
export const MAX_SCAN_BYTES = 10 * 1024 * 1024

export type UploadedScan = {
  id: string
  kind: string
  byteSize: number
  relativePath: string
  sha256: string
}

export async function uploadPermitScan(
  auth: AuthContext,
  submissionId: string,
  upload: { bytes: Buffer; mimeType: string },
): Promise<UploadedScan> {
  const submission = await repo.findById(submissionId)
  if (!submission) throw errors.notFound('submission')

  // A storekeeper may only attach to their own dispatch, in a chamber they are
  // assigned to; an admin may attach to any. Same rule the submission itself
  // follows, so the two cannot drift apart.
  if (auth.role === 'storekeeper') {
    if (submission.storekeeperUserId !== auth.userId) throw errors.notFound('submission')
    if (!(await repo.isAssigned(auth.userId, submission.warehouseId))) {
      throw errors.warehouseNotAssigned(submission.warehouseId, submission.warehouseCode)
    }
  }

  const extension = extensionFor(upload.mimeType)
  if (!extension) throw errors.badRequest('A permit scan must be a photo (jpeg, png, heic, webp) or a PDF')
  if (upload.bytes.length === 0) throw errors.badRequest('The uploaded file is empty')
  if (upload.bytes.length > MAX_SCAN_BYTES) throw errors.badRequest('The permit scan is larger than 10 MB')

  const { relativePath, sha256 } = await storeBytes(upload.bytes, extension)

  const row = await queryOne<UploadedScan>(
    `INSERT INTO attachments (movement_id, submission_id, kind, relative_path, mime_type, byte_size, sha256, uploaded_by, immutable)
     VALUES ($1, $2, 'permit_scan', $3, $4, $5, $6, $7, true)
     RETURNING id, kind, byte_size AS "byteSize", relative_path AS "relativePath", encode(sha256, 'hex') AS "sha256"`,
    [
      submission.movementId,
      submission.movementId ? null : submission.id,
      relativePath,
      upload.mimeType,
      upload.bytes.length,
      sha256,
      auth.userId,
    ],
  )
  return row!
}

/** POST /submissions/:id/attachments - one file, field name "file". */
export async function uploadAttachment(
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply,
) {
  const part = await request.file({ limits: { fileSize: MAX_SCAN_BYTES, files: 1 } })
  if (!part) throw errors.badRequest('Attach one file in the "file" field')
  const bytes = await part.toBuffer()
  const result = await uploadPermitScan(request.auth!, request.params.id, { bytes, mimeType: part.mimetype })
  return reply.status(201).send(result)
}
