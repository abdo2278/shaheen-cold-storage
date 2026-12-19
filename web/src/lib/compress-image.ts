/**
 * Client-side photo compression for paper permit scans.
 *
 * Phone cameras produce 4-12 MB photos; resizing to at most 1200px on the
 * longest edge and re-encoding as JPEG (~0.78 quality) brings a permit scan
 * down to ~150-250 KB while keeping handwritten permit numbers legible.
 */

export interface CompressedPhoto {
  blob: Blob
  file: File
  previewUrl: string
  width: number
  height: number
  byteSize: number
}

export async function compressPermitPhoto(
  input: File,
  maxEdge = 1200,
  quality = 0.78,
): Promise<CompressedPhoto> {
  const objectUrl = URL.createObjectURL(input)
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error('Could not decode image'))
      img.src = objectUrl
    })

    const naturalW = image.naturalWidth || image.width
    const naturalH = image.naturalHeight || image.height
    const scale = Math.min(1, maxEdge / Math.max(naturalW, naturalH, 1))
    const width = Math.max(1, Math.round(naturalW * scale))
    const height = Math.max(1, Math.round(naturalH * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (ctx === null) {
      throw new Error('Canvas 2D context unavailable')
    }
    ctx.drawImage(image, 0, 0, width, height)

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result !== null) resolve(result)
          else reject(new Error('Image compression failed'))
        },
        'image/jpeg',
        quality,
      )
    })

    const baseName = input.name.replace(/\.[^.]+$/, '') || 'permit-scan'
    const file = new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' })
    const previewUrl = URL.createObjectURL(blob)
    return {
      blob,
      file,
      previewUrl,
      width,
      height,
      byteSize: blob.size,
    }
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${Math.round(kb)} KB`
  return `${(kb / 1024).toFixed(1)} MB`
}
