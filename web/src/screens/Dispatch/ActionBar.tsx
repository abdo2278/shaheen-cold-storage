/**
 * The primary action, pinned above the tab bar: the form is taller than a phone
 * screen, and the button has to be in reach of a gloved thumb while the cards
 * scroll underneath it.
 *
 * The confirmation lives on the button itself for a moment, so nothing floats over
 * the form and nothing he is reading or about to tap is ever covered.
 */
import { useTranslation } from 'react-i18next'
import { formatQty } from './helpers'
import type { DispatchState } from './types'

export function ActionBar({ s }: { s: DispatchState }) {
  const { t } = useTranslation()
  const { submit, onOpenOutbox } = s
  const { saved, failure, canSubmit, sending, submit: send } = submit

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
      {/* What the button does, in one line under it: a button that changes stock
          says how much, and what gets written. */}
      {s.entry.lines.length > 0 && (
        <p className="inline-note dispatch-consequence">
          {t('dispatch.consequence', { qty: formatQty(s.entry.dispatchTotal), lines: s.entry.lines.length })}
        </p>
      )}
      {/* Disabled while the answer is in flight: a second press used to make a
          second permit, because each press built its own client uuid. */}
      <button
        type="button"
        className={saved === 'sent' ? 'tap tap-primary submit-sticky is-done' : 'tap tap-primary submit-sticky'}
        disabled={!canSubmit || sending}
        aria-busy={sending}
        onClick={() => void send()}
      >
        {sending
          ? t('dispatch.sending')
          : saved === 'sent'
            ? `\u2713 ${t('dispatch.recorded')}`
            : t('dispatch.submit')}
      </button>
    </div>
  )
}
