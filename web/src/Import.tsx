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
  previewImport,
  undoImportRun,
  type ImportPreview,
  type ImportRunRow,
} from './api'
import { EmptyState, ErrorState, PageHeader, Pill, Skeleton, formatDateTime, useAsync } from './ui'

function kilobytes(bytes: number): string {
  if (bytes <= 0) return '—'
  return `${Math.round(bytes / 1024)} KB`
}

export function Import({ canRun = false }: { canRun?: boolean }) {
  const { t } = useTranslation()
  const fileInput = useRef<HTMLInputElement | null>(null)
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const runs = useAsync(useCallback(() => fetchImportRuns(), []))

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
                      <span>{t(`import.check.${check.name}`, { defaultValue: check.name })}</span>
                      <Pill tone={check.passed ? 'ok' : 'bad'}>
                        {check.passed ? t('import.pass') : t('import.fail')}
                      </Pill>
                    </div>
                    {check.detail !== undefined && (
                      <div className="ci-sub">
                        <span>{check.detail}</span>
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
          <div className="table-scroll">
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
                  <tr key={run.id} style={{ cursor: 'default' }}>
                    <td>{run.fileName}</td>
                    <td dir="ltr">{formatDateTime(run.createdAt)}</td>
                    <td dir="ltr">{kilobytes(run.byteSize)}</td>
                    <td>
                      <Pill tone={run.status === 'committed' ? 'ok' : run.status === 'undone' ? 'bad' : 'neutral'}>
                        {t(`import.status.${run.status}`, { defaultValue: run.status })}
                      </Pill>
                    </td>
                    <td>
                      {run.status === 'committed' && canRun && (
                        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void undo(run)}>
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
      </section>
    </div>
  )
}
