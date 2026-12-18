/**
 * The chambers: one row each, with what it holds and how fresh it is.
 *
 * An empty chamber still has a row: the stock table answers "what is where", and
 * this one answers "what is in there".
 */
import { useTranslation } from 'react-i18next'
import { DataTable, EmptyState, ErrorState, Pill, Qty, Skeleton } from '../ui'
import { bandTone, worstBand } from '../bands'
import type { ChambersState } from './types'

export function ChambersListPanel({ s }: { s: ChambersState }) {
  const { t } = useTranslation()
  const { list } = s
  const { rows, list: query, openId, setOpenId } = list

  if (query.loading) return <Skeleton rows={5} />
  if (query.error) return <ErrorState title={t('chambers.error')} body={query.error} onRetry={query.reload} />

  return (
    <section className="panel">
      {rows.length === 0 ? (
        <div className="panel-body">
          <EmptyState title={t('chambers.none.title')} body={t('chambers.none.body')} />
        </div>
      ) : (
        <DataTable
          caption={t('chambers.title')}
          rows={rows}
          rowKey={(row) => row.id}
          selectedKey={openId}
          onRowClick={(row) => setOpenId(row.id)}
          columns={[
            {
              key: 'code',
              label: t('chambers.col.code'),
              priority: 'primary',
              render: (row) => (
                <span className="strong" dir="ltr">
                  {row.code}
                </span>
              ),
            },
            {
              key: 'name',
              label: t('chambers.col.name'),
              priority: 'secondary',
              render: (row) => row.nameAr,
            },
            {
              key: 'items',
              label: t('chambers.col.items'),
              priority: 'extra',
              numeric: true,
              render: (row) => {
                const empty = Number(row.totals?.cartons ?? 0) === 0
                return empty ? '—' : row.totals?.items
              },
            },
            {
              key: 'cartons',
              label: t('chambers.col.cartons'),
              priority: 'secondary',
              numeric: true,
              render: (row) => {
                const empty = Number(row.totals?.cartons ?? 0) === 0
                return empty ? '—' : <Qty value={row.totals?.cartons ?? 0} />
              },
            },
            {
              key: 'batches',
              label: t('chambers.col.batches'),
              priority: 'extra',
              numeric: true,
              render: (row) => {
                const empty = Number(row.totals?.cartons ?? 0) === 0
                return empty ? '—' : row.totals?.batches
              },
            },
            {
              key: 'freshness',
              label: t('chambers.col.freshness'),
              priority: 'secondary',
              render: (row) => {
                const band = worstBand(row.totals?.bands)
                const empty = Number(row.totals?.cartons ?? 0) === 0
                return empty ? (
                  <span className="inline-note">{t('chambers.empty.short')}</span>
                ) : (
                  <Pill tone={bandTone(band)}>{t(`bandValue.${band}`, { defaultValue: band ?? '' })}</Pill>
                )
              },
            },
            {
              key: 'state',
              label: t('chambers.col.state'),
              priority: 'extra',
              render: (row) =>
                row.isActive ? (
                  <Pill tone="ok">{t('chambers.state.active')}</Pill>
                ) : (
                  <Pill tone="bad">{t('chambers.state.stopped')}</Pill>
                ),
            },
          ]}
        />
      )}
    </section>
  )
}
