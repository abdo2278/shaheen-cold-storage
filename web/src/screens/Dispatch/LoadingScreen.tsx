/**
 * The screen before there is anything to dispatch against: the read in flight, the
 * saved snapshot with its age, the refusal, or an empty store.
 *
 * No answer is not an empty store, and the screen says which of the four it is.
 */
import { useTranslation } from 'react-i18next'
import { StepBar } from './StepBar'
import { snapshotClock } from '../../snapshot'
import { ItemField } from './ItemField'
import type { DispatchState } from './types'

export function LoadingScreen({ s }: { s: DispatchState }) {
  const { t } = useTranslation()
  const { stock } = s
  const { load, records, snapshotAt, setAttempt } = stock

  return (
    <div className="screen screen-dispatch">
      <h1>{t('dispatch.title')}</h1>
      <StepBar step={1} />

      {load === 'loading' && (
        <>
          <p className="muted">{t('dispatch.loading')}</p>
          <div className="list" aria-hidden="true">
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
          </div>
        </>
      )}

      {snapshotAt !== null && (
        /* The numbers are the last read, not now. He has to be able to see that
           before he dispatches against them. */
        <div className="notice" role="status">
          {t('dispatch.snapshot', { time: snapshotClock(snapshotAt) })}
        </div>
      )}

      {load === 'error' && (
        <div className="error-state">
          <div className="error-title">{t('dispatch.errorTitle')}</div>
          <p>{t('dispatch.errorBody')}</p>
          <p>{t('dispatch.noSnapshot')}</p>
          <button type="button" className="tap tap-secondary" onClick={() => setAttempt((n) => n + 1)}>
            {t('dispatch.retry')}
          </button>
        </div>
      )}

      {load === 'ready' && records.length === 0 && (
        <div className="empty">
          <div className="empty-title">{t('dispatch.none')}</div>
          <p>{t('dispatch.noneHint')}</p>
        </div>
      )}
    </div>
  )
}

/** The item step: the field, and every item that holds stock. */
export function ItemStep({ s }: { s: DispatchState }) {
  const { t } = useTranslation()
  const { stock } = s
  const { snapshotAt } = stock

  return (
    <div className="screen screen-dispatch" onKeyDown={s.keys.onKeyDown}>
      <h1>{t('dispatch.title')}</h1>
      {snapshotAt === null ? null : (
        <div className="notice" role="status">
          {t('dispatch.snapshot', { time: snapshotClock(snapshotAt) })}
        </div>
      )}
      <p className="muted">{t('dispatch.chooseItem')}</p>
      <ItemField s={s} showAll />
    </div>
  )
}
