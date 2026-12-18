/**
 * The strip above a group's screens: المخزون's four tabs, الإدارة's three.
 *
 * One place in the menu, several screens behind it. The strip is how a person
 * moves between them without going back to the menu, and it is drawn by the shell
 * rather than by each screen, so a screen does not have to know it is in a group.
 */
import { useTranslation } from 'react-i18next'
import { canOpen, type MenuEntry } from './routes'
import type { Me } from '../api'
import type { Tab } from '../nav'

export function GroupTabs({
  entry,
  active,
  session,
  onGo,
}: {
  entry: MenuEntry
  active: Tab
  session: Me
  onGo: (tab: Tab) => void
}) {
  const { t } = useTranslation()
  const tabs = entry.tabs.filter((tab) => canOpen(session, tab))
  if (tabs.length < 2) return null
  return (
    <div className="group-tabs" role="tablist" aria-label={t(entry.labelKey)}>
      {tabs.map((tab) => (
        <button
          key={tab}
          type="button"
          role="tab"
          aria-selected={tab === active}
          className={tab === active ? 'group-tab group-tab-current' : 'group-tab'}
          onClick={() => onGo(tab)}
        >
          {t(`nav.${tab}`)}
        </button>
      ))}
    </div>
  )
}
