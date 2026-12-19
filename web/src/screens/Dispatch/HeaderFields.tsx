/**
 * The paper's own fields: where it went, who took it, and the permit number.
 *
 * The receiver is a name he types and the destination is a place he picks, and
 * both are remembered on the device so a repeat trip is not retyped.
 */
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Camera, Download, Trash2 } from 'lucide-react'
import { formatFileSize } from '../../lib/compress-image'
import type { DispatchState } from './types'

export function HeaderFields({ s }: { s: DispatchState }) {
  const { t } = useTranslation()
  const { stock, submit, refs, arabic } = s
  const photoInputRef = useRef<HTMLInputElement | null>(null)

  return (
    <>
      <label className="card">
        <span className="label">
          {t('dispatch.destination')}
          <span className="field-required" aria-hidden="true">
            {' *'}
          </span>
        </span>
        <select
          aria-required="true"
          ref={refs.destination}
          className="tap tap-input"
          value={submit.destinationId}
          onChange={(event) => submit.setDestinationId(event.target.value)}
        >
          <option value="">{t('dispatch.destinationNone')}</option>
          {stock.destinations.map((destination) => (
            <option key={destination.id} value={destination.id}>
              {arabic ? destination.nameAr : (destination.nameEn ?? destination.nameAr)}
            </option>
          ))}
        </select>
      </label>

      <label className="card">
        <span className="label">{t('dispatch.receiver')}</span>
        <input
          className="tap tap-input"
          inputMode="text"
          autoComplete="off"
          placeholder={t('dispatch.receiverHint')}
          value={submit.receiver}
          onChange={(event) => submit.setReceiver(event.target.value)}
        />
      </label>

      <label className="card">
        <span className="label">
          {t('dispatch.permit')}
          <span className="field-required" aria-hidden="true">
            {' *'}
          </span>
        </span>
        <span className="inline-note">{t('dispatch.permitWhy')}</span>
        <input
          aria-required="true"
          className="tap tap-input"
          inputMode="text"
          autoComplete="off"
          placeholder={t('dispatch.permitHint')}
          value={submit.permit}
          onChange={(event) => submit.setPermit(event.target.value)}
        />
      </label>

      <div className="card dispatch-photo-card">
        <div className="row-between">
          <span className="label">
            {t('dispatch.photoLabel')} <span className="inline-note">({t('common.optional')})</span>
          </span>
          {submit.photo !== null && (
            <span className="inline-note" dir="ltr">
              {formatFileSize(submit.photo.byteSize)}
            </span>
          )}
        </div>
        <span className="inline-note">{t('dispatch.photoHint')}</span>
        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          aria-label={t('dispatch.photoTake')}
          onChange={(event) => {
            const file = event.target.files?.[0] ?? null
            event.target.value = ''
            void submit.pickPhoto(file)
          }}
        />
        {submit.photo !== null && (
          <div className="dispatch-photo-preview">
            <img src={submit.photo.previewUrl} alt={t('dispatch.photoLabel')} className="dispatch-photo-img" />
          </div>
        )}
        {submit.photoError !== '' && (
          <div className="pill pill-off" role="alert">
            {submit.photoError}
          </div>
        )}
        <div className="dispatch-photo-actions">
          <button
            type="button"
            className="tap tap-secondary"
            disabled={submit.photoBusy}
            onClick={() => photoInputRef.current?.click()}
          >
            <Camera size={18} aria-hidden="true" />
            {submit.photoBusy
              ? t('dispatch.photoCompressing')
              : submit.photo !== null
                ? t('dispatch.photoChange')
                : t('dispatch.photoTake')}
          </button>
          {submit.photo !== null && (
            <>
              <a
                className="btn btn-ghost btn-sm"
                href={submit.photo.previewUrl}
                download={`permit-${(submit.permit.trim() || 'scan').replace(/[^\w-]+/g, '-')}.jpg`}
              >
                <Download size={16} aria-hidden="true" />
                {t('dispatch.photoSave')}
              </a>
              <button type="button" className="btn btn-ghost btn-sm" onClick={submit.clearPhoto}>
                <Trash2 size={16} aria-hidden="true" />
                {t('dispatch.photoRemove')}
              </button>
            </>
          )}
        </div>
      </div>
    </>
  )
}
