/**
 * الجرد الفعلي: the physical count of a chamber.
 *
 * The screen has two states. The list of counts, with the one open draft per
 * chamber on top and a button to open a new one. And one count, which is
 * `CountDetailView`.
 *
 * The phone is the counter's screen, so each line is a card with the number pad
 * and the difference under it; the desk gets the table.
 */
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SheetPreview, type SheetLine, type SheetMeta } from '../CountSheet'
import {
  fetchChambers,
  fetchCountSheet,
  fetchCounts,
  openStockCount,
  type Chamber,
  type CountListRow,
} from '../api'
import { Button, DataTable, ErrorState, PageHeader, Pill, Qty, Skeleton, formatDate, formatDateTime, useToast } from '../ui'
import { errorTextFor } from '../error-messages'
import { useQuery, afterWrite } from '../query'
import { KEYS, LOOKUP, keysFor } from '../query-keys'
import { CountDetailView } from './CountDetailView'
import { PAGE, openSheetPdf } from './sheet'

export function Counts({ canCount }: { canCount: boolean }) {
  const { t } = useTranslation()
  const { show } = useToast()
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<'' | 'draft' | 'closed'>('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const loadList = useCallback(
    () => fetchCounts(page, status === '' ? undefined : status),
    [page, status],
  )
  // Page and status are part of the key, or the list never changes under them.
  const list = useQuery(`${KEYS.counts}:${page}:${status}`, loadList)
  const chambers = useQuery(LOOKUP.chambers, useCallback(() => fetchChambers(), []))

  const [newFor, setNewFor] = useState('')
  const [newNote, setNewNote] = useState('')
  // A blank sheet printed on its own, without opening a count first.
  const [sheetFor, setSheetFor] = useState('')
  const [blank, setBlank] = useState<{ meta: SheetMeta; lines: SheetLine[] } | null>(null)

  async function run(work: () => Promise<void>) {
    setBusy(true)
    setProblem(null)
    try {
      await work()
    } catch (error) {
      setProblem(errorTextFor(error))
    } finally {
      setBusy(false)
    }
  }

  if (openId !== null) {
    return (
      <CountDetailView
        id={openId}
        canCount={canCount}
        onBack={() => {
          setOpenId(null)
          list.reload()
        }}
      />
    )
  }

  if (blank !== null) {
    return (
      <SheetPreview
        meta={blank.meta}
        lines={blank.lines}
        onBack={() => setBlank(null)}
        onPrint={() => void run(async () => openSheetPdf(sheetFor))}
      />
    )
  }

  const rows = list.data?.data ?? []
  const total = list.data?.page.total ?? 0
  const pageCount = Math.max(1, Math.ceil(total / PAGE))

  return (
    <div className="page">
      <PageHeader title={t('counts.title')} sub={t('counts.sub')}>
        <select
          className="tap-input counts-filter"
          aria-label={t('counts.filter')}
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as '' | 'draft' | 'closed')
            setPage(1)
          }}
        >
          <option value="">{t('counts.allStatuses')}</option>
          <option value="draft">{t('counts.status.draft')}</option>
          <option value="closed">{t('counts.status.closed')}</option>
        </select>
      </PageHeader>

      {problem !== null && <div className="notice notice-danger">{problem}</div>}

      {canCount && (
        <section className="panel">
          <div className="panel-head">
            <span className="panel-title">{t('counts.new.title')}</span>
          </div>
          <div className="panel-body filters-row-10">
            <label className="field field-200">
              <span>{t('counts.new.chamber')}</span>
              <select value={newFor} onChange={(event) => setNewFor(event.target.value)}>
                <option value="">{t('counts.new.pick')}</option>
                {(chambers.data ?? []).map((chamber: Chamber) => (
                  <option key={chamber.id} value={chamber.id}>
                    {chamber.nameAr}
                  </option>
                ))}
              </select>
            </label>
            <label className="field field-220">
              <span>{t('counts.new.note')}</span>
              <input value={newNote} onChange={(event) => setNewNote(event.target.value)} />
            </label>
            <Button variant="primary" type="button"
              disabled={busy || newFor === ''}
              onClick={() =>
                void run(async () => {
                  const created = await openStockCount(newFor, newNote)
                  show(t('counts.opened'))
                  afterWrite('count.open', keysFor('count.open'))
                  setNewFor('')
                  setNewNote('')
                  list.reload()
                  setOpenId(created.count.id)
                })
              }>
              {t('counts.new.open')}
            </Button>
          </div>
          <div className="panel-body panel-body-flush">
            <p className="inline-note flush">{t('counts.new.hint')}</p>
          </div>
        </section>
      )}

      <section className="panel">
        <div className="panel-head">
          <span className="panel-title">{t('counts.sheet.blankTitle')}</span>
        </div>
        <div className="panel-body filters-row-10">
          <label className="field field-200">
            <span>{t('counts.sheet.chamber')}</span>
            <select value={sheetFor} onChange={(event) => setSheetFor(event.target.value)}>
              <option value="">{t('counts.new.pick')}</option>
              {(chambers.data ?? []).map((chamber: Chamber) => (
                <option key={chamber.id} value={chamber.id}>
                  {chamber.nameAr}
                </option>
              ))}
            </select>
          </label>
          <Button variant="ghost" type="button"
            disabled={busy || sheetFor === ''}
            onClick={() =>
              void run(async () => {
                const sheet = await fetchCountSheet(sheetFor)
                setBlank({
                  meta: {
                    chamberNameAr: sheet.warehouse.nameAr,
                    chamberCode: sheet.warehouse.code,
                    countLabel: t('counts.sheet.noCount'),
                    date: formatDate(new Date().toISOString().slice(0, 10)),
                  },
                  lines: sheet.lines,
                })
              })
            }>
            {t('counts.sheet.openBlank')}
          </Button>
        </div>
        <div className="panel-body panel-body-flush">
          <p className="inline-note flush">{t('counts.sheet.blankHint')}</p>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <span className="panel-title">{t('counts.list')}</span>
        </div>
        {list.loading && <div className="panel-body"><Skeleton rows={3} /></div>}
        {list.error && (
          <div className="panel-body">
            <ErrorState title={t('counts.title')} body={list.error} onRetry={list.reload} />
          </div>
        )}
        {!list.loading && !list.error && rows.length === 0 && (
          <div className="panel-body">
            <p className="muted flush">{t('counts.empty')}</p>
          </div>
        )}
        {rows.length > 0 && (
          <>
            <DataTable
              caption={t('counts.list')}
              rows={rows}
              rowKey={(row) => row.id}
              selectedKey={openId}
              onRowClick={(row) => setOpenId(row.id)}
              rowClassName={() => 'row-pointer'}
              columns={[
                {
                  key: 'chamber',
                  label: t('counts.col.chamber'),
                  priority: 'primary',
                  render: (row) => (
                    <>
                      {row.warehouseNameAr}
                      <span className="u-user ie-6" dir="ltr">
                        {row.warehouseCode}
                      </span>
                    </>
                  ),
                },
                {
                  key: 'opened',
                  label: t('counts.col.opened'),
                  priority: 'secondary',
                  render: (row) => <span className="nowrap">{formatDateTime(row.openedAt)}</span>,
                },
                {
                  key: 'by',
                  label: t('counts.col.by'),
                  priority: 'extra',
                  render: (row) => row.openedBy,
                },
                {
                  key: 'lines',
                  label: t('counts.col.lines'),
                  priority: 'extra',
                  numeric: true,
                  render: (row) => row.lines,
                },
                {
                  key: 'counted',
                  label: t('counts.col.counted'),
                  priority: 'extra',
                  numeric: true,
                  render: (row) => row.counted,
                },
                {
                  key: 'differences',
                  label: t('counts.col.differences'),
                  priority: 'secondary',
                  numeric: true,
                  render: (row) => row.differences,
                },
                {
                  key: 'status',
                  label: t('counts.col.status'),
                  priority: 'secondary',
                  render: (row) => (
                    <Pill tone={row.status === 'draft' ? 'warn' : 'ok'}>{t(`counts.status.${row.status}`)}</Pill>
                  ),
                },
              ]}
            />
          </>
        )}
        {pageCount > 1 && (
          <div className="pager">
            <Button variant="ghost" size="sm" type="button"
              disabled={page === 1}
              onClick={() => setPage((value) => Math.max(1, value - 1))}>
              {t('common.previous')}
            </Button>
            <span className="pager-state">
              {t('counts.pagerState', { page, pages: pageCount, total })}
            </span>
            <Button variant="ghost" size="sm" type="button"
              disabled={page>= pageCount}
              onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>
              {t('common.next')}
            </Button>
          </div>
        )}
      </section>
    </div>
  )
}

