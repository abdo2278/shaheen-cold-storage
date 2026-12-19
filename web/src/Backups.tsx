/**
 * النسخ الاحتياطي: a copy of the database, now and every night.
 *
 * The screen is one button and one list. The button takes a copy and shows it
 * landing; the list is the register, so "did last night's copy happen?" is
 * answered on the screen rather than by opening a folder on the machine.
 *
 * A copy that is still being written says so; one that failed says why, in the
 * row, instead of leaving a gap the owner has to interpret.
 */
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  createBackup,
  downloadBackup,
  runBackupCheck,
  fetchBackupStatus,
  fetchBackups,
  type BackupRow,
  type BackupStatus,
} from './api'
import { ApiError, errorText } from './api'
import { Copy, RotateCcw } from 'lucide-react'
import { Dialog, ErrorState, PageHeader, Pill, Skeleton, formatDateTime, useToast } from './ui'
import { Button, DataTable } from './ui'
import { errorTextFor } from './error-messages'
import { useQuery, afterWrite } from './query'
import { KEYS, keysFor } from './query-keys'

/**
 * What a stored failure says on the screen.
 *
 * A backup row keeps the machine's English sentence for the log, and the code of
 * the failure beside it. The screen speaks from the code; a row written before
 * the code was kept shows the generic line rather than an English sentence in
 * the middle of an Arabic table (owner, 2026-12-12).
 */
function storedFailure(code: string | null, t: (key: string) => string): string {
  if (code !== null && code !== '') return errorText(code, '')
  return t('backups.failureUnrecorded')
}

