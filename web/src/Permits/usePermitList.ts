/**
 * The register: the search box, the four filters, the page, and the query behind
 * them.
 *
 * All of it is sent to the server, so a filter narrows the whole register and
 * not the page that happens to be loaded. A filter change starts again at the
 * first page, or a narrow result would open on a page that no longer exists.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchPermits } from '../api'
import { useQuery } from '../query'
import { KEYS } from '../query-keys'

export function usePermitList() {
  const [search, setSearch] = useState('')
  const [applied, setApplied] = useState('')

  // The box waits 250ms before it asks: a storekeeper types a number, not a
  // letter at a time, and every keystroke was a request before this.
  useEffect(() => {
    const timer = window.setTimeout(() => setApplied(search.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  const [statusFilter, setStatusFilter] = useState('')
  const [directionFilter, setDirectionFilter] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const filtersActive =
    applied !== '' || statusFilter !== '' || directionFilter !== '' || dateFrom !== '' || dateTo !== ''

  /* The owner reads the register 30 to a page and moves between them. */
  const [page, setPage] = useState(1)
  /** The phone pages under the list, so a new page starts at the top of it. */
  const phoneList = useRef<HTMLDivElement | null>(null)
  const firstPageRender = useRef(true)
  useEffect(() => {
    if (firstPageRender.current) {
      firstPageRender.current = false
      return
    }
    phoneList.current?.scrollIntoView({ block: 'start' })
  }, [page])
  useEffect(() => {
    setPage(1)
  }, [applied, statusFilter, directionFilter, dateFrom, dateTo])

  const list = useQuery(
    KEYS.permits,
    useCallback(
      () =>
        fetchPermits({
          search: applied === '' ? undefined : applied,
          status: statusFilter === '' ? undefined : statusFilter,
          direction: directionFilter === '' ? undefined : directionFilter,
          from: dateFrom === '' ? undefined : dateFrom,
          to: dateTo === '' ? undefined : dateTo,
          page,
        }),
      [applied, statusFilter, directionFilter, dateFrom, dateTo, page],
    ),
  )
  const rows = list.data?.rows ?? []
  const total = list.data?.total ?? 0
  const pageSize = list.data?.pageSize ?? 30
  const pageCount = Math.max(1, Math.ceil(total / pageSize))

  function clearFilters() {
    setSearch('')
    setApplied('')
    setStatusFilter('')
    setDirectionFilter('')
    setDateFrom('')
    setDateTo('')
  }

  return {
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
    page,
    setPage,
    pageCount,
    total,
    rows,
    list,
    phoneList,
  }
}

/** What one permit register row is, named for the table's own generic. */
export type PermitListRow = ReturnType<typeof usePermitList>['rows'][number]
export type PermitList = ReturnType<typeof usePermitList>
