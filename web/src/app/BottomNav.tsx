/**
 * The phone's bar along the bottom: at most four screens and a More sheet.
 *
 * It is its own file because it is the one piece of the shell that is purely
 * navigation: it takes the tabs it may draw and where a tab leads on this layout,
 * and it knows nothing about the session, the route or the data.
 */
import { useTranslation } from 'react-i18next'
import { LayoutGrid } from 'lucide-react'
import type { Tab } from '../nav'
import { navTarget, screenEntry, type BottomEntry } from './routes'

export interface BottomNavProps {
  tabs: BottomEntry[]
  current: (tab: Tab) => boolean
  onGo: (tab: Tab) => void
  /** How many dispatches are waiting; the queue's own badge. */
  queued: number
  /** The More sheet is offered only when something is left out of the four. */
  moreNeeded: boolean
  moreOpen: boolean
  onMore: () => void
}

export function BottomNav({ tabs, current, onGo, queued, moreNeeded, moreOpen, onMore }: BottomNavProps) {
  const { t } = useTranslation()
  return (
    <nav className="bottomnav" aria-label={t('app.name')}>
      {tabs.map((slot) => {
        const id = slot.id
        const entry = screenEntry(id)
        if (entry === undefined) return null
        const Icon = entry.icon
        const here = current(id)
        return (
          <button
            key={id}
            type="button"
            className={here ? 'bottomnav-item bottomnav-item-current' : 'bottomnav-item'}
            aria-current={here ? 'page' : undefined}
            onClick={() => onGo(navTarget(id, false))}
          >
            <span className="bottomnav-icon">
              <Icon size={24} aria-hidden="true" />
              {id === 'outbox' && queued > 0 && <span className="bottomnav-count">{queued}</span>}
            </span>
            <span className="bottomnav-label">{t(slot.labelKey)}</span>
          </button>
        )
      })}
      {moreNeeded && (
        <button
          type="button"
          className={moreOpen ? 'bottomnav-item bottomnav-item-current' : 'bottomnav-item'}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          onClick={onMore}
        >
          <span className="bottomnav-icon">
            <LayoutGrid size={24} aria-hidden="true" />
          </span>
          <span className="bottomnav-label">{t('shell.more')}</span>
        </button>
      )}
    </nav>
  )
}
