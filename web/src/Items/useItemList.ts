/**
 * The catalogue list: the search, the category filter, the "show stopped items"
 * switch, the page, and the read behind them.
 *
 * A new filter is a new list, so it starts at its first page.
 */
import { useCallback, useEffect, useState } from 'react'
import { fetchCategories, fetchItemPage, type ItemRecord } from '../api'
import { useQuery } from '../query'
import { LOOKUP } from '../query-keys'
import { errorTextFor } from '../error-messages'
import { ITEMS_PAGE } from './helpers'
import { useListAddress, useOpeningListState } from '../use-list-address'
import type { ListSpec } from '../list-state'

/** What the item list keeps in the address: the search and the two filters. */
const ITEM_SPEC: ListSpec = { filters: ['q', 'category', 'inactive'], sortable: [] }

export function useItemList() {
  const opened = useOpeningListState('items', ITEM_SPEC)
  const [search, setSearch] = useState(() => opened.filters.q ?? '')
  const [applied, setApplied] = useState(() => opened.filters.q ?? '')
  const [page, setPage] = useState(() => opened.page)
  const [categoryFilter, setCategoryFilter] = useState(() => opened.filters.category ?? '')
  const [showInactive, setShowInactive] = useState(() => opened.filters.inactive === '1')
  useListAddress('items', ITEM_SPEC, {
    filters: {
      ...(applied === '' ? {} : { q: applied }),
      ...(categoryFilter === '' ? {} : { category: categoryFilter }),
      ...(showInactive ? { inactive: '1' } : {}),
    },
    sort: null,
    page,
  })
  const [itemRows, setItemRows] = useState<ItemRecord[]>([])
  const [itemTotal, setItemTotal] = useState(0)
  const [listLoading, setListLoading] = useState(true)
  const [listProblem, setListProblem] = useState<string | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => setApplied(search.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  const filters = useCallback(
    () => ({
      search: applied === '' ? undefined : applied,
      categoryId: categoryFilter === '' ? undefined : categoryFilter,
      active: showInactive ? undefined : true,
      limit: ITEMS_PAGE,
      page,
    }),
    [applied, categoryFilter, showInactive, page],
  )

  const loadItems = useCallback(async () => {
    setListLoading(true)
    setListProblem(null)
    try {
      const answer = await fetchItemPage(filters())
      setItemRows(answer.rows)
      setItemTotal(answer.total)
    } catch (failure) {
      setListProblem(errorTextFor(failure))
      setItemRows([])
      setItemTotal(0)
    } finally {
      setListLoading(false)
    }
  }, [filters])

  useEffect(() => {
    void loadItems()
  }, [loadItems])

  // A new filter is a new list, so it starts at its first page.
  useEffect(() => {
    setPage(1)
  }, [applied, categoryFilter, showInactive])

  const categories = useQuery(LOOKUP.categories, useCallback(() => fetchCategories(), []))
  const pageCount = Math.max(1, Math.ceil(itemTotal / ITEMS_PAGE))

  return {
    search,
    setSearch,
    page,
    setPage,
    categoryFilter,
    setCategoryFilter,
    showInactive,
    setShowInactive,
    categories,
    rows: itemRows,
    total: itemTotal,
    loading: listLoading,
    problem: listProblem,
    loadItems,
    pageCount,
  }
}

export type ItemList = ReturnType<typeof useItemList>
