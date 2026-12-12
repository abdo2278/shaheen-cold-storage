/**
 * The tools above a long table: a search box that filters on what the table
 * shows, and paging so a long list stays readable.
 *
 * Lifted out of the reports page when the product page needed the same thing
 * (owner, 2026-12-12: "he will not sit scrolling to the end"). One set of
 * controls, one page size, one behaviour, everywhere a long table appears.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

/** How many rows a report table shows at a time before the reader pages on. */
export const PAGE_SIZES = [10, 25, 50, 100]

/**
 * The tools above a report table: a search box that filters on the columns the
 * table shows, and paging so a long list stays readable.
 *
 * The owner's complaint (2026-12-12): a long expiry list, one product to find,
 * and nothing to search or page it with. The tools themselves never print, and
 * neither does paging: paper carries the set the search left, all of it, with
 * the header row repeated on each page. Cutting a printed report down to the
 * page he happened to be on would drop rows he never saw.
 */
export function useTable<T>(rows: readonly T[], searchOf: (row: T) => string) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [size, setSize] = useState(25)
  const [page, setPage] = useState(0)

  const needle = query.trim().toLowerCase()
  const found = needle === '' ? rows : rows.filter((row) => searchOf(row).toLowerCase().includes(needle))
  const pages = Math.max(1, Math.ceil(found.length / size))
  const current = Math.min(page, pages - 1)
  const first = current * size
  const visible = found.map((row, index) => ({ row, offPage: index < first || index >= first + size }))

  const tools = (
    <div className="rdoc-tools">
      <input
        type="search"
        className="rdoc-search"
        value={query}
        placeholder={t('repdoc.searchPlaceholder')}
        aria-label={t('repdoc.searchPlaceholder')}
        onChange={(event) => {
          setQuery(event.target.value)
          setPage(0)
        }}
      />
      <span className="rdoc-count">{t('repdoc.searchCount', { shown: found.length, total: rows.length })}</span>
      <label className="rdoc-size">
        {t('repdoc.pageSize')}
        <select
          value={size}
          onChange={(event) => {
            setSize(Number(event.target.value))
            setPage(0)
          }}
        >
          {PAGE_SIZES.map((count) => (
            <option key={count} value={count}>
              {count}
            </option>
          ))}
        </select>
      </label>
      {pages > 1 && (
        <span className="rdoc-pager">
          <button type="button" disabled={current === 0} onClick={() => setPage(current - 1)}>
            {t('repdoc.prev')}
          </button>
          <span>{t('repdoc.pageOf', { page: current + 1, pages })}</span>
          <button type="button" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
            {t('repdoc.next')}
          </button>
        </span>
      )}
      {found.length === 0 && <span className="rdoc-none">{t('repdoc.noMatch')}</span>}
    </div>
  )

  return { tools, visible, found, filtered: needle !== '', shown: found.length, total: rows.length }
}

/** The sum of one numeric field over the rows a table is showing. */
export function sumOf<T>(rows: readonly T[], pick: (row: T) => number): number {
  return rows.reduce((sum, row) => sum + pick(row), 0)
}

/**
 * A row's class: the click affordance when the row opens something, plus the
 * screen-only hide that keeps a row on another page out of sight. Paper shows
 * every row, so the hide is scoped to the screen in styles.css.
 */
export function rowClass(offPage: boolean, extra?: string): string | undefined {
  const names = [extra, offPage ? 'rdoc-offpage' : ''].filter((name): name is string => Boolean(name))
  return names.length === 0 ? undefined : names.join(' ')
}
