/**
 * الاستيراد: the workbook comes in as a preview first, and writes only on commit.
 *
 * The preview reads the file, cleans every row and reports what it found, so a
 * corrected file can be read again as often as needed without touching the live
 * tables. The commit writes once. An undo removes exactly what one run created,
 * which is what makes a trial import safe to try.
 *
 * The real workbook is company data and never leaves this machine: the screen
 * only ever holds the file the admin picks in the browser.
 */
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  commitImport,
  fetchImportRuns,
  createImportChambers,
  previewImport,
  undoImportRun,
  type ImportPreview,
  type ImportRunRow,
} from './api'
import { fetchImportRun, type ImportRunDetail } from './api-import-runs'
import { EmptyState, ErrorState, PageHeader, Pill, Skeleton, formatDateTime, useAsync } from './ui'

function kilobytes(bytes: number): string {
  if (bytes <= 0) return '—'
  return `${Math.round(bytes / 1024)} KB`
}

/** The check's one-line comparison in the language on screen. */
function checkLine(
  check: { detail?: string | null; detailAr?: string | null; ar?: { expected: string; actual: string } },
  arabic: boolean,
): string | null {
  if (arabic) {
    const value = check.detailAr ?? (check.ar === undefined ? null : `${check.ar.expected} | ${check.ar.actual}`)
    return value ?? check.detail ?? null
  }
  return check.detail ?? null
}

