/**
 * Stopping an item, behind a question.
 *
 * An item that is stopped disappears from every picker and from the list unless
 * the switch above shows the stopped ones, so it is worth one confirmation.
 */
import { useTranslation } from 'react-i18next'
import { Button } from '../ui'
import type { ItemDetail } from './useItemDetail'

export function StopDialog({ detail }: { detail: ItemDetail }) {
  const { t } = useTranslation()
  const { confirmOff, selected, offProblem, busy, stopItem, setConfirmOff } = detail
  if (!confirmOff || selected === null) return null

  return (
    <div className="dialog" role="dialog" aria-modal="true">
      <div className="panel panel-narrow">
        <div className="panel-head">
          <span className="panel-title">{t('items.off.title')}</span>
        </div>
        <div className="panel-body stack-12">
          <p className="muted flush">{t('items.off.body')}</p>
          {offProblem !== null && <p className="form-error">{offProblem}</p>}
          <div className="row-actions">
            <Button variant="danger" type="button" disabled={busy} onClick={() => void stopItem()}>
              {t('items.off.confirm')}
            </Button>
            <Button variant="ghost" type="button" onClick={() => setConfirmOff(false)}>
              {t('common.cancel')}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
