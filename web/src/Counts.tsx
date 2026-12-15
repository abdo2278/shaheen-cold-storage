/**
 * الجرد الفعلي: the physical count of a chamber.
 *
 * The screen has two states. The list of counts, with the one open draft per
 * chamber on top and a button to open a new one. And one count: the book balance
 * of every batch in the chamber beside a box for what was actually counted, the
 * difference worked out as the number is typed, then اغلاق الجرد, which asks once
 * more before it turns the differences into settlements.
 *
 * The phone is the counter's screen, so each line is a card with the number pad
 * and the difference under it; the desk gets the table.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SheetPreview, type SheetLine, type SheetMeta } from './CountSheet'
import {
  cancelStockCount,
  closeStockCount,
  fetchChambers,
  fetchCount,
  fetchCountSheet,
  fetchCountSheetPdf,
  fetchCounts,
  openStockCount,
  refreshCount,
  setCountLine,
  type Chamber,
  type CountDetail,
  type CountListRow,
} from './api'
import { ErrorState, PageHeader, Pill, Qty, Skeleton, formatDate, formatDateTime, useAsync } from './ui'

const PAGE = 30

/**
 * The server's own A4 sheet for one chamber, opened the way the reports are.
 *
 * The sheet used to be window.print() on the screen, so it left as a picture of
 * the app. It now leaves from the same template as every other printed page
 * (owner, 2026-12-14).
 */
