/**
 * The item field: the cursor opens here, a code or the first letters of a name
 * narrows the list, the arrow keys move through it and Enter picks.
 *
 * It is drawn on the item step and again on the form step, so a clerk who has
 * just written a line does not have to leave the screen to start the next one.
 */
import { useTranslation } from 'react-i18next'
import { formatQty } from './helpers'
import type { DispatchState } from './types'

export function ItemField({ s, showAll }: { s: DispatchState; showAll: boolean }) {
  const { t } = useTranslation()
  const { stock, entry, refs, arabic } = s
  const { items, pickItem } = stock
  const { matches, typed, itemCursor, setItemCursor, itemQuery, setItemQuery } = entry

  return (
    <>
      <input
        id="dispatch-item-field"
        ref={refs.item}
        className="tap tap-input dispatch-item-input"
        type="text"
        autoComplete="off"
        dir="auto"
        /* The field drives a listbox, so it is a combobox: without the role the
           aria-expanded/aria-controls pair is not allowed on a text input. */
        role="combobox"
        aria-autocomplete="list"
        placeholder={t('dispatch.itemPlaceholder')}
        aria-label={t('dispatch.itemPlaceholder')}
        aria-expanded={matches.length > 0}
        aria-controls="dispatch-item-matches"
        value={itemQuery}
        onChange={(event) => setItemQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && matches.length > 0) {
            event.preventDefault()
            setItemCursor((current) => (current + 1) % matches.length)
            return
          }
          if (event.key === 'ArrowUp' && matches.length > 0) {
            event.preventDefault()
            setItemCursor((current) => (current - 1 + matches.length) % matches.length)
            return
          }
          if (event.key === 'Enter' && matches.length > 0) {
            event.preventDefault()
            const option = matches[Math.min(itemCursor, matches.length - 1)]
            if (option !== undefined) pickItem(option)
          }
        }}
      />
      {matches.length > 0 && (
        <ul className="list dispatch-matches" id="dispatch-item-matches" role="listbox">
          {matches.map((option, index) => (
            <li key={option.itemId} role="option" aria-selected={index === itemCursor}>
              <button
                type="button"
                className={
                  index === itemCursor
                    ? 'tap tap-secondary batch-row dispatch-match is-current'
                    : 'tap tap-secondary batch-row dispatch-match'
                }
                onClick={() => pickItem(option)}
              >
                <span className="batch-name">{arabic ? option.itemName : option.itemNameEn}</span>
                <span className="batch-meta">
                  <span dir="ltr">{option.itemCode}</span>
                  {' · '}
                  {option.chambers === 0
                    ? t('dispatch.chambersNone')
                    : t('dispatch.chambersCount', { count: option.chambers })}
                </span>
                <span className="batch-qty">
                  {formatQty(option.qty)} {t('dispatch.cartons')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {typed !== '' && matches.length === 0 && <p className="muted">{t('search.nothing')}</p>}
      {showAll && typed === '' && (
        <ul className="list">
          {items.map((option) => (
            <li key={option.itemId}>
              <button
                type="button"
                className="tap tap-secondary batch-row dispatch-item-row"
                onClick={() => pickItem(option)}
              >
                <span className="batch-name">{arabic ? option.itemName : option.itemNameEn}</span>
                <span className="batch-meta">
                  <span dir="ltr">{option.itemCode}</span>
                  {' · '}
                  {option.chambers === 0
                    ? t('dispatch.chambersNone')
                    : t('dispatch.chambersCount', { count: option.chambers })}
                </span>
                <span className="batch-qty">
                  {formatQty(option.qty)} {t('dispatch.cartons')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
