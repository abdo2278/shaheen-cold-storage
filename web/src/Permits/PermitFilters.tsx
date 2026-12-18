/**
 * The register's rail: the search box and the four filters, on the side.
 *
 * The reports screen keeps its choices on the side instead of a band across the
 * top, and this follows it. On a phone the rail stacks above the list and reads
 * as it did.
 */
import { useTranslation } from 'react-i18next'
import { Button, DateField } from '../ui'
import { DIRECTIONS, PERMIT_STATUSES } from './helpers'
import type { PermitList } from './usePermitList'

export function PermitFilters({ list }: { list: PermitList }) {
  const { t } = useTranslation()
  const {
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    directionFilter,
    setDirectionFilter,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    filtersActive,
    clearFilters,
  } = list

  return (
    <aside className="work-side no-print">
      <section className="panel">
        <div className="panel-body">
          <div className="side-fields">
            <label className="field">
              <span>{t('permits.search')}</span>
              <input
                dir="ltr"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t('permits.searchPlaceholder')}
              />
            </label>
            <label className="field">
              <span>{t('permits.filter.status')}</span>
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                <option value="">{t('permits.filter.anyStatus')}</option>
                {PERMIT_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {t(`permits.status.${value}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t('permits.filter.direction')}</span>
              <select value={directionFilter} onChange={(event) => setDirectionFilter(event.target.value)}>
                <option value="">{t('permits.filter.anyDirection')}</option>
                {DIRECTIONS.map((value) => (
                  <option key={value} value={value}>
                    {t(`permits.direction.${value}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t('permits.filter.from')}</span>
              <DateField value={dateFrom} onChange={setDateFrom} />
            </label>
            <label className="field">
              <span>{t('permits.filter.to')}</span>
              <DateField value={dateTo} onChange={setDateTo} />
            </label>
            {filtersActive && (
              <Button variant="ghost" size="sm" type="button" onClick={clearFilters}>
                {t('permits.filter.clear')}
              </Button>
            )}
          </div>
        </div>
      </section>
    </aside>
  )
}
