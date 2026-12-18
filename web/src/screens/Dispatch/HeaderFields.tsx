/**
 * The paper's own fields: where it went, who took it, and the permit number.
 *
 * The receiver is a name he types and the destination is a place he picks, and
 * both are remembered on the device so a repeat trip is not retyped.
 */
import { useTranslation } from 'react-i18next'
import type { DispatchState } from './types'

export function HeaderFields({ s }: { s: DispatchState }) {
  const { t } = useTranslation()
  const { stock, submit, refs, arabic } = s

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
    </>
  )
}
