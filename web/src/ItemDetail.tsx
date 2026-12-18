/**
 * One item, everything about it.
 *
 * The same numbers the stock report shows: the chambers that hold it and how
 * much in each, its batches with their dates and their state word, and every
 * movement it ever took part in. The production-date range narrows all three at
 * once, so a page filtered to a season shows that season's chambers and
 * movements too, not a mix.
 *
 * A storekeeper sees his own chambers here for the same reason he sees them on
 * the stock report: the server scopes the read, this page draws what it is given.
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchItemOverview, type ItemPageBody } from './api'
import { rowClass, useTable } from './table-tools'
import { DataTable, DateField, ErrorState, PageHeader, Qty, Skeleton, formatDate, formatQty } from './ui'
import { Button } from './ui'
import { errorTextFor } from './error-messages'

const BAND_KEY: Record<string, string> = {
  expired: 'expired',
  red: 'expiredSoon',
  orange: 'soon',
  yellow: 'watch',
  green: 'fresh',
}

/** The movement types a row can be filtered down to. */
const MOVE_TYPES = ['inflow', 'outflow', 'return', 'adjustment', 'reversal']

export function ItemDetail({
  itemId,
  onBack,
  onOpenPermit,
}: {
  itemId: string
  onBack: () => void
  /** Open the permit a movement came from (owner, 2026-12-12). */
  onOpenPermit?: (permitId: string) => void
}) {
  const { t } = useTranslation()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [body, setBody] = useState<ItemPageBody | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  // The same search and paging the reports use: the owner will not scroll to the
  // end of a long ledger (2026-12-12), and one pattern is easier than two.
  const [moveType, setMoveType] = useState('')
  const batchesTable = useTable(body?.batches ?? [], (row) =>
    [row.chamberCode, row.productionDate, row.expiryDate, row.band].join(' '),
  )
  const movementsTable = useTable(
    (body?.movements ?? []).filter((row) => moveType === '' || row.type === moveType),
    (row) =>
      [row.movementDate, row.type, row.chamberCode, row.productionDate, row.permitNo ?? '', row.qtyDelta].join(' '),
  )

  const load = useCallback(() => {
    setLoading(true)
    fetchItemOverview(itemId, from === '' ? undefined : from, to === '' ? undefined : to)
      .then((answer) => {
        setBody(answer)
        setProblem(null)
      })
      .catch((failure: unknown) => setProblem(errorTextFor(failure)))
      .finally(() => setLoading(false))
  }, [itemId, from, to])

  useEffect(() => {
    load()
  }, [load])

  if (problem !== null) {
    return <ErrorState title={t('itemDetail.error')} body={problem} onRetry={load} />
  }
  if (loading && body === null) return <Skeleton rows={4} />
  if (body === null) return null

  const filtered = from !== '' || to !== ''

  return (
    <div className="page">
      <button type="button" className="btn btn-ghost item-back" onClick={onBack}>
        {t('itemDetail.back')}
      </button>

      <PageHeader
        title={body.item.nameAr}
        sub={`${body.item.code} · ${body.item.categoryName}`}
      />

      <section className="panel">
        <div className="panel-body filters-row">
          {/* The heading names the control, so من and إلى can stay two words. */}
          <div className="date-filter">
            <span className="date-filter-title">{t('itemDetail.filterBy')}</span>
            <div className="date-filter-row">
              <label className="field">
                <span>{t('itemDetail.from')}</span>
                <DateField value={from} onChange={setFrom} label={t('itemDetail.from')} />
              </label>
              <label className="field">
                <span>{t('itemDetail.to')}</span>
                <DateField value={to} onChange={setTo} label={t('itemDetail.to')} />
              </label>
            </div>
          </div>
          {filtered && (
            <Button type="button" onClick={() => { setFrom(''); setTo('') }}>
              {t('itemDetail.clear')}
            </Button>
          )}
          <div className="totals-end">
            <div className="inline-note">{t('itemDetail.total')}</div>
            <div className="total-value">
              <Qty value={body.totals.qty} /> <span className="inline-note">{t('itemDetail.cartons')}</span>
            </div>
            <div className="inline-note">
              {t('itemDetail.summary', { batches: body.totals.batches, chambers: body.totals.chambers })}
            </div>
          </div>
        </div>
      </section>

      <section className="panel">
        <h3 className="section-title">{t('itemDetail.chambers')}</h3>
        {body.chambers.length === 0 ? (
          <p className="inline-note">{t('itemDetail.noChambers')}</p>
        ) : (
          <>
            <DataTable
              caption={t('itemDetail.chambers')}
              rows={body.chambers}
              rowKey={(row) => row.warehouseId}
              columns={[
                {
                  key: 'chamber',
                  label: t('itemDetail.chamber'),
                  priority: 'primary',
                  render: (row) => (
                    <>
                      <div className="strong">{row.nameAr}</div>
                      <div className="inline-note" dir="ltr">
                        {row.code}
                      </div>
                    </>
                  ),
                },
                {
                  key: 'batches',
                  label: t('itemDetail.batchesCount'),
                  priority: 'secondary',
                  render: (row) => formatQty(row.batchCount),
                },
                {
                  key: 'qty',
                  label: t('itemDetail.qty'),
                  priority: 'secondary',
                  numeric: true,
                  render: (row) => <Qty value={row.qty} />,
                },
              ]}
            />
          </>
        )}
      </section>

      <section className="panel">
        <h3 className="section-title">{t('itemDetail.batches')}</h3>
        {body.batches.length === 0 ? (
          <p className="inline-note">{t('itemDetail.noBatches')}</p>
        ) : (
          <>
            {batchesTable.tools}
            <DataTable
              caption={t('itemDetail.batches')}
              rows={batchesTable.visible}
              rowKey={(entry) => entry.row.batchId}
              rowClassName={(entry) => rowClass(entry.offPage)}
              columns={[
                {
                  key: 'chamber',
                  label: t('itemDetail.chamber'),
                  priority: 'primary',
                  render: ({ row }) => <span dir="ltr">{row.chamberCode}</span>,
                },
                {
                  key: 'production',
                  label: t('itemDetail.production'),
                  priority: 'secondary',
                  render: ({ row }) => <span dir="ltr">{formatDate(row.productionDate)}</span>,
                },
                {
                  key: 'expiry',
                  label: t('itemDetail.expiry'),
                  priority: 'secondary',
                  render: ({ row }) => <span dir="ltr">{formatDate(row.expiryDate)}</span>,
                },
                {
                  key: 'state',
                  label: t('itemDetail.state'),
                  priority: 'secondary',
                  render: ({ row }) => t(`itemDetail.band.${BAND_KEY[row.band] ?? 'fresh'}`),
                },
                {
                  key: 'qty',
                  label: t('itemDetail.qty'),
                  priority: 'extra',
                  numeric: true,
                  render: ({ row }) => <Qty value={row.qty} />,
                },
              ]}
            />
          </>
        )}
      </section>

      <section className="panel">
        <h3 className="section-title">{t('itemDetail.movements')}</h3>
        <div className="move-filter">
          <label className="field">
            <span>{t('itemDetail.moveType')}</span>
            <select value={moveType} onChange={(event) => setMoveType(event.target.value)}>
              <option value="">{t('itemDetail.moveTypeAll')}</option>
              {MOVE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(`itemDetail.move.${type}`, { defaultValue: type })}
                </option>
              ))}
            </select>
          </label>
        </div>
        {movementsTable.tools}
        {body.movements.length === 0 ? (
          <p className="inline-note">{t('itemDetail.noMovements')}</p>
        ) : (
          <>
            <DataTable
              caption={t('itemDetail.movements')}
              rows={movementsTable.visible}
              rowKey={(entry) => entry.row.id}
              rowClassName={(entry) => rowClass(entry.offPage)}
              columns={[
                {
                  key: 'date',
                  label: t('itemDetail.date'),
                  priority: 'secondary',
                  render: ({ row }) => <span dir="ltr">{formatDate(row.movementDate)}</span>,
                },
                {
                  key: 'type',
                  label: t('itemDetail.type'),
                  priority: 'primary',
                  render: ({ row }) => t(`itemDetail.move.${row.type}`, { defaultValue: row.type }),
                },
                {
                  key: 'chamber',
                  label: t('itemDetail.chamber'),
                  priority: 'secondary',
                  render: ({ row }) => <span dir="ltr">{row.chamberCode}</span>,
                },
                {
                  key: 'production',
                  label: t('itemDetail.production'),
                  priority: 'extra',
                  render: ({ row }) => <span dir="ltr">{formatDate(row.productionDate)}</span>,
                },
                {
                  key: 'qty',
                  label: t('itemDetail.qty'),
                  priority: 'secondary',
                  numeric: true,
                  render: ({ row }) => <Qty value={row.qtyDelta} />,
                },
                {
                  key: 'paper',
                  label: t('itemDetail.paper'),
                  priority: 'extra',
                  render: ({ row }) =>
                    row.permitId ? (
                      <Button variant="ghost" size="sm" type="button" onClick={() => onOpenPermit?.(row.permitId as string)}>
                        {row.permitNo ?? t('itemDetail.paper')}
                      </Button>
                    ) : (
                      <span dir="ltr">{row.permitNo ?? row.destinationName ?? t('batches.movNoPermit')}</span>
                    ),
                },
              ]}
            />
          </>
        )}
      </section>
    </div>
  )
}
