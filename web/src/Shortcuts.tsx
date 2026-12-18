/**
 * The keys, written down, because nobody guesses them.
 *
 * A palette that only the person who built it can open is a palette nobody
 * uses: the hint sits in the top bar, and `?` opens this list from anywhere the
 * keyboard is not already in a field.
 */
import { useTranslation } from 'react-i18next'
import { Dialog } from './ui'

const ROWS = [
  { keys: 'Ctrl K', key: 'shortcuts.palette' },
  { keys: '?', key: 'shortcuts.help' },
  { keys: '↑ ↓', key: 'shortcuts.move' },
  { keys: 'Enter', key: 'shortcuts.choose' },
  { keys: 'Esc', key: 'shortcuts.escape' },
] as const

export function Shortcuts({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <Dialog open={open} title={t('shortcuts.title')} onClose={onClose}>
      <dl className="shortcuts-list">
        {ROWS.map((row) => (
          <div key={row.key} className="shortcuts-row">
            <dt>
              <kbd className="kbd">{row.keys}</kbd>
            </dt>
            <dd>{t(row.key)}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  )
}