export function Import({ canRun = false }: { canRun?: boolean }) {
  const { t, i18n } = useTranslation()
  // Arabic screens show the Arabic the server sent with each item, never the
  // English the same item was written as. Nothing in the import is English-only.
  const arabic = i18n.language === 'ar'
  const fileInput = useRef<HTMLInputElement | null>(null)
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const runs = useAsync(useCallback(() => fetchImportRuns(), []))

  // سجل الاستيراد: a run you can open. The list says which files came in; this
  // says what one of them did, so a rejected row can be traced to its sheet and
  // row number without opening the workbook again.
  const [openRunId, setOpenRunId] = useState<string | null>(null)
  const [runDetail, setRunDetail] = useState<ImportRunDetail | null>(null)
  const [runProblem, setRunProblem] = useState<string | null>(null)
  const [runLoading, setRunLoading] = useState(false)

  async function openRun(runId: string) {
    if (openRunId === runId) {
      setOpenRunId(null)
      setRunDetail(null)
      setRunProblem(null)
      return
    }
    setOpenRunId(runId)
    setRunDetail(null)
    setRunProblem(null)
    setRunLoading(true)
    try {
      setRunDetail(await fetchImportRun(runId))
    } catch (failure) {
      setRunProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setRunLoading(false)
    }
  }

  async function readFile() {
    const file = fileInput.current?.files?.[0]
    if (file === undefined) {
      setProblem(t('import.pickFile'))
      return
    }
    setBusy(true)
    setProblem(null)
    setNotice(null)
    setPreview(null)
    try {
      setPreview(await previewImport(file))
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(false)
    }
  }

  async function addChambers() {
    if (preview === null) return
    setBusy(true)
    setProblem(null)
    try {
      const made = await createImportChambers(preview.runId)
      setNotice(t('import.chambers.added', { count: made.created.length }))
      // The rows were cleaned against the old register: read the same file again.
      const file = fileInput.current?.files?.[0]
      if (file !== undefined) setPreview(await previewImport(file))
      else setPreview(null)
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(false)
    }
  }

  async function commit() {
    if (preview === null) return
    setBusy(true)
    setProblem(null)
    try {
      await commitImport(preview.token)
      setNotice(t('import.committed'))
      setPreview(null)
      if (fileInput.current !== null) fileInput.current.value = ''
      runs.reload()
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(false)
    }
  }

  async function undo(run: ImportRunRow) {
    if (!window.confirm(t('import.undoConfirm', { file: run.fileName }))) return
    setBusy(true)
    setProblem(null)
    try {
      await undoImportRun(run.id)
      setNotice(t('import.undone'))
      runs.reload()
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <PageHeader title={t('import.title')} sub={t('import.sub')} />

      {notice !== null && <div className="notice notice-ok">{notice}</div>}

      <section className="panel">
        <div className="panel-head">
          <span className="panel-title">{t('import.preview')}</span>
        </div>
        <div className="panel-body">
          <p className="muted">{t('import.help')}</p>
          <div className="field-row">
            <label className="field items-search">
              <span>{t('import.file')}</span>
              <input ref={fileInput} type="file" accept=".xlsx" />
            </label>
            <button type="button" className="btn btn-primary" disabled={busy || !canRun} onClick={() => void readFile()}>
              {busy ? t('import.reading') : t('import.read')}
            </button>
          </div>
          {problem !== null && <p className="form-error">{problem}</p>}

          {preview !== null && (
            <>
              <h4 className="sub-title">{t('import.summary')}</h4>
              <div className="stats" style={{ marginBlockEnd: 12 }}>
                <div className="stat">
                  <span className="stat-label">{t('import.count.movements')}</span>
                  <span className="stat-value">{preview.counts.validMovements}</span>
                </div>
                <div className="stat">
                  <span className="stat-label">{t('import.count.rejected')}</span>
                  <span className="stat-value">{preview.counts.rejectedMovements}</span>
                </div>
                <div className="stat">
                  <span className="stat-label">{t('import.count.batches')}</span>
                  <span className="stat-value">{preview.counts.validBatches}</span>
                </div>
                <div className="stat">
                  <span className="stat-label">{t('import.count.permits')}</span>
                  <span className="stat-value">{preview.counts.distinctPermits}</span>
                </div>
              </div>

              {(preview.chambers.missing.length > 0 || preview.chambers.nearMisses.length > 0) && (
                <div className="chamber-find">
                  {preview.chambers.missing.length > 0 && (
                    <>
                      <h4 className="sub-title">{t('import.chambers.missingTitle')}</h4>
                      <p className="muted">{t('import.chambers.missingHint')}</p>
                      <ul className="list-plain stacked">
                        {preview.chambers.missing.map((chamber) => (
                          <li key={chamber.name}>
                            <div className="ci-main">
                              <span>{chamber.name}</span>
                              <span className="num">{t('import.chambers.rows', { count: chamber.rows })}</span>
                            </div>
                          </li>
                        ))}
                      </ul>
                      <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void addChambers()}>
                        {t('import.chambers.addAll', { count: preview.chambers.missing.length })}
                      </button>
                    </>
                  )}
                  {preview.chambers.nearMisses.length > 0 && (
                    <>
                      <h4 className="sub-title">{t('import.chambers.nearTitle')}</h4>
                      <p className="muted">{t('import.chambers.nearHint')}</p>
                      <ul className="list-plain stacked">
                        {preview.chambers.nearMisses.map((chamber) => (
                          <li key={chamber.name}>
                            <div className="ci-main">
                              <span>{chamber.name}</span>
                              <span className="num">{t('import.chambers.rows', { count: chamber.rows })}</span>
                            </div>
                            <div className="ci-sub">
                              <span>{t('import.chambers.looksLike', { name: chamber.existingName, code: chamber.existingCode })}</span>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              )}

              {preview.issues.length > 0 && (
                <>
                  <h4 className="sub-title">{t('import.issues.title')}</h4>
                  <ul className="list-plain stacked">
                    {preview.issues.map((issue) => (
                      <li key={issue.code}>
                        <div className="ci-main">
                          <span>{t(`import.issue.${issue.code}`, { defaultValue: issue.code })}</span>
                          <span className="num">{issue.count}</span>
                        </div>
                        {(issue.code === 'WAREHOUSE_UNKNOWN' || issue.code === 'CHAMBER_NOT_IN_REGISTER') && (
                          <div className="ci-sub">
                            <span>{t('import.issues.chamberHint')}</span>
                          </div>
                        )}
                        {issue.examples.length > 0 && (
                          <div className="ci-sub">
                            <span>{(arabic ? issue.examplesAr : issue.examples).slice(0, 3).join(' · ')}</span>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}

              <h4 className="sub-title">{t('import.checks')}</h4>
              <p className="muted">
                {t('import.checksResult', {
                  passedText: t('import.checks', { count: preview.passed }),
                  failedText: t('import.checks', { count: preview.failed }),
                })}
              </p>
              <ul className="list-plain">
                {preview.checks.map((check) => (
                  <li key={check.name}>
                    <div className="ci-main">
                      <span>
                        {arabic && check.ar !== undefined && check.ar.title !== ''
                          ? check.ar.title
                          : t(`import.checkCode.${check.name}`, { defaultValue: t(`import.check.${check.name}`, { defaultValue: check.name }) })}
                      </span>
                      <Pill tone={check.passed ? 'ok' : 'bad'}>
                        {check.passed ? t('import.pass') : t('import.fail')}
                      </Pill>
                    </div>
                    {checkLine(check, arabic) !== null && (
                      <div className="ci-sub">
                        <span>{checkLine(check, arabic)}</span>
                      </div>
                    )}
                  </li>
                ))}
              </ul>

              {preview.storekeepers.length > 0 && (
                <>
                  <h4 className="sub-title">{t('import.storekeepers')}</h4>
                  <p className="muted">{t('import.storekeepersHelp')}</p>
                  <ul className="list-plain">
                    {preview.storekeepers.map((keeper) => (
                      <li key={keeper.name}>
                        <div className="ci-main">
                          <span>{keeper.name}</span>
                          <span className="num">{keeper.rows}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}

              <div className="row-actions">
                <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void commit()}>
                  {t('import.commit')}
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setPreview(null)}>
                  {t('common.cancel')}
                </button>
              </div>
            </>
          )}
        </div>
      </section>

      <section className="panel" style={{ marginBlockStart: 16 }}>
        <div className="panel-head">
          <span className="panel-title">{t('import.runs')}</span>
        </div>
        {runs.loading && <div className="panel-body"><Skeleton rows={2} /></div>}
        {runs.error && (
          <div className="panel-body">
            <ErrorState title={t('import.runsError')} body={runs.error} onRetry={runs.reload} />
          </div>
        )}
        {!runs.loading && !runs.error && (runs.data ?? []).length === 0 && (
          <div className="panel-body">
            <EmptyState title={t('import.runsEmpty')} />
          </div>
        )}
        {!runs.loading && !runs.error && (runs.data ?? []).length > 0 && (
          <div className="desk-only table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t('import.col.file')}</th>
                  <th>{t('import.col.when')}</th>
                  <th>{t('import.col.size')}</th>
                  <th>{t('import.col.status')}</th>
                  <th>{t('import.col.action')}</th>
                </tr>
              </thead>
              <tbody>
                {(runs.data ?? []).map((run) => (
                  <tr key={run.id} aria-selected={run.id === openRunId} onClick={() => void openRun(run.id)}>
                    <td>{run.fileName}</td>
                    <td dir="ltr">{formatDateTime(run.createdAt)}</td>
                    <td dir="ltr">{kilobytes(run.byteSize)}</td>
                    <td>
                      <Pill tone={run.status === 'committed' ? 'ok' : run.status === 'undone' ? 'bad' : 'neutral'}>
                        {t(`import.status.${run.status}`, { defaultValue: run.status })}
                      </Pill>
                    </td>
                    <td>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void openRun(run.id)}>
                        {openRunId === run.id ? t('import.detail.close') : t('import.detail.open')}
                      </button>
                      {run.status === 'committed' && canRun && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={busy}
                          onClick={(event) => {
                            event.stopPropagation()
                            void undo(run)
                          }}
                        >
                          {t('import.undo')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!runs.loading && !runs.error && (runs.data ?? []).length > 0 && (
          <ul className="list-plain import-phone">
            {(runs.data ?? []).map((run) => (
              <li key={run.id}>
                <div className="ci-main">
                  <span>{run.fileName}</span>
                  <Pill tone={run.status === 'committed' ? 'ok' : run.status === 'undone' ? 'bad' : 'neutral'}>
                    {t(`import.status.${run.status}`, { defaultValue: run.status })}
                  </Pill>
                </div>
                <div className="ci-sub">
                  <span dir="ltr">{formatDateTime(run.createdAt)}</span>
                  <span dir="ltr">{kilobytes(run.byteSize)}</span>
                </div>
                <div className="row-actions">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void openRun(run.id)}>
                    {openRunId === run.id ? t('import.detail.close') : t('import.detail.open')}
                  </button>
                  {run.status === 'committed' && canRun && (
                    <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void undo(run)}>
                      {t('import.undo')}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        {openRunId !== null && (
          <div className="panel-body" style={{ borderBlockStart: '1px solid var(--line)' }}>
            {runLoading && <Skeleton rows={3} />}
            {!runLoading && runProblem !== null && <p className="form-error">{runProblem}</p>}
            {!runLoading && runProblem === null && runDetail !== null && (
              <>
                <h4 className="sub-title">{t('import.detail.title')}</h4>
                <dl className="kv">
                  <div>
                    <dt>{t('import.col.file')}</dt>
                    <dd>{runDetail.fileName}</dd>
                  </div>
                  <div>
                    <dt>{t('import.col.when')}</dt>
                    <dd dir="ltr">{formatDateTime(runDetail.createdAt)}</dd>
                  </div>
                  <div>
                    <dt>{t('import.detail.sha')}</dt>
                    <dd dir="ltr">{runDetail.fileSha256.slice(0, 12)}</dd>
                  </div>
                  <div>
                    <dt>{t('import.col.size')}</dt>
                    <dd dir="ltr">{kilobytes(runDetail.byteSize)}</dd>
                  </div>
                </dl>

                {runDetail.counts !== null && (
                  <>
                    <h4 className="sub-title">{t('import.detail.counts')}</h4>
                    <div className="stats" style={{ marginBlockEnd: 12 }}>
                      {[
                        ['import.count.movements', runDetail.counts.validMovements],
                        ['import.detail.rejectedMovements', runDetail.counts.rejectedMovements],
                        ['import.count.batches', runDetail.counts.validBatches],
                        ['import.detail.rejectedBatches', runDetail.counts.rejectedBatches],
                        ['import.detail.items', runDetail.counts.items],
                        ['import.count.permits', runDetail.counts.permits],
                      ].map(([label, value]) => (
                        <div className="stat" key={String(label)}>
                          <span className="stat-label">{t(String(label))}</span>
                          <span className="stat-value">{value as number}</span>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {runDetail.checks.length > 0 && (
                  <>
                    <h4 className="sub-title">{t('import.detail.checks')}</h4>
                    <ul className="list-plain">
                      {runDetail.checks.map((check) => (
                        <li key={check.name}>
                          <div className="ci-main">
                            <span>
                              {arabic && check.titleAr !== undefined && check.titleAr !== null && check.titleAr !== ''
                                ? check.titleAr
                                : t(`import.checkCode.${check.name}`, { defaultValue: check.name })}
                            </span>
                            <Pill tone={check.passed ? 'ok' : 'bad'}>
                              {check.passed ? t('import.pass') : t('import.fail')}
                            </Pill>
                          </div>
                          {checkLine(check, arabic) !== null && <div className="ci-sub">{checkLine(check, arabic)}</div>}
                        </li>
                      ))}
                    </ul>
                  </>
                )}

                <h4 className="sub-title">{t('import.detail.rejected')}</h4>
                {runDetail.rejected.length === 0 ? (
                  <p className="muted">{t('import.detail.none')}</p>
                ) : (
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>{t('import.detail.kind')}</th>
                          <th>{t('import.detail.sheet')}</th>
                          <th className="num">{t('import.detail.row')}</th>
                          <th>{t('import.detail.reason')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {runDetail.rejected.map((row, index) => (
                          <tr key={`${row.sheet}-${row.rowNo}-${index}`} style={{ cursor: 'default' }}>
                            <td>{t(`import.detail.kindValue.${row.kind}`, { defaultValue: row.kind })}</td>
                            <td>{row.sheet}</td>
                            <td className="num" dir="ltr">{row.rowNo}</td>
                            <td>{(arabic ? (row.reasonAr ?? row.reason) : row.reason) ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <h4 className="sub-title">{t('import.detail.issues')}</h4>
                {runDetail.issues.length === 0 ? (
                  <p className="muted">{t('import.detail.none')}</p>
                ) : (
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>{t('import.detail.sheet')}</th>
                          <th className="num">{t('import.detail.row')}</th>
                          <th>{t('import.detail.message')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {runDetail.issues.map((row, index) => (
                          <tr key={`${row.sheet}-${row.rowNo}-${index}`} style={{ cursor: 'default' }}>
                            <td>{row.sheet}</td>
                            <td className="num" dir="ltr">{row.rowNo}</td>
                            <td>
                              <div>
                                {arabic
                                  ? t(`import.issue.${row.code}`, { defaultValue: row.code })
                                  : row.message}
                              </div>
                              <div className="inline-note" dir="ltr">{row.code}</div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
