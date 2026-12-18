/**
 * الأصناف: the item list an admin curates.
 *
 * Three things happen on this screen: a search over the list, one item's name
 * and category, and its shelf life. The shelf life is the careful one. A change
 * never rewrites a batch that already exists: the panel posts a new version
 * with the date it starts from and the reason for it, and the list keeps
 * showing the version in force today.
 *
 * Create is here because the owner asked to add a صنف himself: without it the
 * item list only ever holds what the workbook import brought in.
 *
 * The screen is the rail, the list, the create form and the item panel; this file
 * holds the three hooks that own the state and the seam between them.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchItemDetail, type ItemRecord } from '../api'
import { Button, EmptyState, PageHeader } from '../ui'
import { ItemCreatePanel } from './ItemCreatePanel'
import { ItemDetailPanel } from './ItemDetailPanel'
import { ItemsFilters } from './ItemsFilters'
import { ItemCard, ItemTools, type ItemSort } from './ItemCards'
import { useItemStock } from './useItemStock'
import { useIsDesk } from '../app/useViewport'
import { Pager, Skeleton } from '../ui'
import { StopDialog } from './StopDialog'
import { useItemCreate } from './useItemCreate'
import { useItemDetail } from './useItemDetail'
import { useItemList } from './useItemList'

export function Items({
  canManage = false,
  focusItemId = null,
  onFocusConsumed,
  onOpenItem,
  onGo,
  onDispatchItem,
}: {
  canManage?: boolean
  /** An item the chamber detail asked to open, by id. */
  focusItemId?: string | null
  onFocusConsumed?: () => void
  /** The item page, where a viewer reads one item without editing it. */
  onOpenItem?: (id: string) => void
  /** The chambers screen, where receiving happens. */
  onGo?: (tab: 'chambers' | 'dispatch') => void
  /** The dispatch screen, with this item already chosen. */
  onDispatchItem?: (itemId: string) => void
}) {
  const { t } = useTranslation()
  const list = useItemList()
  const desk = useIsDesk()
  const stock = useItemStock()
  const [sort, setSort] = useState<ItemSort>('expiry')
  const asideRef = useRef<HTMLElement | null>(null)


  /* The order the catalogue is read in. Nearest expiry first, because that is
     what a cold store acts on; the other two are for looking something up. */
  const rows = useMemo(() => {
    const copy = [...list.rows]
    const of = (row: (typeof copy)[number]) => stock.byItem.get(row.id)
    if (sort === 'name') return copy.sort((left, right) => left.nameAr.localeCompare(right.nameAr, 'ar'))
    if (sort === 'qty') return copy.sort((left, right) => (of(right)?.cartons ?? 0) - (of(left)?.cartons ?? 0))
    return copy.sort((left, right) => {
      const a = of(left)?.nearestExpiry ?? '9999-12-31'
      const b = of(right)?.nearestExpiry ?? '9999-12-31'
      return a.localeCompare(b)
    })
  }, [list.rows, sort, stock.byItem])

  /* Opening an item puts the create form away, and starting an item puts the open
     one away: each hook needs the other's move, and one of the two is always
     declared second, so they meet through this holder. */
  const links = useRef<{
    openItem?: (item: ItemRecord) => Promise<void>
    closeItem?: () => void
    closeCreate?: () => void
  }>({})

  const create = useItemCreate({
    reload: () => void list.loadItems(),
    openEdit: (item) => void links.current.openItem?.(item),
    resetDetail: () => links.current.closeItem?.(),
    firstCategoryId: list.categories.data?.[0]?.id ?? '',
  })
  const detail = useItemDetail({
    reload: () => void list.loadItems(),
    closeCreate: () => links.current.closeCreate?.(),
  })
  /* One handler for every card, so the memoised cards are not redrawn by a new
     function identity on each keystroke. */
  const openItem = useCallback(
    (id: string) => {
      const row = list.rows.find((entry) => entry.id === id)
      if (row === undefined) return
      if (canManage) void detail.openEdit(row)
      else onOpenItem?.(id)
    },
    [canManage, detail.openEdit, list.rows, onOpenItem],
  )

  links.current = {
    openItem: detail.openEdit,
    closeItem: detail.close,
    closeCreate: create.close,
  }

  /* On a phone the room opens below the whole list, so opening one has to bring
     it into view: otherwise the tap looks like nothing happened. */
  useEffect(() => {
    if (desk || detail.selected === null) return
    asideRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [desk, detail.selected])

  // The chamber detail hands over the item it wants opened.
  useEffect(() => {
    if (focusItemId === null || focusItemId === undefined || focusItemId === '') return
    let live = true
    fetchItemDetail(focusItemId)
      .then((found) => {
        if (!live) return
        void detail.openEdit(found.item)
        onFocusConsumed?.()
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [focusItemId, detail.openEdit, onFocusConsumed])

  return (
    <div className="page">
      <PageHeader
        title={t('items.title')}
        sub={t('items.lead')}
      >
        {canManage && (
          <Button variant="primary" type="button" onClick={create.startCreate}>
            {t('items.add')}
          </Button>
        )}
      </PageHeader>

      {/* The same rail as الأذون and التقارير: the choices sit beside the list on
          a desk and stack above it on a phone. */}
      <div className="work">
        <ItemsFilters list={list} />

        <div className="work-main">
          {/* Two nothings: a catalogue that is empty wants the first item, a
              search that found nothing wants the search widened. */}
          {!list.loading && list.problem === null && list.rows.length === 0 && !create.creating && (
            <EmptyState
              title={list.search.trim() !== '' || list.categoryFilter !== '' ? t('items.noMatch.title') : t('items.empty.title')}
              body={list.search.trim() !== '' || list.categoryFilter !== '' ? t('items.noMatch.body') : t('items.empty.body')}
              action={
                list.search.trim() !== '' || list.categoryFilter !== '' ? (
                  <Button
                    type="button"
                    onClick={() => {
                      list.setSearch('')
                      list.setCategoryFilter('')
                    }}
                  >
                    {t('items.noMatch.clear')}
                  </Button>
                ) : canManage ? (
                  <Button variant="primary" type="button" onClick={create.startCreate}>
                    {t('items.add')}
                  </Button>
                ) : undefined
              }
            />
          )}

          {!list.loading && list.problem === null && (list.rows.length > 0 || create.creating) && (
            <div className={desk && detail.selected !== null ? 'split split-items' : 'split split-items is-single'}>
              <section className="items-catalogue">
                <ItemTools
                  categories={list.categories.data ?? []}
                  category={list.categoryFilter}
                  onCategory={list.setCategoryFilter}
                  sort={sort}
                  onSort={setSort}
                  desk={desk}
                />
                {list.loading ? (
                  <Skeleton rows={5} />
                ) : (
                  <div className="item-grid">
                    {rows.map((row) => (
                      <ItemCard
                        key={row.id}
                        item={row}
                        stock={stock.byItem.get(row.id)}
                        onOpen={openItem}
                      />
                    ))}
                  </div>
                )}
                {/* Nothing is open: the hint to pick one sits under the wall as a
                    single line, instead of an empty panel holding a third of the
                    desk. */}
                {!create.creating && detail.selected === null && (
                  <p className="notice">{canManage ? t('items.pick') : t('items.readOnly')}</p>
                )}
                {list.pageCount > 1 && (
                  <Pager
                    state="items"
                    page={list.page}
                    pageCount={list.pageCount}
                    onPrev={() => list.setPage(Math.max(1, list.page - 1))}
                    onNext={() => list.setPage(Math.min(list.pageCount, list.page + 1))}
                  />
                )}
              </section>

              {(create.creating || detail.selected !== null) && (
                <aside className="panel split-aside" ref={asideRef}>
                  {create.creating && <ItemCreatePanel create={create} list={list} />}
                  {!create.creating && detail.selected !== null && (
                    <ItemDetailPanel
                      detail={detail}
                      list={list}
                      canManage={canManage}
                      onGo={onGo}
                      onDispatchItem={onDispatchItem}
                    />
                  )}
                </aside>
              )}
            </div>
          )}
        </div>
      </div>

      <StopDialog detail={detail} />
    </div>
  )
}
