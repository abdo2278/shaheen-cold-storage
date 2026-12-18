/**
 * The catalogue's rail: the search, the category, and the switch that shows the
 * items that were stopped.
 *
 * The same rail as الأذون and التقارير: beside the list on a desk, above it on a
 * phone.
 */
import { useTranslation } from 'react-i18next'
import type { ItemList } from './useItemList'

export function ItemsFilters({ list }: { list: ItemList }) {
  const { t } = useTranslation()
  const { search, setSearch, categoryFilter, setCategoryFilter, showInactive, setShowInactive, categories } = list

  return (
    <aside className="work-side no-print">
      <section className="panel">
        <div className="panel-body">
          <div className="side-fields">
            <label className="field">
              <span>{t('items.search')}</span>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t('items.searchPlaceholder')}
              />
            </label>
            <label className="field">
              <span>{t('items.category')}</span>
              <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
                <option value="">{t('items.allCategories')}</option>
                {(categories.data ?? []).map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.nameAr}
                  </option>
                ))}
              </select>
            </label>
            <label className="field field-inline">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(event) => setShowInactive(event.target.checked)}
              />
              <span>{t('items.showInactive')}</span>
            </label>
          </div>
        </div>
      </section>
    </aside>
  )
}
