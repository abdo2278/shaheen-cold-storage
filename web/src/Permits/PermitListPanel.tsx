/**
 * The register itself: one row per permit, with the number, the date, the
 * direction, how many lines and how much stock, and the state.
 *
 * The same DataTable draws a table on a desk and cards on a phone, so the phone
 * gets the register without a second layout to keep in step.
 */
import { useTranslation } from 'react-i18next'
import { Button, DataTable, EmptyState, ErrorState, Pager, Pill, Skeleton, formatQty } from '../ui'
import { DeskTable } from '../DeskTable'
import { directionLabel, permitDateLabel, statusTone } from './helpers'
import type { PermitList, PermitListRow } from './usePermitList'

export function PermitListPanel({
  list,
  selectedId,
  onOpen,
}: {
  list: PermitList
  /** The permit open in the drawer, marked in the table. */
  selectedId: string | null
  onOpen: (id: string) => void
}) {
  const { t } = useTranslation()
  const { rows, total, page, pageCount, setPage, phoneList, list: query } = list

  if (query.loading) return <Skeleton rows={4} />
  if (query.error) {
    return <ErrorState title={t('permits.error')} body={query.error} onRetry={query.reload} />
  }

  return (
    <section className="panel">
      {rows.length === 0 ? (
        <div className="panel-body">
          <EmptyState title={t('permits.empty.title')} body={t('permits.empty.body')} />
        </div>
      ) : (
        <>
          <div ref={phoneList}>
            <DeskTable<PermitListRow>
              screen="permits"
              caption={t('permits.title')}
              rows={rows}
              rowKey={(row) => row.id}
              selectedKey={selectedId}
              onRowClick={(row) => onOpen(row.id)}
              columns={[
                {
                  key: 'number',
                  label: t('permits.col.number'),
                  priority: 'primary',
                  render: (row) => (
                    <>
                      <span className="strong" dir="ltr">
                        {row.permitNo}
                      </span>
                      {row.matchedOn === 'pass' ? (
                        <div className="inline-note">{t('permits.matchedPass', { no: row.permitPassNo ?? '' })}</div>
                      ) : row.matchedOn === 'permit' ? (
                        <div className="inline-note">{t('permits.matchedPermit')}</div>
                      ) : null}
                    </>
                  ),
                },
                {
                  key: 'date',
                  label: t('permits.col.date'),
                  priority: 'secondary',
                  // A date is one token: it does not break into three lines when
                  // the record panel squeezes the list.
                  cellClassName: 'cell-date',
                  render: (row) => <span dir="ltr">{permitDateLabel(row)}</span>,
                },
                {
                  key: 'direction',
                  label: t('permits.col.direction'),
                  priority: 'extra',
                  render: (row) => directionLabel(t, row),
                },
                {
                  key: 'lines',
                  label: t('permits.col.lines'),
                  priority: 'extra',
                  numeric: true,
                  render: (row) => row.lineCount,
                },
                {
                  key: 'qty',
                  label: t('permits.col.qty'),
                  priority: 'secondary',
                  numeric: true,
                  render: (row) => <span dir="ltr">{formatQty(row.qtyTotal)}</span>,
                },
                {
                  key: 'status',
                  label: t('permits.col.status'),
                  priority: 'secondary',
                  cellClassName: 'cell-status',
                  render: (row) => (
                    <Pill tone={statusTone(row.status)}>{t(`permits.status.${row.status}`)}</Pill>
                  ),
                },
              ]}
              rowActions={(row) => (
                <Button variant="ghost" size="sm" type="button" onClick={() => onOpen(row.id)}>
                  {t('permits.open')}
                </Button>
              )}
            />
          </div>

          <div className="panel-body">
            <Pager
              state={t('permits.pager.state', { page, pages: pageCount, total })}
              page={page}
              pageCount={pageCount}
              onPrev={() => setPage((value) => Math.max(1, value - 1))}
              onNext={() => setPage((value) => Math.min(pageCount, value + 1))}
            />
          </div>
        </>
      )}
    </section>
  )
}
