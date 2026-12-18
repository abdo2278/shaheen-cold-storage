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
  ApiError,
  commitImport,
  createUser,
  fetchUsers,
  fetchImportRuns,
  createImportChambers,
  previewImport,
  discardImportRun,
  undoImportRun,
  type ImportPreview,
  type ImportRunRow,
} from './api'
import { fetchImportRun, type ImportRunDetail } from './api-import-runs'
import { ConfirmDialog, EmptyState, ErrorState, PageHeader, Pager, Pill, Skeleton, formatDateTime, useAsync } from './ui'

function kilobytes(bytes: number): string {
  if (bytes <= 0) return '—'
  return `${Math.round(bytes / 1024)} KB`
}

/** A refusal in the reader's language: the server's code, never its raw body. */
function failureText(failure: unknown, t: (key: string, options?: Record<string, unknown>) => string): string {
  if (failure instanceof ApiError) {
    const known = t(`import.err.${failure.code}`, { ...failure.details, defaultValue: '' })
    return known === '' ? t('import.err.generic') : known
  }
  return failure instanceof Error ? failure.message : String(failure)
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
  /** The chosen file's name, shown in the screen's own language: the native
   *  input prints the browser's "Choose File" and "No file chosen" instead. */
  const [chosenFile, setChosenFile] = useState<string>('')
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  /** The rows the preview refused, with their sheet and row, so the owner can fix
   *  the workbook. Read from the run, not from the file again. */
  const [rejectedRows, setRejectedRows] = useState<ImportRunDetail['rejected']>([])
  /** Workbook storekeeper name -> user id. The commit refuses without it. */
  const [keeperMap, setKeeperMap] = useState<Record<string, string>>({})
  const [keeperUsers, setKeeperUsers] = useState<Array<{ id: string; username: string; fullName: string }>>([])
  /** A user created from this screen: its temporary password is shown once. */
  const [newKeeper, setNewKeeper] = useState<{ username: string; password: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [runsPage, setRunsPage] = useState(1)
  const RUNS_PAGE = 30
  const runs = useAsync(useCallback(() => fetchImportRuns({ page: runsPage }), [runsPage]))
  const runRows = runs.data?.rows ?? []
  const runTotal = runs.data?.total ?? 0
  const runsPageCount = Math.max(1, Math.ceil(runTotal / RUNS_PAGE))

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
      const result = await previewImport(file)
      setPreview(result)
      setRejectedRows([])
      setKeeperMap({})
      setNewKeeper(null)
      if (result.storekeepers.length > 0) await loadKeepers(result.storekeepers.map((keeper) => keeper.name))
      if (result.counts.rejectedMovements + result.counts.rejectedBatches > 0) {
        try {
          setRejectedRows((await fetchImportRun(result.runId)).rejected)
        } catch {
          /* the run detail is a convenience: without it the counts still show */
        }
      }
    } catch (failure) {
      setProblem(failureText(failure, t))
    } finally {
      setBusy(false)
    }
  }

  /**
   * The users a workbook name can be linked to, with the link made already for a
   * name that matches a user's full name: that user IS that storekeeper.
   */
  async function loadKeepers(names: string[]) {
    try {
      const result = await fetchUsers({ active: true })
      const rows = result.data.map((row) => ({ id: row.id, username: row.username, fullName: row.fullName }))
      setKeeperUsers(rows)
      const linked: Record<string, string> = {}
      for (const name of names) {
        const match = rows.find((row) => row.fullName.trim() === name.trim())
        if (match !== undefined) linked[name] = match.id
      }
      setKeeperMap(linked)
    } catch {
      setKeeperUsers([])
    }
  }

  /** A storekeeper from the file who has no user yet: one press, named as the file names him. */
  async function createKeeper(name: string) {
    setBusy(true)
    setProblem(null)
    try {
      const username = `keeper-${Math.random().toString(36).slice(2, 8)}`
      const made = await createUser({ username, fullName: name, role: 'storekeeper', warehouseIds: [] })
      setKeeperUsers((previous) => [...previous, { id: made.user.id, username: made.user.username, fullName: name }])
      setKeeperMap((previous) => ({ ...previous, [name]: made.user.id }))
      if (made.temporaryPassword !== undefined) setNewKeeper({ username: made.user.username, password: made.temporaryPassword })
    } catch (failure) {
      setProblem(failureText(failure, t))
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
      setProblem(failureText(failure, t))
    } finally {
      setBusy(false)
    }
  }

  async function commit(partial: boolean) {
    if (preview === null) return
    setBusy(true)
    setProblem(null)
    try {
      await commitImport(preview.token, partial, keeperMap)
      setNotice(t('import.committed'))
      setPreview(null)
      if (fileInput.current !== null) fileInput.current.value = ''
      setChosenFile('')
      runs.reload()
    } catch (failure) {
      setProblem(failureText(failure, t))
    } finally {
      setBusy(false)
    }
  }

  /**
   * تراجع and حذف both asked with `window.confirm`, which the browser draws and
   * which no screen can style or read out the way the rest of the app does. The
   * question is now the shared ConfirmDialog, and the work still starts only
   * when it is confirmed.
   */
  const [pending, setPending] = useState<{ kind: 'undo' | 'discard'; run: ImportRunRow } | null>(null)

  async function undo(run: ImportRunRow) {
    setBusy(true)
    setProblem(null)
    try {
      await undoImportRun(run.id)
      setNotice(t('import.undone'))
      runs.reload()
    } catch (failure) {
      setProblem(failureText(failure, t))
    } finally {
      setBusy(false)
    }
  }

  /**
   * حذف: removing an attempt that wrote nothing - the early uploads that came
   * back with errors and stayed in the list. A committed run is refused by the
   * server and keeps the تراجع action instead.
   */
  async function discard(run: ImportRunRow) {
    setBusy(true)
    setProblem(null)
    try {
      await discardImportRun(run.id)
      setNotice(t('import.deleted'))
      if (openRunId === run.id) setOpenRunId(null)
      runs.reload()
    } catch (failure) {
      setProblem(failureText(failure, t))
    } finally {
      setBusy(false)
    }
  }

  /** The refused rows as a file he can open in Excel, with the row numbers. */
  function downloadRejected() {
    const header = [t('import.detail.kind'), t('import.detail.sheet'), t('import.detail.row'), t('import.detail.reason')]
    const lines = rejectedRows.map((row) => [
      t(`import.detail.kindValue.${row.kind}`, { defaultValue: row.kind }),
      row.sheet,
      String(row.rowNo),
      (arabic ? (row.reasonAr ?? row.reason) : row.reason) ?? '',
    ])
    const csv = [header, ...lines]
      .map((cells) => cells.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\r\n')
    // A byte-order mark, so Excel opens the Arabic as Arabic and not as boxes.
    const url = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `rejected-${preview?.fileName ?? 'import'}.csv`
    link.click()
    URL.revokeObjectURL(url)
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
              <input
                ref={fileInput}
                type="file"
                accept=".xlsx"
                className="file-input-hidden"
                onChange={(event) => setChosenFile(event.target.files?.[0]?.name ?? '')}
              />
              <div className="file-pick">
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={busy || !canRun}
                  onClick={() => fileInput.current?.click()}
                >
                  {t('import.chooseFile')}
                </button>
                <span className="file-pick-name" dir="auto">
                  {chosenFile === '' ? t('import.noFile') : chosenFile}
                </span>
              </div>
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
              <ul className="list-plain stacked">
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
                  <ul className="list-plain stacked">
                    {preview.storekeepers.map((keeper) => (
                      <li key={keeper.name}>
                        <div className="ci-main">
                          <span>{keeper.name}</span>
                          <span className="num">{t('import.keeper.rows', { n: keeper.rows })}</span>
                        </div>
                        <div className="keeper-link">
                          <select
                            aria-label={t('import.keeper.link')}
                            value={keeperMap[keeper.name] ?? ''}
                            onChange={(event) =>
                              setKeeperMap((previous) => ({ ...previous, [keeper.name]: event.target.value }))
                            }
                          >
                            <option value="">{t('import.keeper.pick')}</option>
                            {keeperUsers.map((user) => (
                              <option key={user.id} value={user.id}>
                                {user.fullName} · {user.username}
                              </option>
                            ))}
                          </select>
                          {keeperMap[keeper.name] === undefined && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              disabled={busy}
                              onClick={() => void createKeeper(keeper.name)}
                            >
                              {t('import.keeper.create')}
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                  {newKeeper !== null && (
                    <p className="muted">
                      {t('import.keeper.created', { username: newKeeper.username, password: newKeeper.password })}
                    </p>
                  )}
                  {preview.storekeepers.some((keeper) => keeperMap[keeper.name] === undefined) && (
                    <p className="muted">{t('import.keeper.blocked')}</p>
                  )}
                </>
              )}

              {rejectedRows.length > 0 && (
                <>
                  <h4 className="sub-title">{t('import.rejected.title', { n: rejectedRows.length })}</h4>
                  <p className="muted">{t('import.rejected.help')}</p>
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
                        {rejectedRows.slice(0, 50).map((row, index) => (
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
                  <div className="row-actions">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={downloadRejected}>
                      {t('import.rejected.download')}
                    </button>
                  </div>
                </>
              )}

              <div className="row-actions">
                {preview.counts.rejectedMovements + preview.counts.rejectedBatches > 0 ? (
                  <>
                    <p className="muted">{t('import.partial.note', { n: preview.counts.rejectedMovements + preview.counts.rejectedBatches })}</p>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busy || preview.storekeepers.some((keeper) => keeperMap[keeper.name] === undefined)}
                      onClick={() => void commit(true)}
                    >
                      {t('import.partial.commit', {
                        vm: preview.counts.validMovements,
                        vb: preview.counts.validBatches,
                        rejected: preview.counts.rejectedMovements + preview.counts.rejectedBatches,
                      })}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy || preview.storekeepers.some((keeper) => keeperMap[keeper.name] === undefined)}
                    onClick={() => void commit(false)}
                  >
                    {t('import.commit')}
                  </button>
                )}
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
        {!runs.loading && !runs.error && runRows.length === 0 && (
          <div className="panel-body">
            <EmptyState title={t('import.runsEmpty')} />
          </div>
        )}
        {!runs.loading && !runs.error && runRows.length > 0 && (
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
                {runRows.map((run) => (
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
                            setPending({ kind: 'undo', run })
                          }}
                        >
                          {t('import.undo')}
                        </button>
                      )}
                      {run.status !== 'committed' && run.status !== 'undone' && canRun && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={busy}
                          onClick={(event) => {
                            event.stopPropagation()
                            setPending({ kind: 'discard', run })
                          }}
                        >
                          {t('import.delete')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!runs.loading && !runs.error && runRows.length > 0 && (
          <ul className="list-plain import-phone">
            {runRows.map((run) => (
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
                    <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setPending({ kind: 'undo', run })}>
                      {t('import.undo')}
                    </button>
                  )}
                  {run.status !== 'committed' && run.status !== 'undone' && canRun && (
                    <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setPending({ kind: 'discard', run })}>
                      {t('import.delete')}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        {!runs.loading && !runs.error && runTotal > 0 && (
          <Pager
            state={t('import.pagerState', { page: runsPage, pages: runsPageCount, total: runTotal })}
            page={runsPage}
            pageCount={runsPageCount}
            onPrev={() => {
              setRunsPage((value) => Math.max(1, value - 1))
              window.scrollTo({ top: 0 })
            }}
            onNext={() => {
              setRunsPage((value) => Math.min(runsPageCount, value + 1))
              window.scrollTo({ top: 0 })
            }}
          />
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
                    <ul className="list-plain stacked">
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

      <ConfirmDialog
        open={pending !== null}
        danger
        title={pending?.kind === 'undo' ? t('import.undo') : t('import.deleteLabel')}
        body={
          pending === null
            ? undefined
            : pending.kind === 'undo'
              ? t('import.undoConfirm', { file: pending.run.fileName })
              : t('import.deleteConfirm', { file: pending.run.fileName })
        }
        confirmLabel={pending?.kind === 'undo' ? t('import.undo') : t('import.deleteLabel')}
        busy={busy}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          const ask = pending
          if (ask === null) return
          setPending(null)
          if (ask.kind === 'undo') void undo(ask.run)
          else void discard(ask.run)
        }}
      />
    </div>
  )
}
