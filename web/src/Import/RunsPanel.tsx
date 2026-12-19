/**
 * سجل الاستيراد: the files that came in, what one of them did, and the two ways to
 * take a run back (undo what it wrote, or discard an attempt that wrote nothing).
 *
 * A rejected row can be traced to its sheet and row number here, without opening
 * the workbook again.
 */
import { useTranslation } from 'react-i18next'
import type { ImportRunRow } from '../api'
import type { ImportRunDetail } from '../api-import-runs'
import { Button, DataTable, EmptyState, ErrorState, Pager, Pill, Skeleton, formatDateTime } from '../ui'
import { checkLine, kilobytes } from './helpers'
import type { ImportState } from './useImport'

export function RunsPanel({ s }: { s: ImportState }) {
  const { t } = useTranslation()
  const {
    arabic,
    busy,
    runsPage,
    setRunsPage,
    runs,
    runRows,
    runTotal,
    runsPageCount,
    openRunId,
    runDetail,
    runProblem,
    runLoading,
    openRun,
    setPending,
    undo,
    discard,
    canRun,
    problem,
  } = s

  return (
      <section className="panel panel-spaced">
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
        {/* A refusal used to be written into the panel at the top of the screen,
            where he never looked after pressing تراجع: it now says so here, next
            to the row that refused. */}
        {problem !== null && (
          <div className="panel-body">
            <p className="form-error">{problem}</p>
          </div>
        )}
        {!runs.loading && !runs.error && runRows.length > 0 && (
          <DataTable
            caption={t('import.runs')}
            rows={runRows}
            rowKey={(run: ImportRunRow) => run.id}
            selectedKey={openRunId}
            onRowClick={(run: ImportRunRow) => void openRun(run.id)}
            columns={[
              {
                key: 'file',
                label: t('import.col.file'),
                priority: 'primary',
                render: (run: ImportRunRow) => run.fileName,
              },
              {
                key: 'when',
                label: t('import.col.when'),
                priority: 'secondary',
                render: (run: ImportRunRow) => <span dir="ltr">{formatDateTime(run.createdAt)}</span>,
              },
              {
                key: 'size',
                label: t('import.col.size'),
                priority: 'secondary',
                render: (run: ImportRunRow) => <span dir="ltr">{kilobytes(run.byteSize)}</span>,
              },
              {
                key: 'status',
                label: t('import.col.status'),
                priority: 'secondary',
                render: (run: ImportRunRow) => (
                  <Pill tone={run.status === 'committed' ? 'ok' : run.status === 'undone' ? 'bad' : 'neutral'}>
                    {t(`import.status.${run.status}`, { defaultValue: run.status })}
                  </Pill>
                ),
              },
            ]}
            rowActions={(run: ImportRunRow) => (
              <div className="row-actions row-actions-flush">
                <Button variant="ghost" size="sm" type="button" onClick={() => void openRun(run.id)}>
                  {openRunId === run.id ? t('import.detail.close') : t('import.detail.open')}
                </Button>
                {run.status === 'committed' && canRun && (
                  <Button variant="ghost" size="sm" type="button"
                    disabled={busy}
                    onClick={() => setPending({ kind: 'undo', run })}>
                    {t('import.undo')}
                  </Button>
                )}
                {run.status !== 'committed' && canRun && (
                  <Button variant="ghost" size="sm" type="button"
                    disabled={busy}
                    onClick={() => setPending({ kind: 'discard', run })}>
                    {t('import.delete')}
                  </Button>
                )}
              </div>
            )}
          />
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
          <div className="panel-body panel-body-divided">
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
                    <div className="stats stats-spaced">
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
                      {runDetail.checks.map((check: { name: string; passed: boolean; titleAr?: string | null; detail?: string | null }) => (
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
                                    <DataTable
                    caption={t('import.detail.rejected')}
                    rows={runDetail.rejected}
                    rowKey={(row, index) => `${row.sheet}-${row.rowNo}-${index}`}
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
                )}

                <h4 className="sub-title">{t('import.detail.issues')}</h4>
                {runDetail.issues.length === 0 ? (
                  <p className="muted">{t('import.detail.none')}</p>
                ) : (
                                    <DataTable
                    caption={t('import.detail.issues')}
                    rows={runDetail.issues}
                    rowKey={(row, index) => `${row.sheet}-${row.rowNo}-${index}`}
                    rowClassName={() => 'row-static'}
                    columns={[
                      {
                        key: 'sheet',
                        label: t('import.detail.sheet'),
                        priority: 'primary',
                        render: (row: ImportRunDetail['issues'][number]) => row.sheet,
                      },
                      {
                        key: 'row',
                        label: t('import.detail.row'),
                        priority: 'secondary',
                        numeric: true,
                        render: (row: ImportRunDetail['issues'][number]) => row.rowNo,
                      },
                      {
                        key: 'message',
                        label: t('import.detail.message'),
                        priority: 'secondary',
                        render: (row: ImportRunDetail['issues'][number]) => (
                          <>
                            <div>{t(`import.issue.${row.code}`, { defaultValue: row.code })}</div>
                            <div className="inline-note" dir="ltr">
                              {row.code}
                            </div>
                          </>
                        ),
                      },
                    ]}
                  />
                )}
              </>
            )}
          </div>
        )}
      </section>
  )
}
