/**
 * The phone's More sheet: every screen the four tabs left out, grouped the way
 * the side navigation groups them, plus the account and the way out.
 *
 * It is a dialog and behaves like one: the focus goes in, the page behind does not
 * scroll, and the phone's back gesture closes it because the shell gives it a
 * history entry.
 */
import type { RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { KeyRound, LogOut, X } from 'lucide-react'
import type { Tab } from '../nav'
import { readRecentScreens } from '../recent'
import { landing, navTarget, screenEntry, type MenuEntry } from './routes'

export interface MoreSheetProps {
  groups: Array<{ id: string; label: string; entries: MenuEntry[] }>
  reachable: Set<Tab>
  current: (tab: Tab) => boolean
  onGo: (tab: Tab) => void
  queued: number
  /** The account screen and the sign-out are offered to everyone. */
  hasAccount: boolean
  onClose: () => void
  onLogout: () => void
  backdropRef: RefObject<HTMLDivElement | null>
}

export function MoreSheet({ groups, reachable, current, onGo, queued, hasAccount, onClose, onLogout, backdropRef }: MoreSheetProps) {
  const { t } = useTranslation()
  // The three screens used lately, at the top: the sheet is long, and the one
  // somebody wants on a phone is usually the one they were just on.
  const recent = readRecentScreens().filter((id) => screenEntry(id) !== undefined && !current(id))
  return (
    <div className="moresheet-backdrop" ref={backdropRef}>
      <div className="moresheet" role="dialog" aria-modal="true" aria-label={t('shell.more')}>
        <div className="moresheet-head">
          <div className="moresheet-title">{t('shell.more')}</div>
          <button type="button" className="iconbtn" aria-label={t('common.close')} onClick={onClose}>
            <X size={22} aria-hidden="true" />
          </button>
        </div>
        <div className="moresheet-body">
          {recent.length > 0 && (
            <div className="moresheet-group">
              <div className="moresheet-group-title" aria-hidden="true">
                {t('palette.recent')}
              </div>
              {recent.map((id) => {
                const entry = screenEntry(id)
                if (entry === undefined) return null
                const Icon = entry.icon
                return (
                  <button
                    key={`recent-${id}`}
                    type="button"
                    className="moresheet-item"
                    onClick={() => onGo(navTarget(id, false))}
                  >
                    <Icon size={22} aria-hidden="true" />
                    <span>{t(`nav.${id}`)}</span>
                  </button>
                )
              })}
            </div>
          )}
          {groups.map((group) => (
            <div key={group.id} className="moresheet-group">
              <div className="moresheet-group-title" aria-hidden="true">
                {t(group.label)}
              </div>
              {group.entries.map((entry) => {
                const Icon = entry.icon
                const here = entry.tabs.some((tab) => current(tab))
                const target = landing(entry, reachable)
                if (target === null) return null
                return (
                  <button
                    key={entry.id}
                    type="button"
                    className={here ? 'moresheet-item moresheet-item-current' : 'moresheet-item'}
                    aria-current={here ? 'page' : undefined}
                    onClick={() => onGo(navTarget(target, false))}
                  >
                    <Icon size={22} aria-hidden="true" />
                    <span>{t(entry.labelKey)}</span>
                    {entry.tabs.includes('outbox') && queued > 0 && <span className="sidenav-count">{queued}</span>}
                  </button>
                )
              })}
            </div>
          ))}
          {hasAccount && (
            <div className="moresheet-group">
              <div className="moresheet-group-title" aria-hidden="true">
                {t('shell.userHead')}
              </div>
              <button
                type="button"
                className={current('account') ? 'moresheet-item moresheet-item-current' : 'moresheet-item'}
                aria-current={current('account') ? 'page' : undefined}
                onClick={() => onGo('account')}
              >
                <KeyRound size={22} aria-hidden="true" />
                <span>{t('account.link')}</span>
              </button>
              <button type="button" className="moresheet-item moresheet-item-danger" onClick={onLogout}>
                <LogOut size={22} aria-hidden="true" />
                <span>{t('shell.logout')}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
