/**
 * The bell in the header (plan section 8).
 *
 * The count is what the server derives when the screen opens; dismissing an item
 * hides it for this user only, and the next read from the server leaves it out
 * because the dismissal is stored against their account.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { dismissNotification, fetchNotifications, type NotificationView } from './api'

function clockOf(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `\u2066${hh}:${mm}\u2069`
}

function detailOf(item: NotificationView, t: (key: string, options?: Record<string, unknown>) => string): string {
  const shared = { item: item.itemNameAr, chamber: item.warehouseNameAr }

  if (item.source === 'at_or_below_minimum') {
    return t('bell.detail.minimum', { ...shared, qty: item.qty ?? 0, min: item.minQty ?? 0 })
  }
  if (item.source === 'zero_in_chamber') {
    return t('bell.detail.zero', shared)
  }
  if (item.source === 'expiring') {
    return t('bell.detail.expiring', { ...shared, qty: item.qty ?? 0, days: item.daysRemaining ?? 0 })
  }
  if (item.source === 'permit_pending') {
    return t('bell.detail.permitPending', {
      no: item.permitNo ?? '',
      days: item.waitingDays ?? 0,
      lines: item.lineCount ?? 0,
    })
  }
  if (item.source === 'permit_rejected') {
    return t('bell.detail.permitRejected', { no: item.permitNo ?? '', reason: item.reason ?? '' })
  }
  if (item.source === 'account_locked') {
    return t('bell.detail.accountLocked', { username: item.username ?? '', until: clockOf(item.lockedUntil) })
  }
  return t('bell.detail.negative', { ...shared, qty: item.qty ?? 0 })
}

export function Bell({ onGo }: { onGo: (item: NotificationView) => void }) {
  const { t } = useTranslation()
  const [items, setItems] = useState<NotificationView[]>([])
  const [open, setOpen] = useState(false)

  useEffect(() => {
    let alive = true
    void fetchNotifications()
      .then((result) => {
        if (alive) setItems(result.items)
      })
      .catch(() => {
        // A bell that cannot reach the server is silent rather than an error
        // banner: the screens themselves already say when the app is offline.
      })
    return () => {
      alive = false
    }
  }, [])

  async function dismiss(key: string) {
    setItems((current) => current.filter((entry) => entry.key !== key))
    try {
      await dismissNotification(key)
    } catch {
      // The item comes back on the next read, which is the honest outcome.
    }
  }

  return (
    <div className="bell">
      <button
        type="button"
        className="btn btn-ghost btn-sm bell-btn"
        aria-label={t('bell.title')}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span aria-hidden="true">{'\u{1F514}'}</span>
        {items.length > 0 && <span className="bell-count">{items.length}</span>}
      </button>

      {open && (
        <div className="bell-panel" role="dialog" aria-label={t('bell.title')}>
          <div className="bell-head">
            {t('bell.title')}
            {items.length > 0 && <span className="bell-total">{t('bell.total', { count: items.length })}</span>}
          </div>
          {items.length === 0 ? (
            <p className="muted bell-empty">{t('bell.empty')}</p>
          ) : (
            <ul className="bell-list">
              {items.map((item) => (
                <li key={item.key} className={`bell-item bell-${item.severity}`}>
                  <button
                    type="button"
                    className="bell-text"
                    onClick={() => {
                      setOpen(false)
                      onGo(item)
                    }}
                  >
                    <span className="bell-line">{t(`bell.source.${item.source}`)}</span>
                    <span className="bell-detail">{detailOf(item, t)}</span>
                  </button>
                  <button
                    type="button"
                    className="bell-dismiss"
                    aria-label={t('bell.dismiss')}
                    onClick={() => void dismiss(item.key)}
                  >
                    {'\u00d7'}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
