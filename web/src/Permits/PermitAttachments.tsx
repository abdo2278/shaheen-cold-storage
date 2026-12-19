/**
 * Paper-permit photos attached to one permit: shows uploaded scans inline and
 * lets storekeepers/admins attach a new compressed photo directly from the
 * permit drawer.
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Camera, ExternalLink } from 'lucide-react'
import {
  fetchPermitAttachmentBlob,
  fetchPermitAttachments,
  uploadPermitAttachment,
  type PermitAttachment,
} from '../api'
import { compressPermitPhoto, formatFileSize } from '../lib/compress-image'
import { Button, formatDateTime, useToast } from '../ui'

interface LoadedAttachment extends PermitAttachment {
  objectUrl: string | null
}

export function PermitAttachments({ permitId, canUpload }: { permitId: string; canUpload: boolean }) {
  const { t } = useTranslation()
  const { show } = useToast()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [items, setItems] = useState<LoadedAttachment[]>([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reloadTick, setReloadTick] = useState(0)

  useEffect(() => {
    let active = true
    const createdUrls: string[] = []
    setLoading(true)
    setError(null)

    void fetchPermitAttachments(permitId)
      .then(async (rows) => {
        if (!active) return
        const loaded = await Promise.all(
          rows.map(async (row): Promise<LoadedAttachment> => {
            if (!row.mimeType.startsWith('image/')) return { ...row, objectUrl: null }
            try {
              const blob = await fetchPermitAttachmentBlob(permitId, row.id)
              const url = URL.createObjectURL(blob)
              createdUrls.push(url)
              return { ...row, objectUrl: url }
            } catch {
              return { ...row, objectUrl: null }
            }
          }),
        )
        if (!active) {
          for (const url of createdUrls) URL.revokeObjectURL(url)
          return
        }
        setItems(loaded)
      })
      .catch(() => {
        if (active) setError(t('permits.attachments.loadError'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      for (const url of createdUrls) URL.revokeObjectURL(url)
    }
  }, [permitId, reloadTick, t])

  async function onPick(file: File | null) {
    if (file === null) return
    setUploading(true)
    setError(null)
    try {
      const compressed = await compressPermitPhoto(file)
      try {
        await uploadPermitAttachment(permitId, compressed.file)
        show(t('permits.attachments.uploaded'))
        setReloadTick((tick) => tick + 1)
      } finally {
        URL.revokeObjectURL(compressed.previewUrl)
      }
    } catch {
      setError(t('permits.attachments.uploadError'))
    } finally {
      setUploading(false)
    }
  }

  return (
    <section className="permit-attachments" aria-label={t('permits.attachments.title')}>
      <div className="row-between">
        <h3 className="sub-title">{t('permits.attachments.title')}</h3>
        {canUpload && (
          <>
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null
                event.target.value = ''
                void onPick(file)
              }}
            />
            <Button
              variant="ghost"
              size="sm"
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
            >
              <Camera size={14} aria-hidden="true" />
              {uploading ? t('permits.attachments.uploading') : t('permits.attachments.add')}
            </Button>
          </>
        )}
      </div>

      {error !== null && <p className="form-error">{error}</p>}
      {!loading && items.length === 0 && <p className="inline-note">{t('permits.attachments.empty')}</p>}

      {items.length > 0 && (
        <ul className="permit-scan-grid">
          {items.map((item) => (
            <li key={item.id} className="permit-scan-card">
              {item.objectUrl !== null ? (
                <a href={item.objectUrl} target="_blank" rel="noreferrer" className="permit-scan-link">
                  <img src={item.objectUrl} alt={t('permits.attachments.title')} className="permit-scan-img" />
                </a>
              ) : (
                <div className="permit-scan-file">
                  <ExternalLink size={16} aria-hidden="true" />
                  <span>{item.mimeType}</span>
                </div>
              )}
              <div className="permit-scan-meta">
                <span dir="ltr">{formatFileSize(item.byteSize)}</span>
                <span dir="ltr">{formatDateTime(item.uploadedAt)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
