/**
 * The preview: what the file holds, what it refuses and why, the chambers it does
 * not recognise, the storekeepers to link, and the one button that writes.
 *
 * Nothing here has written anything yet: the preview is the file read and cleaned,
 * and the commit is the only write.
 */
import { useTranslation } from 'react-i18next'
import type { ImportCheck, ImportIssue } from '../api'
import type { ImportRunDetail } from '../api-import-runs'
import { Button, DataTable, Pill } from '../ui'
import { checkLine } from './helpers'
import type { ImportState } from './useImport'

export function PreviewPanel({ s }: { s: ImportState }) {
  const { t } = useTranslation()
  const {
    arabic,
    fileInput,
    chosenFile,
    setChosenFile,
    preview,
    setPreview,
    rejectedRows,
    keeperMap,
    setKeeperMap,
    keeperUsers,
    newKeeper,
    busy,
    problem,
    readFile,
    createKeeper,
    addChambers,
    commit,
    downloadRejected,
    canRun,
  } = s

  return (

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
                <Button variant="ghost" type="button"
                  disabled={busy || !canRun}
                  onClick={() => fileInput.current?.click()}>
                  {t('import.chooseFile')}
                </Button>
                <span className="file-pick-name" dir="auto">
                  {chosenFile === '' ? t('import.noFile') : chosenFile}
                </span>
              </div>
            </label>
            <Button variant="primary" type="button" disabled={busy || !canRun} onClick={() => void readFile()}>
              {busy ? t('import.reading') : t('import.read')}
            </Button>
          </div>
          {problem !== null && <p className="form-error">{problem}</p>}

          {preview !== null && (
            <>
              <h4 className="sub-title">{t('import.summary')}</h4>
              <div className="stats stats-spaced">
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
                        {preview.chambers.missing.map((chamber: { name: string; rows: number }) => (
                          <li key={chamber.name}>
                            <div className="ci-main">
                              <span>{chamber.name}</span>
                              <span className="num">{t('import.chambers.rows', { count: chamber.rows })}</span>
                            </div>
                          </li>
                        ))}
                      </ul>
                      <Button variant="primary" type="button" disabled={busy} onClick={() => void addChambers()}>
                        {t('import.chambers.addAll', { count: preview.chambers.missing.length })}
                      </Button>
                    </>
                  )}
                  {preview.chambers.nearMisses.length > 0 && (
                    <>
                      <h4 className="sub-title">{t('import.chambers.nearTitle')}</h4>
                      <p className="muted">{t('import.chambers.nearHint')}</p>
                      <ul className="list-plain stacked">
                        {preview.chambers.nearMisses.map((chamber: { name: string; rows: number; existingName: string; existingCode: string }) => (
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
                    {preview.issues.map((issue: ImportIssue) => (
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
                {preview.checks.map((check: ImportCheck) => (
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
                    {preview.storekeepers.map((keeper: { name: string; rows: number }) => (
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
                            <Button variant="ghost" size="sm" type="button"
                              disabled={busy}
                              onClick={() => void createKeeper(keeper.name)}>
                              {t('import.keeper.create')}
                            </Button>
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
                  {preview.storekeepers.some((keeper: { name: string }) => keeperMap[keeper.name] === undefined) && (
                    <p className="muted">{t('import.keeper.blocked')}</p>
                  )}
                </>
              )}

              {rejectedRows.length > 0 && (
                <>
                  <h4 className="sub-title">{t('import.rejected.title', { n: rejectedRows.length })}</h4>
                  <p className="muted">{t('import.rejected.help')}</p>
                                    <DataTable
                    caption={t('import.rejected.title', { n: rejectedRows.length })}
                    rows={rejectedRows.slice(0, 50)}
                    rowKey={(row: ImportRunDetail['rejected'][number], index: number) => `${row.sheet}-${row.rowNo}-${index}`}
                    rowClassName={() => 'row-static'}
                    columns={[
                      {
                        key: 'kind',
                        label: t('import.detail.kind'),
                        priority: 'primary',
                        render: (row) => t(`import.detail.kindValue.${row.kind}`, { defaultValue: row.kind }),
                      },
                      {
                        key: 'sheet',
                        label: t('import.detail.sheet'),
                        priority: 'secondary',
                        render: (row: ImportRunDetail['rejected'][number]) => row.sheet,
                      },
                      {
                        key: 'row',
                        label: t('import.detail.row'),
                        priority: 'secondary',
                        numeric: true,
                        render: (row: ImportRunDetail['rejected'][number]) => row.rowNo,
                      },
                      {
                        key: 'reason',
                        label: t('import.detail.reason'),
                        priority: 'extra',
                        render: (row: ImportRunDetail['rejected'][number]) => (arabic ? (row.reasonAr ?? row.reason) : row.reason) ?? '—',
                      },
                    ]}
                  />
                  <div className="row-actions">
                    <Button variant="ghost" size="sm" type="button" onClick={downloadRejected}>
                      {t('import.rejected.download')}
                    </Button>
                  </div>
                </>
              )}

              <div className="row-actions">
                {preview.counts.rejectedMovements + preview.counts.rejectedBatches > 0 ? (
                  <>
                    <p className="muted">{t('import.partial.note', { n: preview.counts.rejectedMovements + preview.counts.rejectedBatches })}</p>
                    <Button variant="primary" type="button"
                      disabled={busy || preview.storekeepers.some((keeper: { name: string }) => keeperMap[keeper.name] === undefined)}
                      onClick={() => void commit(true)}>
                      {t('import.partial.commit', {
                        vm: preview.counts.validMovements,
                        vb: preview.counts.validBatches,
                        rejected: preview.counts.rejectedMovements + preview.counts.rejectedBatches,
                      })}
                    </Button>
                  </>
                ) : (
                  <Button variant="primary" type="button"
                    disabled={busy || preview.storekeepers.some((keeper: { name: string }) => keeperMap[keeper.name] === undefined)}
                    onClick={() => void commit(false)}>
                    {t('import.commit')}
                  </Button>
                )}
                <Button variant="ghost" type="button" onClick={() => setPreview(null)}>
                  {t('common.cancel')}
                </Button>
              </div>
            </>
          )}
        </div>
      </section>
  )
}