async function openSheetPdf(warehouseId: string): Promise<void> {
  const blob = await fetchCountSheetPdf(warehouseId)
  const tab = window.open('', '_blank')
  const url = URL.createObjectURL(blob)
  if (tab === null) {
    const link = document.createElement('a')
    link.href = url
    link.download = 'count-sheet.pdf'
    link.click()
  } else {
    tab.location.href = url
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export function Counts({ canCount }: { canCount: boolean }) {
  const { t } = useTranslation()
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<'' | 'draft' | 'closed'>('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const loadList = useCallback(
    () => fetchCounts(page, status === '' ? undefined : status),
    [page, status],
  )
  const list = useAsync(loadList)
  const chambers = useAsync(useCallback(() => fetchChambers(), []))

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
      setProblem(error instanceof Error ? error.message : String(error))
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
          className="tap-input"
          style={{ fontSize: 14, minHeight: 34 }}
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
          <div className="panel-body" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
            <label className="field" style={{ minWidth: 200 }}>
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
            <label className="field" style={{ minWidth: 220 }}>
              <span>{t('counts.new.note')}</span>
              <input value={newNote} onChange={(event) => setNewNote(event.target.value)} />
            </label>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || newFor === ''}
              onClick={() =>
                void run(async () => {
                  const created = await openStockCount(newFor, newNote)
                  setNewFor('')
                  setNewNote('')
                  list.reload()
                  setOpenId(created.count.id)
                })
              }
            >
              {t('counts.new.open')}
            </button>
          </div>
          <div className="panel-body" style={{ paddingTop: 0 }}>
            <p className="inline-note" style={{ margin: 0 }}>{t('counts.new.hint')}</p>
          </div>
        </section>
      )}

      <section className="panel">
        <div className="panel-head">
          <span className="panel-title">{t('counts.sheet.blankTitle')}</span>
        </div>
        <div className="panel-body" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
          <label className="field" style={{ minWidth: 200 }}>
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
          <button
            type="button"
            className="btn btn-ghost"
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
            }
          >
            {t('counts.sheet.openBlank')}
          </button>
        </div>
        <div className="panel-body" style={{ paddingTop: 0 }}>
          <p className="inline-note" style={{ margin: 0 }}>{t('counts.sheet.blankHint')}</p>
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
            <p className="muted" style={{ margin: 0 }}>{t('counts.empty')}</p>
          </div>
        )}
        {rows.length > 0 && (
          <>
            <div className="table-scroll desk-only">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('counts.col.chamber')}</th>
                    <th>{t('counts.col.opened')}</th>
                    <th>{t('counts.col.by')}</th>
                    <th className="num">{t('counts.col.lines')}</th>
                    <th className="num">{t('counts.col.counted')}</th>
                    <th className="num">{t('counts.col.differences')}</th>
                    <th>{t('counts.col.status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr
                      key={row.id}
                      onClick={() => setOpenId(row.id)}
                      aria-selected={false}
                      style={{ cursor: 'pointer' }}
                    >
                      <td>
                        {row.warehouseNameAr}
                        <span className="u-user" dir="ltr" style={{ marginInlineEnd: 6 }}>
                          {row.warehouseCode}
                        </span>
                      </td>
                      <td>{formatDateTime(row.openedAt)}</td>
                      <td>{row.openedBy}</td>
                      <td className="num">{row.lines}</td>
                      <td className="num">{row.counted}</td>
                      <td className="num">{row.differences}</td>
                      <td>
                        <Pill tone={row.status === 'draft' ? 'warn' : 'ok'}>
                          {t(`counts.status.${row.status}`)}
                        </Pill>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="list-plain counts-phone">
              {rows.map((row) => (
                <li key={row.id} onClick={() => setOpenId(row.id)}>
                  <div className="ci-main">
                    <span>{row.warehouseNameAr}</span>
                    <Pill tone={row.status === 'draft' ? 'warn' : 'ok'}>
                      {t(`counts.status.${row.status}`)}
                    </Pill>
                  </div>
                  <div className="ci-sub">
                    <span dir="ltr">{row.warehouseCode}</span>
                    <span>{formatDateTime(row.openedAt)}</span>
                    <span>
                      {t('counts.col.differences')}: {row.differences}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
        {pageCount > 1 && (
          <div className="pager">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={page === 1}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
            >
              {t('common.previous')}
            </button>
            <span className="pager-state">
              {t('counts.pagerState', { page, pages: pageCount, total })}
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={page >= pageCount}
              onClick={() => setPage((value) => Math.min(pageCount, value + 1))}
            >
              {t('common.next')}
            </button>
          </div>
        )}
      </section>
    </div>
  )
}

function CountDetailView({ id, canCount, onBack }: { id: string; canCount: boolean; onBack: () => void }) {
  const { t } = useTranslation()
  const [detail, setDetail] = useState<CountDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [confirming, setConfirming] = useState(false)
  const [closeNote, setCloseNote] = useState('')
  const [cancelling, setCancelling] = useState(false)
  const [sheet, setSheet] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setProblem(null)
    try {
      setDetail(await fetchCount(id))
      setDrafts({})
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  const lines = detail?.lines ?? []
  /* The number he just typed counts before the box is left. These cards used to
     read the server's answer only, so while he typed they said 0 while the row
     in front of him already said -10, which reads as "my entry did not
     register". */
  const typedQty = useCallback(
    (line: CountDetail['lines'][number]): number | null => {
      const raw = drafts[line.batchId]
      if (raw === undefined) return line.countedQty
      if (raw.trim() === '') return null
      const value = Number(raw)
      return Number.isFinite(value) ? value : null
    },
    [drafts],
  )
  const summary = useMemo(() => {
    const counted = lines.filter((line) => typedQty(line) !== null)
    const differences = counted.filter((line) => typedQty(line) !== line.bookQty)
    const net = differences.reduce((sum, line) => sum + (typedQty(line)! - line.bookQty), 0)
    const stale = lines.filter((line) => line.stale).length
    return { counted: counted.length, differences: differences.length, net: Number(net.toFixed(3)), stale }
  }, [lines, typedQty])

  const draft = detail?.count.status === 'draft'

  async function save(batchId: string, raw: string) {
    const trimmed = raw.trim()
    if (trimmed === '') return
    const value = Number(trimmed)
    if (!Number.isFinite(value) || value < 0) return
    setBusy(true)
    setProblem(null)
    try {
      setDetail(await setCountLine(id, batchId, value))
      setDrafts((current) => {
        const next = { ...current }
        delete next[batchId]
        return next
      })
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  if (sheet && detail !== null) {
    return (
      <SheetPreview
        meta={{
          chamberNameAr: detail.count.warehouseNameAr,
          chamberCode: detail.count.warehouseCode,
          countLabel: `#${detail.count.id.slice(0, 8)}`,
          date: formatDate(detail.count.openedAt.slice(0, 10)),
        }}
        lines={detail.lines.map((line) => ({
          batchId: line.batchId,
          itemCode: line.itemCode,
          itemNameAr: line.itemNameAr,
          productionDate: line.productionDate,
          expiryDate: line.expiryDate,
        }))}
        onBack={() => setSheet(false)}
        onPrint={() => void openSheetPdf(detail.count.warehouseId)}
      />
    )
  }

  return (
    <div className="page">
      <PageHeader
        title={t('counts.detail.title', { chamber: detail?.count.warehouseNameAr ?? '' })}
        sub={
          detail === null
            ? undefined
            : t('counts.detail.sub', {
                status: t(`counts.status.${detail.count.status}`),
                opened: formatDateTime(detail.count.openedAt),
                by: detail.count.openedBy,
              })
        }
      >
        <button type="button" className="btn btn-ghost" onClick={onBack}>
          {t('counts.detail.back')}
        </button>
        {detail !== null && (
          <button type="button" className="btn btn-ghost" onClick={() => setSheet(true)}>
            {t('counts.sheet.printSheet')}
          </button>
        )}
      </PageHeader>

      {problem !== null && <div className="notice notice-danger">{problem}</div>}
      {loading && <Skeleton rows={4} />}

      {detail !== null && (
        <>
          <div className="stats">
            <div className="stat">
              <span className="stat-label">{t('counts.col.counted')}</span>
              <span className="stat-value">{summary.counted}</span>
            </div>
            <div className="stat">
              <span className="stat-label">{t('counts.col.differences')}</span>
              <span className="stat-value">{summary.differences}</span>
            </div>
            <div className="stat">
              <span className="stat-label">{t('counts.detail.net')}</span>
              <span className="stat-value" dir="ltr">
                {summary.net}
              </span>
            </div>
          </div>

          {summary.stale > 0 && draft && (
            <div className="notice notice-warn">{t('counts.detail.stale', { count: summary.stale })}</div>
          )}

          <section className="panel">
            <div className="panel-head">
              <span className="panel-title">{t('counts.detail.lines')}</span>
              {draft && canCount && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={busy}
                  onClick={() =>
                    void (async () => {
                      setBusy(true)
                      setProblem(null)
                      try {
                        setDetail(await refreshCount(id))
                        setDrafts({})
                      } catch (error) {
                        setProblem(error instanceof Error ? error.message : String(error))
                      } finally {
                        setBusy(false)
                      }
                    })()
                  }
                >
                  {t('counts.detail.refresh')}
                </button>
              )}
            </div>

            <div className="table-scroll desk-only">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('counts.col.item')}</th>
                    <th>{t('counts.col.expiry')}</th>
                    <th className="num">{t('counts.col.book')}</th>
                    <th className="num">{t('counts.col.countedQty')}</th>
                    <th className="num">{t('counts.col.diff')}</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line) => {
                    const raw = drafts[line.batchId]
                    const shown = raw === undefined ? line.countedQty : raw === '' ? null : Number(raw)
                    const diff = shown === null ? null : Number((shown - line.bookQty).toFixed(3))
                    return (
                      <tr key={line.batchId} style={{ cursor: 'default' }}>
                        <td>
                          {line.itemNameAr}
                          <span className="u-user" dir="ltr" style={{ marginInlineEnd: 6 }}>
                            {line.itemCode}
                          </span>
                        </td>
                        <td>{line.expiryDate}</td>
                        <td className="num">
                          <Qty value={line.bookQty} />
                          {line.stale && <span className="inline-note"> · {t('counts.detail.moved')}</span>}
                        </td>
                        <td className="num">
                          {draft && canCount ? (
                            <input
                              className="count-input"
                              inputMode="decimal"
                              dir="ltr"
                              value={raw ?? (line.countedQty === null ? '' : String(line.countedQty))}
                              onChange={(event) =>
                                setDrafts((current) => ({ ...current, [line.batchId]: event.target.value }))
                              }
                              onBlur={(event) => void save(line.batchId, event.target.value)}
                            />
                          ) : (
                            (line.countedQty ?? '—')
                          )}
                        </td>
                        <td className="num">
                          {diff === null || diff === 0 ? '—' : <span dir="ltr">{diff}</span>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <ul className="list-plain counts-lines-phone">
              {lines.map((line) => {
                const raw = drafts[line.batchId]
                const shown = raw === undefined ? line.countedQty : raw === '' ? null : Number(raw)
                const diff = shown === null ? null : Number((shown - line.bookQty).toFixed(3))
                return (
                  <li key={line.batchId}>
                    <div className="ci-main">
                      <span>{line.itemNameAr}</span>
                      <span className="num">
                        {diff === null || diff === 0 ? '—' : <span dir="ltr">{diff}</span>}
                      </span>
                    </div>
                    <div className="ci-sub">
                      <span dir="ltr">{line.itemCode}</span>
                      <span dir="ltr">{line.expiryDate}</span>
                      <span>
                        {t('counts.col.book')}: <Qty value={line.bookQty} />
                      </span>
                      {line.stale && <span>{t('counts.detail.moved')}</span>}
                    </div>
                    {draft && canCount && (
                      <div className="count-line-input">
                        <label>
                          <span>{t('counts.col.countedQty')}</span>
                          <input
                            className="count-input"
                            inputMode="decimal"
                            dir="ltr"
                            value={raw ?? (line.countedQty === null ? '' : String(line.countedQty))}
                            onChange={(event) =>
                              setDrafts((current) => ({ ...current, [line.batchId]: event.target.value }))
                            }
                            onBlur={(event) => void save(line.batchId, event.target.value)}
                          />
                        </label>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>

            {draft && canCount && (
              <div className="panel-body" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={summary.stale > 0}
                  onClick={() =>
                    void (async () => {
                      // Whatever is still in a box is written first: the tap that
                      // closes the count is usually the one right after the last
                      // number, and a disabled button swallowed it.
                      for (const [batchId, raw] of Object.entries(drafts)) {
                        if (raw.trim() !== '') await save(batchId, raw)
                      }
                      setConfirming(true)
                    })()
                  }
                >
                  {t('counts.detail.close')}
                </button>
                <button type="button" className="btn btn-danger" disabled={busy} onClick={() => setCancelling(true)}>
                  {t('counts.detail.cancel')}
                </button>
              </div>
            )}

            {detail.count.status === 'closed' && (
              <div className="panel-body">
                <p className="inline-note" style={{ margin: 0 }}>
                  {t('counts.detail.closedLine', {
                    by: detail.count.closedBy ?? '',
                    at: detail.count.closedAt === null ? '' : formatDateTime(detail.count.closedAt),
                  })}
                </p>
              </div>
            )}
          </section>

          {confirming && (
            <div className="dialog" role="dialog" aria-modal="true">
              <div className="panel" style={{ maxWidth: 460, margin: '0 auto', width: '100%' }}>
                <div className="panel-head">
                  <span className="panel-title">{t('counts.close.title')}</span>
                </div>
                <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <p className="muted" style={{ margin: 0 }}>
                    {t('counts.close.body', {
                      differences: summary.differences,
                      net: summary.net,
                    })}
                  </p>
                  <label className="field">
                    <span>{t('counts.close.note')}</span>
                    <input value={closeNote} onChange={(event) => setCloseNote(event.target.value)} />
                  </label>
                  <div className="dialog-actions">
                    <button type="button" className="btn btn-ghost" onClick={() => setConfirming(false)}>
                      {t('common.cancel')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busy}
                      onClick={() =>
                        void (async () => {
                          setBusy(true)
                          setProblem(null)
                          try {
                            setDetail(await closeStockCount(id, closeNote))
                            setConfirming(false)
                          } catch (error) {
                            setProblem(error instanceof Error ? error.message : String(error))
                          } finally {
                            setBusy(false)
                          }
                        })()
                      }
                    >
                      {t('counts.close.confirm')}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {cancelling && (
            <div className="dialog" role="dialog" aria-modal="true">
              <div className="panel" style={{ maxWidth: 420, margin: '0 auto', width: '100%' }}>
                <div className="panel-head">
                  <span className="panel-title">{t('counts.cancel.title')}</span>
                </div>
                <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <p className="muted" style={{ margin: 0 }}>{t('counts.cancel.body')}</p>
                  <div className="dialog-actions">
                    <button type="button" className="btn btn-ghost" onClick={() => setCancelling(false)}>
                      {t('common.cancel')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      disabled={busy}
                      onClick={() =>
                        void (async () => {
                          setBusy(true)
                          setProblem(null)
                          try {
                            await cancelStockCount(id)
                            onBack()
                          } catch (error) {
                            setProblem(error instanceof Error ? error.message : String(error))
                          } finally {
                            setBusy(false)
                          }
                        })()
                      }
                    >
                      {t('counts.cancel.confirm')}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