function size(bytes: number | null): string {
  if (bytes === null) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

function formatHour(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`
}

export function Backups() {
  const { t } = useTranslation()
  const { show } = useToast()
  const [busy, setBusy] = useState(false)
  const [drilling, setDrilling] = useState(false)
  const [drillingId, setDrillingId] = useState<string | null>(null)
  const [restoreRow, setRestoreRow] = useState<BackupRow | null>(null)
  const [drillResult, setDrillResult] = useState<{
    passed: boolean
    code: string | null
    detail: string
    tables: number | null
    rows: number | null
    mismatched: string[]
  } | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  // A missing pg_dump is not a failure to read: it is a machine that has to be
  // told where the program is, and that instruction belongs on the page.
  const [missingTool, setMissingTool] = useState<{ tool: string; tried: string } | null>(null)
  const load = useCallback(() => fetchBackups(), [])
  const list = useQuery(KEYS.backups, load)
  const statusLoad = useCallback(() => fetchBackupStatus(), [])
  const status = useQuery(KEYS.backupStatus, statusLoad)

  async function take() {
    setBusy(true)
    setProblem(null)
    setMissingTool(null)
    try {
      await createBackup()
      await list.reload()
      await status.reload()
      show(t('backups.taken'))
      afterWrite('backup.run', keysFor('backup.run'))
    } catch (error) {
      if (error instanceof ApiError && error.code === 'TOOL_MISSING') {
        setMissingTool({
          tool: String(error.details.tool ?? 'pg_dump'),
          tried: String(error.details.tried ?? ''),
        })
        return
      }
      setProblem(errorTextFor(error))
    } finally {
      setBusy(false)
    }
  }

  /**
   * Prove the newest copy restores. The server does the work: a scratch database
   * of its own, every table compared, then the scratch database dropped. Nothing
   * here can touch the live database, and the button is refused while a copy is
   * being written.
   */
  async function drillNow(backupId?: string) {
    setProblem(null)
    setDrilling(true)
    setDrillingId(backupId ?? null)
    setDrillResult(null)
    try {
      const outcome = await runBackupCheck(backupId)
      setDrillResult({
        passed: outcome.passed,
        code: outcome.code ?? null,
        // The server's `detail` is English prose for the log and the register.
        // What the screen says is built from the numbers and from the code.
        detail: outcome.scratchDropped ? '' : t('backups.drillKept'),
        tables: outcome.check.tablesCompared ?? null,
        rows: outcome.check.rowsCompared ?? null,
        mismatched: outcome.check.mismatchedTables ?? [],
      })
      status.reload()
      list.reload()
    } catch (error) {
      // The three ways a drill cannot run, in words he can act on.
      const code = error instanceof ApiError ? error.code : ''
      if (code === 'NO_BACKUP') setProblem(t('backups.drillNoCopy'))
      else if (code === 'BACKUP_RUNNING') setProblem(t('backups.drillBusy'))
      else if (code === 'TOOL_MISSING') setProblem(t('backups.drillNoTool'))
      else setProblem(errorTextFor(error))
    } finally {
      setDrilling(false)
      setDrillingId(null)
    }
  }

  async function copyCommand(command: string) {
    try {
      await navigator.clipboard.writeText(command)
      show(t('common.copied'))
    } catch {
      setProblem(t('backups.copyFailed'))
    }
  }

  async function download(row: BackupRow) {
    setProblem(null)
    try {
      await downloadBackup(row.id, row.fileName ?? 'backup.sql.gz')
    } catch (error) {
      setProblem(errorTextFor(error))
    }
  }

  const rows = (list.data as BackupRow[] | null) ?? []

  return (
    <div className="page">
      <PageHeader title={t('backups.title')} sub={t('backups.sub')}>
        <Button variant="primary" type="button" onClick={() => void take()} disabled={busy || drilling}>
          {busy ? t('backups.taking') : t('backups.take')}
        </Button>
        <Button type="button" onClick={() => void drillNow()} disabled={busy || drilling}>
          {drilling ? t('backups.drilling') : t('backups.drill')}
        </Button>
      </PageHeader>

      {problem !== null && <p className="form-problem">{problem}</p>}

      {(missingTool !== null || status.data?.config?.toolFound === false) && (
        <section className="panel" role="alert">
          <div className="panel-head">
            <span className="panel-title">{t('backups.toolMissing.title')}</span>
          </div>
          <div className="panel-body">
            <p className="prose">
              {t('backups.toolMissing.body', { tool: missingTool?.tool ?? 'pg_dump' })}
            </p>
            <ol className="prose-list">
              <li>{t('backups.toolMissing.stepOpen')}</li>
              <li>{t('backups.toolMissing.stepAdd')}</li>
              <li>{t('backups.toolMissing.stepRestart')}</li>
            </ol>
            <p className="prose code-block" dir="ltr">
              PG_DUMP_PATH=C:\Program Files\PostgreSQL\17\bin\pg_dump.exe
            </p>
            <p className="inline-note flush">{t('backups.toolMissing.example')}</p>
            {(missingTool?.tried ?? status.data?.config?.toolPath ?? '') !== '' && (
              <p className="inline-note note-tight">
                {t('backups.toolMissing.tried')}:{' '}
                <span dir="ltr">{missingTool?.tried ?? status.data?.config?.toolPath}</span>
              </p>
            )}
          </div>
        </section>
      )}

      <section className="panel">
        <div className="panel-head">
          <span className="panel-title">{t('backups.health')}</span>
        </div>
        <div className="panel-body">
          {status.data === null && <p className="hint">{t('backups.healthNeedsServer')}</p>}
          {status.data !== null && <BackupHealth status={status.data} />}
          {drillResult !== null && (
            <p className={drillResult.passed ? 'inline-note' : 'form-problem'} role="status">
              {drillResult.passed ? t('backups.drillPassed') : t('backups.drillFailed')}
              {/* An error the server named speaks the screen's language; the
                  English sentence stays in the log. A comparison result has no
                  code, so it is said in words and numbers instead of printed. */}
              {drillResult.code !== null ? (
                <> · {errorText(drillResult.code, t('errors.RESTORE_CHECK_FAILED'))}</>
              ) : (
                <>
                  {drillResult.tables !== null && (
                    <> · {t('backups.checkCounts', { tables: drillResult.tables, rows: drillResult.rows ?? 0 })}</>
                  )}
                  {drillResult.mismatched.length > 0 && (
                    <> · {t('backups.checkTables', { tables: drillResult.mismatched.join(', ') })}</>
                  )}
                </>
              )}
              {drillResult.detail !== '' && <> · {drillResult.detail}</>}
            </p>
          )}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <span className="panel-title">{t('backups.nightly')}</span>
        </div>
        <div className="panel-body">
          <p className="hint">
            {status.data?.config !== undefined
              ? t('backups.nightlyAt', { hour: formatHour(status.data.config.nightlyHour) })
              : t('backups.nightlyHint')}
          </p>
          {status.data?.config !== undefined && (
            <p className="inline-note note-tight">
              {t('backups.folder')}: <span dir="ltr">{status.data.config.backupDir}</span>
            </p>
          )}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <span className="panel-title">{t('backups.list')}</span>
        </div>
        <div className="panel-body">
          {list.loading && <Skeleton rows={4} />}
          {list.error !== null && <ErrorState title={t('backups.failed')} body={list.error} onRetry={list.reload} />}
          {!list.loading && list.error === null && rows.length === 0 && (
            <p className="hint">{t('backups.empty')}</p>
          )}
          {rows.length > 0 && (
            <>
              <DataTable
                caption={t('backups.list')}
                rows={rows}
                rowKey={(row) => row.id}
                columns={[
                  {
                    key: 'when',
                    label: t('backups.when'),
                    priority: 'primary',
                    render: (row) => <span dir="ltr">{formatDateTime(row.startedAt)}</span>,
                  },
                  {
                    key: 'kind',
                    label: t('backups.kind'),
                    priority: 'secondary',
                    render: (row) => t(`backups.kindOf.${row.kind}`),
                  },
                  {
                    key: 'size',
                    label: t('backups.size'),
                    priority: 'secondary',
                    numeric: true,
                    render: (row) => <span dir="ltr">{size(row.byteSize)}</span>,
                  },
                  {
                    key: 'state',
                    label: t('backups.state'),
                    priority: 'secondary',
                    cellClassName: 'cell-status',
                    render: (row) => (
                      <Pill tone={row.status === 'done' ? 'ok' : row.status === 'failed' ? 'bad' : 'warn'}>
                        {t(`backups.statusOf.${row.status}`)}
                      </Pill>
                    ),
                  },
                  {
                    key: 'why',
                    label: t('backups.reason'),
                    priority: 'extra',
                    render: (row) =>
                      row.status === 'done' ? null : (
                        <span className="hint">{row.error ? storedFailure(row.errorCode, t) : ''}</span>
                      ),
                  },
                ]}
                rowActions={(row) =>
                  row.status === 'done' ? (
                    <div className="row-actions">
                      <Button variant="ghost" size="sm" onClick={() => void download(row)}>
                        {t('backups.download')}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busy || drilling}
                        onClick={() => void drillNow(row.id)}
                      >
                        {drillingId === row.id ? t('backups.drilling') : t('backups.testOne')}
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setRestoreRow(row)}>
                        <RotateCcw size={14} aria-hidden="true" />
                        {t('backups.restoreBtn')}
                      </Button>
                    </div>
                  ) : null
                }
              />
            </>
          )}
        </div>
      </section>

      <Dialog
        open={restoreRow !== null}
        title={t('backups.restore.title')}
        onClose={() => setRestoreRow(null)}
        actions={
          <Button variant="primary" type="button" onClick={() => setRestoreRow(null)}>
            {t('common.close')}
          </Button>
        }
      >
        {restoreRow !== null && (() => {
          const testCmd = `npm run backup:restore -- --db shaheen_restored --id ${restoreRow.id}`
          const liveCmd = `npm run backup:restore -- --db shaheen --replace --live --id ${restoreRow.id}`
          return (
            <div className="backup-restore-guide">
              <p className="prose">{t('backups.restore.lead')}</p>
              {restoreRow.fileName !== null && (
                <p className="inline-note">
                  {t('backups.restore.file')}: <span dir="ltr">{restoreRow.fileName}</span>
                </p>
              )}
              <div className="backup-cmd-box">
                <div className="row-between">
                  <strong>{t('backups.restore.safeStep')}</strong>
                  <Button variant="ghost" size="sm" type="button" onClick={() => void copyCommand(testCmd)}>
                    <Copy size={14} aria-hidden="true" />
                    {t('common.copy')}
                  </Button>
                </div>
                <p className="prose code-block" dir="ltr">{testCmd}</p>
              </div>
              <div className="backup-cmd-box">
                <div className="row-between">
                  <strong>{t('backups.restore.liveStep')}</strong>
                  <Button variant="ghost" size="sm" type="button" onClick={() => void copyCommand(liveCmd)}>
                    <Copy size={14} aria-hidden="true" />
                    {t('common.copy')}
                  </Button>
                </div>
                <p className="inline-note">{t('backups.restore.liveWarn')}</p>
                <p className="prose code-block" dir="ltr">{liveCmd}</p>
              </div>
            </div>
          )
        })()}
      </Dialog>
    </div>
  )
}

/**
 * How the copies are doing, in three lines: the last one and how old it is, the
 * second location, and the last restore drill. The warnings come from the server
 * as short tokens, so the wording lives here in both languages.
 */
export function BackupHealth({ status }: { status: BackupStatus }) {
  const { t } = useTranslation()

  const age = (hours: number | null): string =>
    hours === null ? t('backups.never') : t('backups.hours', { count: hours })

  const copyLine =
    status.copy.state === 'not_configured'
      ? t('backups.copyOff')
      : status.copy.state === 'ok'
        ? status.copy.sameDevice === true
          ? t('backups.copySameDisk')
          : t('backups.copyOk')
        : t('backups.copyProblem')

  const check = status.check

  return (
    <ul className="list-plain backups-health">
      <li>
        <div className="ci-main">
          <span>{t('backups.lastCopy')}</span>
          <Pill tone={status.state === 'ok' ? 'ok' : status.state === 'failing' ? 'bad' : 'warn'}>
            {age(status.ageHours)}
          </Pill>
        </div>
        {status.lastDoneAt !== null && (
          <div className="ci-sub">
            <span dir="ltr">{formatDateTime(status.lastDoneAt)}</span>
          </div>
        )}
        {status.lastError !== null && (
          <div className="ci-sub">
            {/* The row keeps the machine's English sentence for the log; the
                screen says the failure in the language it is written in. */}
            <span>
              {t('backups.lastFailed', {
                why: storedFailure(status.lastError.code, t),
              })}
            </span>
          </div>
        )}
      </li>

      <li>
        <div className="ci-main">
          <span>{t('backups.secondCopy')}</span>
          <Pill
            tone={
              status.copy.state === 'ok' && status.copy.sameDevice !== true
                ? 'ok'
                : status.copy.state === 'failed' || status.copy.state === 'missing'
                  ? 'warn'
                  : 'neutral'
            }
          >
            {copyLine}
          </Pill>
        </div>
        {status.copy.path !== null && (
          <div className="ci-sub">
            <span dir="ltr">{status.copy.path}</span>
          </div>
        )}
      </li>

      {status.config !== undefined && (
        <li>
          <div className="ci-main">
            <span>{t('backups.toolStatus')}</span>
            <Pill tone={status.config.toolFound ? 'ok' : 'bad'}>
              {status.config.toolFound ? t('backups.toolReady') : t('backups.toolNotFound')}
            </Pill>
          </div>
          <div className="ci-sub">
            <span dir="ltr">{status.config.toolPath}</span>
          </div>
        </li>
      )}

      {status.diskFreeBytes !== null && (
        <li>
          <div className="ci-main">
            <span>{t('backups.diskFree')}</span>
            <Pill tone={status.warnings.includes('disk_low') ? 'bad' : 'ok'}>
              <span dir="ltr">{size(status.diskFreeBytes)}</span>
            </Pill>
          </div>
        </li>
      )}

      <li>
        <div className="ci-main">
          <span>{t('backups.lastCheck')}</span>
          <Pill tone={check === null ? 'warn' : check.status === 'passed' ? 'ok' : 'bad'}>
            {check === null
              ? t('backups.checkNever')
              : check.status === 'passed'
                ? t('backups.checkPassed')
                : t('backups.checkFailed')}
          </Pill>
        </div>
        {check !== null && (
          <>
            <div className="ci-sub">
              <span dir="ltr">{formatDateTime(check.startedAt)}</span>
              {check.tablesCompared !== null && (
                <span>{t('backups.checkCounts', { tables: check.tablesCompared, rows: check.rowsCompared ?? 0 })}</span>
              )}
            </div>
            {check.mismatchedTables.length > 0 && (
              <div className="ci-sub">
                <span>{t('backups.checkTables', { tables: check.mismatchedTables.join(', ') })}</span>
              </div>
            )}
          </>
        )}
      </li>
    </ul>
  )
}
