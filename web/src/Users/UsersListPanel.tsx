/**
 * The accounts: one row each, with the role, the chambers, the state and the last
 * time the account was used.
 *
 * A row opens the account; the same two actions sit on the row and on the panel.
 */
import { useTranslation } from 'react-i18next'
import { Button, DataTable, ErrorState, Pager, Pill, Skeleton, formatDateTime } from '../ui'
import { DeskTable } from '../DeskTable'
import { lockedUntilLabel, seenAt, type Row } from './helpers'

export interface UsersListPanelProps {
  rows: Row[]
  total: number
  loading: boolean
  loadProblem: string | null
  selectedId: string | null
  page: number
  pageCount: number
  onPage: (page: number) => void
  onReload: () => void
  onPick: (id: string) => void
  onReset: (target: { id: string; username: string }) => void
  onDeactivate: (row: Row) => void
  onReactivate: (id: string) => void
}

export function UsersListPanel({
  rows,
  total,
  loading,
  loadProblem,
  selectedId,
  page,
  pageCount,
  onPage,
  onReload,
  onPick,
  onReset,
  onDeactivate,
  onReactivate,
}: UsersListPanelProps) {
  const { t } = useTranslation()
  return (
        <section className="panel">
          {loading && (
            <div className="panel-body">
              <Skeleton rows={3} />
            </div>
          )}
          {loadProblem !== null && (
            <div className="panel-body">
              <ErrorState title={t('users.error')} body={loadProblem} onRetry={() => onReload()} />
            </div>
          )}
          {!loading && loadProblem === null && rows.length === 0 && (
            <div className="panel-body">
              <div className="empty">
                <div className="empty-title">{t('users.empty')}</div>
                <p className="muted">{t('users.emptyHint')}</p>
              </div>
            </div>
          )}
          {rows.length > 0 && (
            <DeskTable screen="users"
              caption={t('users.title')}
              rows={rows}
              rowKey={(entry) => entry.row.id}
              selectedKey={selectedId}
              rowClassName={(entry) => (entry.row.isActive ? '' : 'row-inactive')}
              onRowClick={(entry) => onPick(entry.row.id)}
              columns={[
                {
                  key: 'user',
                  label: t('users.col.user'),
                  priority: 'primary',
                  render: ({ row }) => (
                    <>
                      <div className="strong nowrap">{row.fullName}</div>
                      <div className="inline-note" dir="ltr">
                        {row.username}
                      </div>
                    </>
                  ),
                },
                {
                  key: 'role',
                  label: t('users.col.role'),
                  priority: 'secondary',
                  render: ({ row }) => <span className={`pill-role role-${row.role}`}>{t(`shell.role.${row.role}`)}</span>,
                },
                {
                  key: 'chambers',
                  label: t('users.col.chambers'),
                  priority: 'secondary',
                  render: ({ row }) =>
                    row.warehouses.length === 0 ? (
                      <span className={row.role === 'storekeeper' ? 'chip chip-none' : 'chip chip-all'}>
                        {row.role === 'storekeeper' ? t('users.noChambers') : t('users.allChambers')}
                      </span>
                    ) : (
                      <span className="chips-inline">
                        {row.warehouses.map((chamber) => (
                          <span key={chamber.id} className="chip" dir="ltr">
                            {chamber.code}
                          </span>
                        ))}
                      </span>
                    ),
                },
                {
                  key: 'status',
                  label: t('users.col.status'),
                  priority: 'secondary',
                  // The badge column keeps the width of its longest word instead
                  // of squeezing the pill into a circle.
                  cellClassName: 'cell-status',
                  render: ({ row }) => (
                    <>
                      <Pill tone={row.isActive ? 'ok' : 'bad'}>{row.isActive ? t('users.active') : t('users.inactive')}</Pill>
                      {lockedUntilLabel(row.lockedUntil) !== null && (
                        <Pill tone="bad">{t('users.lockedUntil', { time: lockedUntilLabel(row.lockedUntil) })}</Pill>
                      )}
                    </>
                  ),
                },
                {
                  key: 'activity',
                  label: t('users.col.activity'),
                  priority: 'extra',
                  render: ({ activity }) =>
                    seenAt(activity) ? (
                      <span className="num setting-key" dir="ltr">
                        {formatDateTime(seenAt(activity)!)}
                      </span>
                    ) : (
                      <span className="inline-note">{t('users.never')}</span>
                    ),
                },
              ]}
              rowActions={({ row }) => (
                <div className="row-actions row-actions-flush">
                  <Button variant="ghost" size="sm" type="button" onClick={() => onPick(row.id)}>
                    {t('users.edit')}
                  </Button>
                  <Button variant="ghost" size="sm" type="button"
                    onClick={() => {
                      onPick(row.id)
                      onReset(row)
                    }}>
                    {t('users.reset')}
                  </Button>
                  {row.isActive ? (
                    <Button variant="danger" size="sm" type="button"
                      onClick={() => {
                        onPick(row.id)
                        onDeactivate({ row, activity: null })
                      }}>
                      {t('users.deactivate')}
                    </Button>
                  ) : (
                    <Button variant="primary" size="sm" type="button"
                      onClick={() => {
                        onPick(row.id)
                        onReactivate(row.id)
                      }}>
                      {t('users.reactivate')}
                    </Button>
                  )}
                </div>
              )}
            />
          )}

          {loadProblem === null && total > 0 && (
            <Pager
              state={t('users.pagerState', { page, pages: pageCount, total })}
              page={page}
              pageCount={pageCount}
              onPrev={() => {
                onPage(Math.max(1, page - 1))
                window.scrollTo({ top: 0 })
              }}
              onNext={() => {
                onPage(Math.min(pageCount, page + 1))
                window.scrollTo({ top: 0 })
              }}
            />
          )}
        </section>
  )
}
