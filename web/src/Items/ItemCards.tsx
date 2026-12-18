/**
 * الأصناف as a catalogue of cards, not a table.
 *
 * Each card is one item: a category mark in its own colour, the name and code,
 * the cartons as the figure, a bar showing which chambers the stock sits in with
 * a label each, the nearest expiry as a badge, and the shelf life. A stopped item
 * is faded with a badge, because a catalogue that hides what it stopped cannot be
 * audited.
 *
 * The chips above the grid are the categories, and on a desk the same row carries
 * the sort. Both filter what is on screen; the search is the list's own.
 */
import { memo } from 'react'
import { useTranslation } from 'react-i18next'
import { Boxes, Drumstick, Fish, Beef, Package } from 'lucide-react'
import { Pill, Qty, formatDate } from '../ui'
import { bandTone, worstBand } from '../bands'
import type { CategoryRecord, ItemRecord } from '../api'
import type { ItemStock } from './useItemStock'
import { shelfLifeLabel } from './helpers'

export type ItemSort = 'expiry' | 'qty' | 'name'

/** A category's mark and colour, by the words the office uses for it. */
function CategoryMark({ category }: { category: string }) {
  const text = category.toLowerCase()
  const Icon = /دجاج|دواجن|poultry|chicken/.test(text)
    ? Drumstick
    : /لحم|بقري|meat|beef|lamb/.test(text)
      ? Beef
      : /سمك|بحري|fish/.test(text)
        ? Fish
        : /خضر|vegetable|veg/.test(text)
          ? Boxes
          : Package
  const tone = /دجاج|دواجن|poultry|chicken/.test(text)
    ? 'poultry'
    : /لحم|بقري|meat|beef|lamb/.test(text)
      ? 'meat'
      : /سمك|بحري|fish/.test(text)
        ? 'fish'
        : /خضر|vegetable|veg/.test(text)
          ? 'veg'
          : 'other'
  return (
    <span className={`cat-mark cat-mark-${tone}`} aria-hidden="true">
      <Icon size={22} />
    </span>
  )
}

/**
 * The chambers a quantity sits in, as a bar with a label under each part.
 *
 * Twelve blocks rather than a computed width per chamber: a share is easier to
 * judge against a fixed number of blocks, and a block is a class, so nothing here
 * needs a run-time style.
 */
const BLOCKS = 12

function DistributionBar({ stock }: { stock: ItemStock | undefined }) {
  const { t } = useTranslation()
  if (stock === undefined || stock.cartons <= 0) {
    return <span className="dist-empty">{t('items.card.noStock')}</span>
  }
  const total = stock.cartons
  const blocks: number[] = []
  stock.places.forEach((place, index) => {
    const share = Math.max(1, Math.round((place.cartons / total) * BLOCKS))
    for (let i = 0; i < share; i += 1) blocks.push(index)
  })
  return (
    <span className="dist">
      <span className="dist-bar" aria-hidden="true">
        {blocks.slice(0, BLOCKS).map((index, position) => (
          <span key={position} className={`dist-block dist-tone-${index % 4}`} />
        ))}
      </span>
      <span className="dist-labels">
        {stock.places.slice(0, 4).map((place, index) => (
          <span key={place.chamberId} className="dist-label">
            <span className={`dist-dot dist-tone-${index % 4}`} aria-hidden="true" />
            <span className="dist-label-name">{place.chamberName}</span>
            <span className="dist-label-qty num">{place.cartons}</span>
          </span>
        ))}
      </span>
    </span>
  )
}

/**
 * One card, memoised.
 *
 * The search box and the chips live in the same component as the grid, so every
 * keystroke re-rendered all of it. With a stable handler and a memo, only the
 * cards whose item or stock actually changed redraw.
 */
export const ItemCard = memo(function ItemCard({
  item,
  stock,
  onOpen,
}: {
  item: ItemRecord
  stock: ItemStock | undefined
  onOpen: (id: string) => void
}) {
  const { t } = useTranslation()
  const band = worstBand(stock?.bands)
  const className = ['item-card', item.isActive ? '' : 'is-stopped'].filter(Boolean).join(' ')
  return (
    <button type="button" className={className} onClick={() => onOpen(item.id)}>
      <span className="item-card-top">
        <CategoryMark category={item.categoryNameAr} />
        <span className="item-card-names">
          <span className="item-card-name">{item.nameAr}</span>
          <span className="item-card-code" dir="ltr">
            {item.code}
          </span>
        </span>
        {!item.isActive && <Pill tone="bad">{t('items.card.stopped')}</Pill>}
      </span>

      <span className="item-card-qty">
        <Qty value={stock?.cartons ?? 0} />
        <span className="item-card-unit">{t('items.card.cartons')}</span>
      </span>

      <DistributionBar stock={stock} />

      {/* Two labelled lines rather than a row of loose values: on a card this
          narrow an unlabelled date beside a pill reads as decoration. */}
      <span className="item-card-foot">
        <span className="item-card-line">
          <span className="item-card-key">{t('items.where.nearest')}</span>
          {stock?.nearestExpiry !== null && stock?.nearestExpiry !== undefined ? (
            <span className="item-card-expiry">
              <span className="item-card-value" dir="ltr">
                {formatDate(stock.nearestExpiry)}
              </span>
              {band !== null && <Pill tone={bandTone(band)}>{t(`bandValue.${band}`)}</Pill>}
            </span>
          ) : (
            <span className="item-card-value">{t('items.card.noExpiry')}</span>
          )}
        </span>
        <span className="item-card-line">
          <span className="item-card-key">{t('items.col.shelfLife')}</span>
          <span className="item-card-value">{shelfLifeLabel(t, item)}</span>
        </span>
      </span>
    </button>
  )
})

/** The chips, and the sort on a desk. */
export function ItemTools({
  categories,
  category,
  onCategory,
  sort,
  onSort,
  desk,
}: {
  categories: CategoryRecord[]
  category: string
  onCategory: (value: string) => void
  sort: ItemSort
  onSort: (value: ItemSort) => void
  desk: boolean
}) {
  const { t } = useTranslation()
  const chips = [{ id: '', nameAr: t('items.allCategories') }, ...categories]
  return (
    <div className="item-tools">
      <div className="item-chips" role="group" aria-label={t('items.category')}>
        {chips.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className={entry.id === category ? 'chip is-on' : 'chip'}
            aria-pressed={entry.id === category}
            onClick={() => onCategory(entry.id)}
          >
            {entry.nameAr}
          </button>
        ))}
      </div>
      {desk && (
        <label className="item-sort field">
          <span>{t('items.sort.label')}</span>
          <select value={sort} onChange={(event) => onSort(event.target.value as ItemSort)}>
            <option value="expiry">{t('items.sort.expiry')}</option>
            <option value="qty">{t('items.sort.qty')}</option>
            <option value="name">{t('items.sort.name')}</option>
          </select>
        </label>
      )}
    </div>
  )
}
