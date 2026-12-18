/**
 * One count: the book balance of every batch in the chamber beside a box for what
 * was actually counted, the difference worked out as the number is typed, then
 * اغلاق الجرد, which asks once more before it turns the differences into
 * settlements.
 *
 * The phone is the counter's screen, so each line is a card with the number pad and
 * the difference under it; the desk gets the table.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SheetPreview } from '../CountSheet'
import {
  cancelStockCount,
  closeStockCount,
  fetchCount,
  fetchCountSheet,
  refreshCount,
  setCountLine,
  type CountDetail,
} from '../api'
import { Button, DataTable, ErrorState, NumberInput, PageHeader, Pill, Qty, Skeleton, formatDate, formatDateTime, useToast } from '../ui'
import { toLatinDigits } from '../ui/digits'
import { parseCountValue, saveCountDrafts } from './close'
import { errorTextFor } from '../error-messages'
import { afterWrite } from '../query'
import { keysFor } from '../query-keys'
import { openSheetPdf } from './sheet'

export function CountDetailView({ id, canCount, onBack }: { id: string; canCount: boolean; onBack: () => void }) {
  const { t } = useTranslation()
  const { show } = useToast()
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
      setProblem(errorTextFor(error))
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

  /**
   * Write one line. True when the ledger took it.
   *
   * It used to return nothing, so the close below could not tell a line that
   * landed from one that was refused, and the number he typed on an Arabic
   * keyboard became NaN and vanished without a message.
   */
  async function save(batchId: string, raw: string): Promise<boolean> {
    const parsed = parseCountValue(raw, toLatinDigits)
    if (!parsed.ok) {
      if (parsed.reason === 'empty') return true
      const line = lines.find((candidate) => candidate.batchId === batchId)
      setProblem(t('counts.detail.badQty', { item: line?.itemNameAr ?? '' }))
      return false
    }
    setBusy(true)
    setProblem(null)
    try {
      setDetail(await setCountLine(id, batchId, parsed.value))
      setDrafts((current) => {
        const next = { ...current }
        delete next[batchId]
        return next
      })
      return true
    } catch (error) {
      setProblem(errorTextFor(error))
      return false
    } finally {
      setBusy(false)
    }
  }

  /** The line's item, for a message that names what he typed against. */
  const labelOf = (batchId: string): string =>
    lines.find((candidate) => candidate.batchId === batchId)?.itemNameAr ?? batchId

  /**
   * اغلاق الجرد. Whatever is still in a box is written first, because the tap
   * that closes the count is usually the one right after the last number, and a
   * disabled button used to swallow it. If any line does not land, the count does
   * not close and the lines that failed are named.
   */
  async function closeCount() {
    if (busy) return
    const result = await saveCountDrafts(drafts, labelOf, async (batchId, value) => {
      const written = await setCountLine(id, batchId, value)
      setDetail(written)
      setDrafts((current) => {
        const next = { ...current }
        delete next[batchId]
        return next
      })
    }, toLatinDigits)
    if (result.failed.length > 0) {
      const messages = result.failed.map((line) =>
        t(line.reason === 'badQty' ? 'counts.detail.badQty' : 'counts.detail.notSaved', { item: line.label }),
      )
      setProblem([t('counts.detail.closeStopped', { count: result.failed.length }), ...messages].join(' '))
      return
    }
    setConfirming(true)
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
        <Button variant="ghost" type="button" onClick={onBack}>
          {t('counts.detail.back')}
        </Button>
        {detail !== null && (
          <Button variant="ghost" type="button" onClick={() => setSheet(true)}>
            {t('counts.sheet.printSheet')}
          </Button>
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
                <Button variant="ghost" size="sm" type="button"
                  disabled={busy}
                  onClick={() =>
                    void (async () => {
                      setBusy(true)
                      setProblem(null)
                      try {
                        setDetail(await refreshCount(id))
                        setDrafts({})
                      } catch (error) {
                        setProblem(errorTextFor(error))
                      } finally {
                        setBusy(false)
                      }
                    })()
                  }>
                  {t('counts.detail.refresh')}
                </Button>
              )}
            </div>

            <DataTable
              caption={t('counts.detail.lines')}
              rows={lines}
              rowKey={(line) => line.batchId}
              rowClassName={() => 'row-static'}
              columns={[
                {
                  key: 'item',
                  label: t('counts.col.item'),
                  priority: 'primary',
                  render: (line) => (
                    <>
                      {line.itemNameAr}
                      <span className="u-user ie-6" dir="ltr">
                        {line.itemCode}
                      </span>
                    </>
                  ),
                },
                {
                  key: 'expiry',
                  label: t('counts.col.expiry'),
                  priority: 'secondary',
                  render: (line) => <span dir="ltr">{line.expiryDate}</span>,
                },
                {
                  key: 'book',
                  label: t('counts.col.book'),
                  priority: 'secondary',
                  numeric: true,
                  render: (line) => (
                    <>
                      <Qty value={line.bookQty} />
                      {line.stale && <span className="inline-note"> · {t('counts.detail.moved')}</span>}
                    </>
                  ),
                },
                {
                  key: 'counted',
                  label: t('counts.col.countedQty'),
                  priority: 'secondary',
                  numeric: true,
                  block: true,
                  render: (line) => {
                    const raw = drafts[line.batchId]
                    if (!(draft && canCount)) return line.countedQty ?? '—'
                    return (
                      <label className="count-line-field">
                        <span className="data-card-label">{t('counts.col.countedQty')}</span>
                        <NumberInput
                          className="count-input"
                          inputMode="decimal"
                          dir="ltr"
                          value={raw ?? (line.countedQty === null ? '' : String(line.countedQty))}
                          onChange={(value) => setDrafts((current) => ({ ...current, [line.batchId]: value }))}
                          onBlur={(event) => void save(line.batchId, event.target.value)}
                        />
                      </label>
                    )
                  },
                },
                {
                  key: 'diff',
                  label: t('counts.col.diff'),
                  priority: 'secondary',
                  numeric: true,
                  render: (line) => {
                    const raw = drafts[line.batchId]
                    const shown = raw === undefined ? line.countedQty : raw === '' ? null : Number(raw)
                    const diff = shown === null ? null : Number((shown - line.bookQty).toFixed(3))
                    return diff === null || diff === 0 ? '—' : <span dir="ltr">{diff}</span>
                  },
                },
              ]}
            />

            {draft && canCount && (
              <div className="panel-body row-wrap-10">
                <Button variant="primary" type="button"
                  disabled={summary.stale > 0 || busy}
                  loading={busy}
                  onClick={() => void closeCount()}>
                  {t('counts.detail.close')}
                </Button>
                <Button variant="danger" type="button" disabled={busy} onClick={() => setCancelling(true)}>
                  {t('counts.detail.cancel')}
                </Button>
              </div>
            )}

            {detail.count.status === 'closed' && (
              <div className="panel-body">
                <p className="inline-note flush">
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
              <div className="panel panel-confirm">
                <div className="panel-head">
                  <span className="panel-title">{t('counts.close.title')}</span>
                </div>
                <div className="panel-body stack-12">
                  <p className="muted flush">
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
                    <Button variant="ghost" type="button" onClick={() => setConfirming(false)}>
                      {t('common.cancel')}
                    </Button>
                    <Button variant="primary" type="button"
                      disabled={busy}
                      onClick={() =>
                        void (async () => {
                          setBusy(true)
                          setProblem(null)
                          try {
                            setDetail(await closeStockCount(id, closeNote))
                            show(t('counts.closed'))
                            afterWrite('count.close', keysFor('count.close'))
                            setConfirming(false)
                          } catch (error) {
                            setProblem(errorTextFor(error))
                          } finally {
                            setBusy(false)
                          }
                        })()
                      }>
                      {t('counts.close.confirm')}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {cancelling && (
            <div className="dialog" role="dialog" aria-modal="true">
              <div className="panel panel-narrow">
                <div className="panel-head">
                  <span className="panel-title">{t('counts.cancel.title')}</span>
                </div>
                <div className="panel-body stack-12">
                  <p className="muted flush">{t('counts.cancel.body')}</p>
                  <div className="dialog-actions">
                    <Button variant="ghost" type="button" onClick={() => setCancelling(false)}>
                      {t('common.cancel')}
                    </Button>
                    <Button variant="danger" type="button"
                      disabled={busy}
                      onClick={() =>
                        void (async () => {
                          setBusy(true)
                          setProblem(null)
                          try {
                            await cancelStockCount(id)
                            onBack()
                          } catch (error) {
                            setProblem(errorTextFor(error))
                          } finally {
                            setBusy(false)
                          }
                        })()
                      }>
                      {t('counts.cancel.confirm')}
                    </Button>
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
