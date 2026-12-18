/**
 * The primary action, pinned above the tab bar: the form is taller than a phone
 * screen, and the button has to be in reach of a gloved thumb while the cards
 * scroll underneath it.
 *
 * The confirmation lives on the button itself for a moment, so nothing floats over
 * the form and nothing he is reading or about to tap is ever covered.
 */
import { useTranslation } from 'react-i18next'
import type { DispatchState } from './types'

export function ActionBar({ s }: { s: DispatchState }) {
  const { t } = useTranslation()
  const { submit, onOpenOutbox } = s
  const { saved, failure, canSubmit, submit: send } = submit

  return (
    <div className="actionbar">
      {saved === 'queued' && <p className="pill pill-queued">{t('dispatch.queuedOffline')}</p>}
      {saved === 'failed' && (
        <div className="pill pill-off dispatch-failed" role="alert">
          <span>
            {t('dispatch.notRecorded')}
            {failure !== '' ? ` · ${failure}` : ''}
          </span>
          <button type="button" className="link-btn" onClick={onOpenOutbox}>
            {t('dispatch.openOutbox')}
          </button>
        </div>
      )}
      <button
        type="button"
        className={saved === 'sent' ? 'tap tap-primary submit-sticky is-done' : 'tap tap-primary submit-sticky'}
        disabled={!canSubmit}
        onClick={() => void send()}
      >
        {saved === 'sent' ? `\u2713 ${t('dispatch.recorded')}` : t('dispatch.submit')}
      </button>
    </div>
  )
}
