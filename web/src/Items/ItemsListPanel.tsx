/**
 * The catalogue: one row per صنف, with its code, category, shelf life and whether
 * it is in use.
 *
 * One page at a time, so the office can walk the catalogue without the list
 * scrolling past the screen.
 */
import { useTranslation } from 'react-i18next'
import { Button, DataTable, EmptyState, ErrorState, Pager, Pill, Skeleton } from '../ui'
import { DeskTable } from '../DeskTable'
import { shelfLifeLabel } from './helpers'
import type { ItemList } from './useItemList'

export function ItemsListPanel({
  list,
  canManage,
  selectedId,
  onEdit,
  onOpenItem,
}: {
  list: ItemList
  canManage: boolean
  selectedId: string | null
  onEdit: (row: ItemList['rows'][number]) => void
  /** The item page, where a viewer reads one item without editing it. */
  onOpenItem?: (id: string) => void
}) {
  const { t } = useTranslation()
  const { rows, total, page, pageCount, setPage, loading, problem, loadItems } = list

  if (loading) return <Skeleton rows={5} />
  if (problem !== null) return <ErrorState title={t('items.error')} body={problem} onRetry={() => void loadItems()} />

  return (
    <section className="panel">
      {rows.length === 0 ? (
        <div className="panel-body">
          <EmptyState title={t('items.empty.title')} body={t('items.empty.body')} />
        </div>
      ) : (
        <>
          <DeskTable screen="items"
            caption={t('items.title')}
            rows={rows}
            rowKey={(row) => row.id}
            selectedKey={selectedId}
            onRowClick={canManage ? (row) => onEdit(row) : undefined}
            columns={[
              {
                key: 'item',
                label: t('items.col.item'),
                priority: 'primary',
                render: (row) =>
                  onOpenItem === undefined ? (
                    <div>{row.nameAr}</div>
                  ) : (
                    <button
                      type="button"
                      className="link-btn"
                      onClick={(event) => {
                        event.stopPropagation()
                        onOpenItem(row.id)
                      }}
                    >
                      {row.nameAr}
                    </button>
                  ),
                renderCard: (row) => <div>{row.nameAr}</div>,
              },
              {
                key: 'code',
                label: t('items.col.code'),
                priority: 'secondary',
                render: (row) => (
                  <span className="inline-note" dir="ltr">
                    {row.code}
                  </span>
                ),
              },
              {
                key: 'category',
                label: t('items.col.category'),
                priority: 'secondary',
                render: (row) => row.categoryNameAr,
              },
              {
                key: 'shelfLife',
                label: t('items.col.shelfLife'),
                priority: 'secondary',
                render: (row) => shelfLifeLabel(t, row),
              },
              {
                key: 'state',
                label: t('items.col.state'),
                priority: 'extra',
                cellClassName: 'cell-status',
                render: (row) =>
                  row.isActive ? (
                    <Pill tone="ok">{t('items.state.active')}</Pill>
                  ) : (
                    <Pill tone="bad">{t('items.state.stopped')}</Pill>
                  ),
              },
            ]}
            rowActions={
              canManage || onOpenItem !== undefined
                ? (row) => (
                    <div className="row-actions row-actions-flush">
                      {canManage && (
                        <Button variant="ghost" size="sm" type="button" onClick={() => onEdit(row)}>
                          {t('items.edit')}
                        </Button>
                      )}
                      {onOpenItem !== undefined && (
                        <Button variant="ghost" size="sm" type="button" onClick={() => onOpenItem(row.id)}>
                          {t('items.open')}
                        </Button>
                      )}
                    </div>
                  )
                : undefined
            }
          />

          <Pager
            state={t('items.pagerState', {
              page,
              pages: pageCount,
              total,
            })}
            page={page}
            pageCount={pageCount}
            onPrev={() => {
              setPage((value) => Math.max(1, value - 1))
              window.scrollTo({ top: 0 })
            }}
            onNext={() => {
              setPage((value) => Math.min(pageCount, value + 1))
              window.scrollTo({ top: 0 })
            }}
          />
        </>
      )}
    </section>
  )
}
