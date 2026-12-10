/**
 * The company logo (plan section 7.21: the identity is data, and the owner sets
 * it once).
 *
 * The logo is the one setting that is a file rather than a word, so it gets its
 * own small path: the bytes go to the uploads folder under a generated name
 * (lib/uploads.ts), the settings row keeps the relative path, and every printed
 * page reads the bytes back and carries them inside the PDF as a data URI.
 *
 * Two refusals worth having: an SVG, because a printout is not a place to run
 * somebody's markup, and anything over 2 MB, because a header band at 14 mm does
 * not need a camera-sized photograph and the whole file is copied into every PDF
 * the system prints.
 */
import { withTransaction } from '../../db/pool.js'
import { appendAudit } from '../../plugins/audit.js'
import { loadCompany, logoDataUri, COMPANY_KEYS, type CompanyIdentity } from '../../lib/company.js'
import { errors } from '../../lib/errors.js'
import { extensionFor, readStored, storeBytes } from '../../lib/uploads.js'
import type { AuthContext } from '../../types/fastify.js'
import * as repo from './repository.js'

/** 2 MB: a mark printed at 14 mm, with room for a generous source image. */
export const MAX_LOGO_BYTES = 2 * 1024 * 1024

const LOGO_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp']

/** Stores the bytes, points the setting at them, and returns the new identity. */
export async function uploadLogo(
  actor: AuthContext,
  upload: { bytes: Buffer; mimeType: string },
): Promise<CompanyIdentity> {
  if (!LOGO_MIME_TYPES.includes(upload.mimeType)) {
    throw errors.validationFailed([
      { path: 'file', message: 'the logo must be a PNG, a JPEG or a WebP image' },
    ])
  }
  if (upload.bytes.length === 0) throw errors.badRequest('The uploaded file is empty')
  if (upload.bytes.length > MAX_LOGO_BYTES) {
    throw errors.badRequest('The logo is larger than 2 MB')
  }

  const extension = extensionFor(upload.mimeType)
  if (extension === undefined) throw errors.badRequest('The logo must be an image')
  const { relativePath } = await storeBytes(upload.bytes, extension)

  // The path is written straight through the repository rather than through the
  // settings service: `company.logoPath` is locked, so it cannot be typed by a
  // caller, and this is the one place that is allowed to set it.
  const before = await repo.findByKey(COMPANY_KEYS.logoPath)
  await withTransaction(async (tx) => {
    await repo.upsert(tx, COMPANY_KEYS.logoPath, relativePath, actor.userId)
    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'settings.updated',
      entity: 'setting',
      entityId: COMPANY_KEYS.logoPath,
      before: { value: before?.value ?? '' },
      after: { value: relativePath, byteSize: upload.bytes.length, mimeType: upload.mimeType },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })
  })

  return loadCompany()
}

/** The stored path of the logo, if one is set. */
export async function currentPath(): Promise<string> {
  const row = await repo.findByKey(COMPANY_KEYS.logoPath)
  return typeof row?.value === 'string' ? row.value : ''
}

/** The bytes, read back through the same path the paper uses. */
export async function storedLogo(): Promise<{ bytes: Buffer; mimeType: string } | undefined> {
  const path = await currentPath()
  if (path === '') return undefined
  const mimeType = path.toLowerCase().endsWith('.png')
    ? 'image/png'
    : path.toLowerCase().endsWith('.webp')
      ? 'image/webp'
      : 'image/jpeg'
  if (logoDataUri(path) === null) return undefined
  return { bytes: await readStored(path), mimeType }
}
