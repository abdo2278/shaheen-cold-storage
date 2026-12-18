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
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchItemDetail, type ItemRecord } from '../api'
import { Button, EmptyState, PageHeader } from '../ui'
import { ItemCreatePanel } from './ItemCreatePanel'
import { ItemDetailPanel } from './ItemDetailPanel'
import { ItemsFilters } from './ItemsFilters'
import { ItemsListPanel } from './ItemsListPanel'
import { StopDialog } from './StopDialog'
import { useItemCreate } from './useItemCreate'
import { useItemDetail } from './useItemDetail'
import { useItemList } from './useItemList'

export function Items({
  canManage = false,
  focusItemId = null,
  onFocusConsumed,
  onOpenItem,
}: {
  canManage?: boolean
  /** An item the chamber detail asked to open, by id. */
  focusItemId?: string | null
  onFocusConsumed?: () => void
  /** The item page, where a viewer reads one item without editing it. */
  onOpenItem?: (id: string) => void
}) {
  const { t } = useTranslation()
  const list = useItemList()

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
  links.current = {
    openItem: detail.openEdit,
    closeItem: detail.close,
    closeCreate: create.close,
  }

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
        sub={list.rows.length === 0 ? t('items.subEmpty') : t('items.sub', { count: list.rows.length })}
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
          {!list.loading && list.problem === null && list.rows.length === 0 && !create.creating && (
            <EmptyState title={t('items.empty.title')} body={t('items.empty.body')} />
          )}

          {!list.loading && list.problem === null && (list.rows.length > 0 || create.creating) && (
            <div className="split split-items">
              <ItemsListPanel
                list={list}
                canManage={canManage}
                selectedId={detail.selected?.id ?? null}
                onEdit={(row) => void detail.openEdit(row)}
                onOpenItem={onOpenItem}
              />

              <aside className="panel split-aside">
                {create.creating && <ItemCreatePanel create={create} list={list} />}

                {!create.creating && detail.selected === null && (
                  <div className="panel-body">
                    <EmptyState title={canManage ? t('items.pick') : t('items.readOnly')} />
                  </div>
                )}

                {!create.creating && detail.selected !== null && (
                  <ItemDetailPanel detail={detail} list={list} canManage={canManage} />
                )}
              </aside>
            </div>
          )}
        </div>
      </div>

      <StopDialog detail={detail} />
    </div>
  )
}
