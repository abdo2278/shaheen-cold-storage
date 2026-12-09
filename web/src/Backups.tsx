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
import { createBackup, downloadBackup, fetchBackups, type BackupRow } from './api'
import { ErrorState, PageHeader, Pill, Skeleton, formatDateTime, useAsync } from './ui'

function size(bytes: number | null): string {
  if (bytes === null) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function Backups() {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const load = useCallback(() => fetchBackups(), [])
  const list = useAsync(load)

  async function take() {
    setBusy(true)
    setProblem(null)
    try {
      await createBackup()
      await list.reload()
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  async function download(row: BackupRow) {
    setProblem(null)
    try {
      await downloadBackup(row.id, row.fileName ?? 'backup.sql.gz')
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    }
  }

  const rows = (list.data as BackupRow[] | null) ?? []

  return (
    <div className="page">
      <PageHeader title={t('backups.title')} sub={t('backups.sub')}>
        <button type="button" className="btn btn-primary" onClick={() => void take()} disabled={busy}>
          {busy ? t('backups.taking') : t('backups.take')}
        </button>
      </PageHeader>

      {problem !== null && <p className="form-problem">{problem}</p>}

      <section className="panel">
        <div className="panel-head">
          <span className="panel-title">{t('backups.nightly')}</span>
        </div>
        <div className="panel-body">
          <p className="hint">{t('backups.nightlyHint')}</p>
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
              <table className="data-table backups-table">
                <thead>
                  <tr>
                    <th>{t('backups.when')}</th>
                    <th>{t('backups.kind')}</th>
                    <th>{t('backups.size')}</th>
                    <th>{t('backups.state')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td dir="ltr">{formatDateTime(row.startedAt)}</td>
                      <td>{t(`backups.kindOf.${row.kind}`)}</td>
                      <td dir="ltr">{size(row.byteSize)}</td>
                      <td>
                        <Pill tone={row.status === 'done' ? 'ok' : row.status === 'failed' ? 'bad' : 'warn'}>
                          {t(`backups.statusOf.${row.status}`)}
                        </Pill>
                      </td>
                      <td>
                        {row.status === 'done' ? (
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void download(row)}>
                            {t('backups.download')}
                          </button>
                        ) : (
                          <span className="hint">{row.error ?? ''}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* The phone gets cards: a copy is a thing you check and fetch, and
                  a five-column table is not readable at 360. */}
              <ul className="list-plain backups-phone">
                {rows.map((row) => (
                  <li key={row.id}>
                    <div className="ci-main">
                      <span dir="ltr">{formatDateTime(row.startedAt)}</span>
                      <Pill tone={row.status === 'done' ? 'ok' : row.status === 'failed' ? 'bad' : 'warn'}>
                        {t(`backups.statusOf.${row.status}`)}
                      </Pill>
                    </div>
                    <div className="ci-sub">
                      <span>{t(`backups.kindOf.${row.kind}`)}</span>
                      <span dir="ltr">{size(row.byteSize)}</span>
                    </div>
                    {row.status === 'done' && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void download(row)}>
                        {t('backups.download')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </section>
    </div>
  )
}
