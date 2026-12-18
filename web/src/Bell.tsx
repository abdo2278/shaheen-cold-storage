/**
 * The bell in the header (plan section 8).
 *
 * The count is what the server derives when the screen opens; dismissing an item
 * hides it for this user only, and the next read from the server leaves it out
 * because the dismissal is stored against their account.
 */
import { useState } from 'react'
import { Bell as BellIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { dismissNotification, fetchNotifications, type NotificationView } from './api'
import { KEYS } from './query-keys'
import { invalidate, useQuery } from './query'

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
  if (item.source === 'expired') {
    // منتهي, not قريب الانتهاء: the batch is past its date, and the notice says so.
    return t('bell.detail.expired', { ...shared, qty: item.qty ?? 0, days: Math.abs(item.daysRemaining ?? 0) })
  }
  if (item.source === 'expiring_summary') {
    return t('bell.detail.expiringSummary', {
      count: item.batches ?? 0,
      cartons: item.cartons ?? 0,
      days: item.withinDays ?? 0,
    })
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
    return t('bell.detail.accountLocked', {
      username: item.username ?? '',
      until: clockOf(item.lockedUntil),
      count: item.attempts ?? 0,
    })
  }
  if (item.source === 'import_rejected') {
    return t('bell.detail.importRejected', { file: item.fileName ?? '', rows: item.rejectedRows ?? 0 })
  }
  if (item.source === 'reconciliation_difference') {
    return t('bell.detail.reconciliation', { file: item.fileName ?? '', checks: item.reconcileFailed ?? 0 })
  }
  if (item.source === 'opening_missing') {
    return t('bell.detail.openingMissing', {
      chamber: item.warehouseNameAr,
      count: item.batches ?? 0,
    })
  }
  return t('bell.detail.negative', { ...shared, qty: item.qty ?? 0 })
}

export function Bell({ onGo }: { onGo: (item: NotificationView) => void }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  /**
   * The bell is the one thing that has to be true without being asked: it polls
   * every 45 seconds, and only while the tab is visible (the query layer stops a
   * hidden tab's timer). The cached count is drawn at once, so opening the app
   * does not flash an empty bell.
   */
  const notifications = useQuery(KEYS.notifications, fetchNotifications, { refetchInterval: 45_000 })
  const items: NotificationView[] = notifications.data?.items ?? []

  // The server sends the sources in a fixed order, so the panel keeps that order
  // and puts one heading per source: a long list reads as groups, not a pile.
  const groups: Array<{ source: string; items: NotificationView[] }> = []
  for (const item of items) {
    const last = groups[groups.length - 1]
    if (last !== undefined && last.source === item.source) last.items.push(item)
    else groups.push({ source: item.source, items: [item] })
  }

  async function dismiss(key: string) {
    // Gone from the panel at once; the server is told behind the scenes, and the
    // next read is what decides whether it stays gone.
    try {
      await dismissNotification(key)
    } finally {
      invalidate(KEYS.notifications)
    }
  }

  return (
    <div className="bell">
      <button
        type="button"
        className="btn btn-ghost btn-sm bell-btn"
        /* The badge is the button's visible text, so the count has to be part of
           the name: an aria-label that only said "الإشعارات" left the number
           outside it, which axe reports as a label that does not contain what is
           on screen (2026-12-18). */
        aria-label={
          items.length > 0 ? `${t('bell.title')} · ${t('bell.total', { count: items.length })}` : t('bell.title')
        }
        aria-expanded={open}
        onClick={() => {
          // Opening the bell is the moment he asks what is waiting, so it reads
          // the server then rather than showing whatever the last poll found: a
          // permit that arrived a second ago used to be missing for up to 45
          // seconds, which reads as "nothing came in".
          if (!open) notifications.reload()
          setOpen((current) => !current)
        }}
      >
        <BellIcon size={20} aria-hidden="true" />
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
              {groups.map((group) => (
                <li key={group.source} className="bell-group">
                  <div className="bell-group-head">
                    <span>{t(`bell.source.${group.source}`, { defaultValue: group.source })}</span>
                    <span className="bell-group-count">{group.items.length}</span>
                  </div>
                  <ul className="bell-group-list">
                    {group.items.map((item) => (
                      <li key={item.key} className={`bell-item bell-${item.severity}`}>
                        <button
                          type="button"
                          className="bell-text"
                          onClick={() => {
                            setOpen(false)
                            onGo(item)
                          }}
                        >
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
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
