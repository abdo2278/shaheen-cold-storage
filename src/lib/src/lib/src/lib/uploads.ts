/**
 * Files on disk (plan section 5.6: the database keeps the metadata, the bytes
 * live in a folder and are addressed by a relative path).
 *
 * Two rules this file enforces:
 *   - the name on disk is generated, never the name the phone sent, so a
 *     filename can never escape the uploads folder or overwrite another file;
 *   - every write returns the sha256 of the bytes it wrote, which is what the
 *     attachments table stores and what the audit trail can be checked against.
 */
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { env } from '../config/env.js'

export function uploadsRoot(): string {
  return env.UPLOAD_DIR
}

export function absolutePath(relativePath: string): string {
  return join(uploadsRoot(), relativePath)
}

/**
 * Writes the bytes under a generated name inside a year/month folder and returns
 * the relative path plus the sha256.
 */
export async function storeBytes(bytes: Buffer, extension: string): Promise<{ relativePath: string; sha256: Buffer }> {
  const now = new Date()
  const year = String(now.getUTCFullYear())
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  const safeExtension = extension.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'bin'
  const relativePath = join(year, month, `${randomUUID()}.${safeExtension}`)
  const target = absolutePath(relativePath)
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, bytes)
  return { relativePath, sha256: createHash('sha256').update(bytes).digest() }
}

export async function readStored(relativePath: string): Promise<Buffer> {
  return readFile(absolutePath(relativePath))
}

/** Maps an accepted upload mime type to the extension used on disk. */
export function extensionFor(mimeType: string): string | undefined {
  switch (mimeType) {
    case 'image/jpeg':
      return 'jpg'
    case 'image/png':
      return 'png'
    case 'image/heic':
      return 'heic'
    case 'image/webp':
      return 'webp'
    case 'application/pdf':
      return 'pdf'
    default:
      return undefined
  }
}
