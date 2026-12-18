/**
 * Users and permissions, wired to the endpoints that already exist:
 * GET /users, POST /users, PATCH /users/:id, POST /users/:id/reset-password,
 * POST /users/:id/deactivate, POST /users/:id/reactivate, GET /users/:id/activity.
 *
 * Two rules shaped this screen.
 *
 * Permissions are a fixed matrix in src/lib/capabilities.ts, not per-user
 * switches, so the screen shows the matrix as a statement of fact and offers no
 * checkboxes for it. What can be changed about a person is their role, their
 * chambers (a storekeeper's only) and whether the account is active.
 *
 * The list has no last-activity column in the API, so the screen asks each row's
 * activity endpoint once. With a handful of accounts that is a handful of small
 * requests; if the account list grows, this becomes one server-side join and the
 * screen does not change shape.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useUnsavedGuard } from './history-guards'
import {
  Forbidden,
  createUser,
  deactivateUser,
  fetchChambers,
  fetchUserActivity,
  fetchUsers,
  reactivateUser,
  resetUserPassword,
  updateUser,
  type Chamber,
  type Role,
  type UserActivity,
  type UserRow,
} from './api'
import {
  CopyButton,
  ErrorState,
  PasswordField,
  ForbiddenNotice,
  PageHeader,
  Pill,
  Pager,
  Skeleton,
  formatDateTime,
  useAsync,
} from './ui'

type Mode = 'matrix' | 'detail' | 'create' | 'edit'
type Row = { row: UserRow; activity: UserActivity | null }

/**
 * آخر نشاط: when the account was last active, which the server writes on login
 * and on every token refresh. Falls back to the audit log's last sign-in for a
 * row the backfill could not reach, so an account that has signed in never
 * reads "لم يدخل بعد".
 */
function seenAt(activity: UserActivity | null | undefined): string | null {
  return activity?.lastSeenAt ?? activity?.lastLoginAt ?? null
}

/**
 * A lock that has not expired yet, as the time it ends. The column is on the row
 * because the admin looking at a person's account is exactly who needs to know
 * the account is shut, and until when, without opening the audit log.
 */
function lockedUntilLabel(iso: string | null): string | null {
  if (iso === null || iso === '') return null
  const until = Date.parse(iso)
  if (Number.isNaN(until) || until <= Date.now()) return null
  return formatDateTime(iso)
}

const ROLES: Role[] = ['admin', 'storekeeper', 'viewer']
/** How many accounts one page of the list holds. */
const USERS_PAGE = 30

export function Users() {
  const { t } = useTranslation()
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [role, setRole] = useState<'' | Role>('')

  // One search per pause in typing, not one per keystroke.
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const [page, setPage] = useState(1)
  const [rows, setRows] = useState<Row[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadProblem, setLoadProblem] = useState<string | null>(null)
  const [forbidden, setForbidden] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setLoadProblem(null)
    try {
      const answer = await fetchUsers({
        role: role === '' ? undefined : role,
        search: search || undefined,
        limit: USERS_PAGE,
        page,
      })
      setTotal(answer.page.total)
      setRows(
        await Promise.all(
          answer.data.map(async (row) => {
            try {
              return { row, activity: await fetchUserActivity(row.id) }
            } catch {
              return { row, activity: null }
            }
          }),
        ),
      )
    } catch (failure) {
      if (failure instanceof Forbidden) setForbidden(true)
      else setLoadProblem(failure instanceof Error ? failure.message : String(failure))
      setRows([])
      setTotal(0)
    } finally {
      setLoading(false)
    }
  }, [role, search, page])

  useEffect(() => {
    void load()
  }, [load])

  // A new filter is a new list, so it starts at its first page.
  useEffect(() => {
    setPage(1)
  }, [role, search])

  const loadChambers = useCallback(() => fetchChambers(), [])
  const chambers = useAsync(loadChambers)
  const pageCount = Math.max(1, Math.ceil(total / USERS_PAGE))

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>('matrix')
  // The user form is unsaved work while it is open.
  useUnsavedGuard(mode !== 'matrix')
  const [temporary, setTemporary] = useState<{ username: string; password: string } | null>(null)
  const [resetFor, setResetFor] = useState<{ id: string; username: string } | null>(null)
  const [resetTyped, setResetTyped] = useState('')
  const [resetMode, setResetMode] = useState<'generate' | 'typed'>('generate')
  const [confirmOff, setConfirmOff] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const selected = useMemo(() => rows.find((entry) => entry.row.id === selectedId) ?? null, [rows, selectedId])

  function pick(id: string) {
    setSelectedId(id)
    setMode('detail')
    setTemporary(null)
    setProblem(null)
  }

  /**
   * A reset is never one click. It ends every session that account has open, so
   * the screen asks first, and lets the admin either generate the password or type
   * the one he will hand over himself. Both go to the same endpoint: the server
   * applies the same rules, forces a change on first sign-in, revokes the sessions
   * and writes the audit row either way.
   */
  function openReset(target: { id: string; username: string }) {
    setResetFor({ id: target.id, username: target.username })
    setResetMode('generate')
    setResetTyped('')
  }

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

  if (forbidden) return <ForbiddenNotice />

  return (
    <div className="page">
      <PageHeader
        title={t('users.title')}
        sub={rows.length === 0 ? t('users.subZero') : t('users.sub', { count: rows.length })}
      >
        <input
          className="tap-input"
          style={{ fontSize: 14, width: 220, minHeight: 34 }}
          placeholder={t('users.search')}
          aria-label={t('users.search')}
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
        />
        <select
          className="tap-input"
          style={{ fontSize: 14, minHeight: 34, width: 'auto' }}
          value={role}
          onChange={(event) => setRole(event.target.value as '' | Role)}
          aria-label={t('users.col.role')}
        >
          <option value="">{t('users.filterAll')}</option>
          {ROLES.map((name) => (
            <option key={name} value={name}>
              {t(`shell.role.${name}`)}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setMode('create')
            setSelectedId(null)
            setTemporary(null)
            setProblem(null)
          }}
        >
          {t('users.add')}
        </button>
      </PageHeader>

      {problem && <ErrorState title={t('users.error')} body={problem} />}

      <div className="split split-wide">
        <section className="panel">
          {loading && (
            <div className="panel-body">
              <Skeleton rows={3} />
            </div>
          )}
          {loadProblem !== null && (
            <div className="panel-body">
              <ErrorState title={t('users.error')} body={loadProblem} onRetry={() => void load()} />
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
            <div className="desk-only table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t('users.col.user')}</th>
                  <th>{t('users.col.role')}</th>
                  <th>{t('users.col.chambers')}</th>
                  <th>{t('users.col.status')}</th>
                  <th>{t('users.col.activity')}</th>
                  <th>{t('users.col.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ row, activity }) => (
                  <tr
                    key={row.id}
                    aria-selected={row.id === selectedId}
                    onClick={() => pick(row.id)}
                    style={row.isActive ? undefined : { opacity: 0.62 }}
                  >
                    <td>
                      <div style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{row.fullName}</div>
                      <div className="inline-note" dir="ltr">
                        {row.username}
                      </div>
                    </td>
                    <td>
                      <span className={`pill-role role-${row.role}`}>{t(`shell.role.${row.role}`)}</span>
                    </td>
                    <td>
                      {row.warehouses.length === 0 ? (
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
                      )}
                    </td>
                    <td>
                      <Pill tone={row.isActive ? 'ok' : 'bad'}>
                        {row.isActive ? t('users.active') : t('users.inactive')}
                      </Pill>
                      {lockedUntilLabel(row.lockedUntil) !== null && (
                        <Pill tone="bad">{t('users.lockedUntil', { time: lockedUntilLabel(row.lockedUntil) })}</Pill>
                      )}
                    </td>
                    <td>
                      {seenAt(activity) ? (
                        <span className="num" dir="ltr" style={{ display: 'inline-block', fontSize: 12 }}>
                          {formatDateTime(seenAt(activity)!)}
                        </span>
                      ) : (
                        <span className="inline-note">{t('users.never')}</span>
                      )}
                    </td>
                    <td>
                      <div className="row-actions" style={{ marginTop: 0 }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={(event) => {
                            event.stopPropagation()
                            pick(row.id)
                          }}
                        >
                          {t('users.edit')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={(event) => {
                            event.stopPropagation()
                            pick(row.id)
                            openReset(row)
                          }}
                        >
                          {t('users.reset')}
                        </button>
                        {row.isActive ? (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={(event) => {
                              event.stopPropagation()
                              pick(row.id)
                              setConfirmOff(true)
                            }}
                          >
                            {t('users.deactivate')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={(event) => {
                              event.stopPropagation()
                              pick(row.id)
                              void run(async () => {
                                await reactivateUser(row.id)
                                void load()
                              })
                            }}
                          >
                            {t('users.reactivate')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
          {rows.length > 0 && (
            <ul className="list-plain users-phone">
              {rows.map(({ row, activity }) => (
                <li key={row.id} aria-selected={row.id === selectedId}>
                  <div className="ci-main">
                    <span>{row.fullName}</span>
                    <Pill tone={row.isActive ? 'ok' : 'bad'}>
                      {row.isActive ? t('users.active') : t('users.inactive')}
                    </Pill>
                    {lockedUntilLabel(row.lockedUntil) !== null && (
                      <Pill tone="bad">{t('users.lockedUntil', { time: lockedUntilLabel(row.lockedUntil) })}</Pill>
                    )}
                  </div>
                  <div className="ci-sub">
                    <span dir="ltr">{row.username}</span>
                    <span className={`pill-role role-${row.role}`}>{t(`shell.role.${row.role}`)}</span>
                  </div>
                  <dl>
                    <dt>{t('users.col.chambers')}</dt>
                    <dd>
                      {row.warehouses.length === 0
                        ? row.role === 'storekeeper'
                          ? t('users.noChambers')
                          : t('users.allChambers')
                        : row.warehouses.map((chamber) => chamber.code).join(' · ')}
                    </dd>
                    <dt>{t('users.col.activity')}</dt>
                    <dd>
                      {seenAt(activity) ? (
                        <span className="num" dir="ltr">
                          {formatDateTime(seenAt(activity)!)}
                        </span>
                      ) : (
                        <span className="inline-note">{t('users.never')}</span>
                      )}
                    </dd>
                  </dl>
                  <div className="row-actions">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => pick(row.id)}>
                      {t('users.edit')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        pick(row.id)
                        openReset(row)
                      }}
                    >
                      {t('users.reset')}
                    </button>
                    {row.isActive ? (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => {
                          pick(row.id)
                          setConfirmOff(true)
                        }}
                      >
                        {t('users.deactivate')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          pick(row.id)
                          void run(async () => {
                            await reactivateUser(row.id)
                            void load()
                          })
                        }}
                      >
                        {t('users.reactivate')}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {loadProblem === null && total > 0 && (
            <Pager
              state={t('users.pagerState', { page, pages: pageCount, total })}
              page={page}
              pageCount={pageCount}
              onPrev={() => {
                setPage((value) => Math.max(1, value - 1))
                window.scrollTo({ top: 0 })
              }}
              onNext={() => {
                setPage((value) => Math.min(pageCount, value + 1))
                window.scrollTo({ top: 0 })
              }}
            />
          )}
        </section>

        <aside className="panel">
          {mode === 'matrix' && <RoleMatrix />}

          {mode === 'detail' && selected && (
            <>
              <div className="panel-head">
                <span className="panel-title">{selected.row.fullName}</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ marginInlineStart: 'auto' }}
                  onClick={() => setMode('edit')}
                >
                  {t('users.edit')}
                </button>
              </div>
              <div className="panel-body sheet-body" key={selected.row.id}>
                <dl className="kv">
                  <dt>{t('users.col.role')}</dt>
                  <dd>{t(`shell.role.${selected.row.role}`)}</dd>
                  <dt>{t('users.col.chambers')}</dt>
                  <dd>
                    {selected.row.warehouses.length === 0
                      ? selected.row.role === 'storekeeper'
                        ? t('users.noChambers')
                        : t('users.allChambers')
                      : selected.row.warehouses.map((chamber) => chamber.code).join(' · ')}
                  </dd>
                  <dt>{t('users.activity.lastLogin')}</dt>
                  <dd dir="ltr">{seenAt(selected.activity) ? formatDateTime(seenAt(selected.activity)!) : t('users.never')}</dd>
                  <dt>{t('users.activity.movements')}</dt>
                  <dd>{selected.activity?.movements ?? '—'}</dd>
                  <dt>{t('users.activity.approvals')}</dt>
                  <dd>{selected.activity?.approvals ?? '—'}</dd>
                </dl>
                <p className="inline-note">{t('users.matrix.note')}</p>
                <div className="row-actions">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => openReset(selected.row)}
                  >
                    {t('users.reset')}
                  </button>
                  {selected.row.isActive ? (
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirmOff(true)}>
                      {t('users.deactivate')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() =>
                        void run(async () => {
                          await reactivateUser(selected.row.id)
                          void load()
                        })
                      }
                    >
                      {t('users.reactivate')}
                    </button>
                  )}
                </div>
              </div>
            </>
          )}

          {(mode === 'create' || (mode === 'edit' && selected)) && (
            <UserForm
              key={mode === 'edit' ? selected?.row.id : 'new'}
              user={mode === 'edit' ? selected?.row ?? null : null}
              chambers={chambers.data ?? []}
              busy={busy}
              onCancel={() => setMode(selected ? 'detail' : 'matrix')}
              onSubmit={(input) =>
                void run(async () => {
                  if (mode === 'edit' && selected) {
                    await updateUser(selected.row.id, {
                      fullName: input.fullName,
                      role: input.role,
                      warehouseIds: input.warehouseIds,
                    })
                    setMode('detail')
                  } else {
                    const result = await createUser(input)
                    if (result.temporaryPassword) {
                      setTemporary({ username: result.user.username, password: result.temporaryPassword })
                    }
                    setSelectedId(result.user.id)
                    setMode('detail')
                  }
                  void load()
                })
              }
            />
          )}

          {temporary && (
            <div className="panel-body" style={{ borderBlockStart: '1px solid var(--line)' }}>
              <div className="notice" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                <strong>{t('users.temp.title')}</strong>
                <span>{t('users.temp.body')}</span>
                <code
                  dir="ltr"
                  style={{
                    fontSize: 16,
                    fontFamily: 'ui-monospace, monospace',
                    background: 'var(--surface)',
                    padding: '6px 10px',
                    borderRadius: 6,
                    border: '1px solid var(--line)',
                  }}
                >
                  {temporary.password}
                </code>
                <div style={{ display: 'flex', gap: 8 }}>
                  <CopyButton value={temporary.password} />
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTemporary(null)}>
                    {t('users.temp.dismiss')}
                  </button>
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>

      {resetFor && (
        <div className="dialog" role="dialog" aria-modal="true">
          <div className="panel" style={{ maxWidth: 460, margin: '0 auto', width: '100%' }}>
            <div className="panel-head">
              <span className="panel-title">{t('users.resetDialog.title', { username: resetFor.username })}</span>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <p className="muted" style={{ margin: 0 }}>
                {t('users.resetDialog.body')}
              </p>
              <div className="field">
                <span>{t('users.resetDialog.how')}</span>
                <div className="row-actions">
                  <button
                    type="button"
                    className={resetMode === 'generate' ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm'}
                    aria-pressed={resetMode === 'generate'}
                    onClick={() => setResetMode('generate')}
                  >
                    {t('users.resetDialog.generate')}
                  </button>
                  <button
                    type="button"
                    className={resetMode === 'typed' ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm'}
                    aria-pressed={resetMode === 'typed'}
                    onClick={() => setResetMode('typed')}
                  >
                    {t('users.resetDialog.typed')}
                  </button>
                </div>
              </div>
              {resetMode === 'typed' && (
                <PasswordField
                  id="reset-password"
                  label={t('users.resetDialog.password')}
                  value={resetTyped}
                  onChange={setResetTyped}
                  autoComplete="new-password"
                  note={t('users.resetDialog.hint')}
                />
              )}
              <div className="dialog-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setResetFor(null)
                    setResetTyped('')
                  }}
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy || (resetMode === 'typed' && resetTyped.trim().length === 0)}
                  onClick={() =>
                    void run(async () => {
                      const target = resetFor
                      const typed = resetMode === 'typed' ? resetTyped : undefined
                      const result = await resetUserPassword(target.id, typed)
                      setTemporary({ username: target.username, password: result.temporaryPassword })
                      setResetFor(null)
                      setResetTyped('')
                    })
                  }
                >
                  {t('users.resetDialog.confirm')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {confirmOff && selected && (
        <div className="dialog" role="dialog" aria-modal="true">
          <div className="panel" style={{ maxWidth: 420, margin: '0 auto', width: '100%' }}>
            <div className="panel-head">
              <span className="panel-title">{t('users.off.title')}</span>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <p className="muted" style={{ margin: 0 }}>
                {t('users.off.body')}
              </p>
              <label className="field">
                <span>{t('users.off.reason')}</span>
                <input value={reason} onChange={(event) => setReason(event.target.value)} />
              </label>
              <div className="dialog-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setConfirmOff(false)
                    setReason('')
                  }}
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={busy || reason.trim().length < 3}
                  onClick={() =>
                    void run(async () => {
                      await deactivateUser(selected.row.id, reason.trim())
                      setConfirmOff(false)
                      setReason('')
                      void load()
                    })
                  }
                >
                  {t('users.off.confirm')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function RoleMatrix() {
  const { t } = useTranslation()
  return (
    <>
      <div className="panel-head">
        <span className="panel-title">{t('users.matrix.title')}</span>
      </div>
      <div className="panel-body">
        <p className="inline-note" style={{ marginBlockEnd: 12 }}>
          {t('users.matrix.intro')}
        </p>
        <div className="matrix">
          {ROLES.map((name) => (
            <div key={name} className="matrix-role">
              <h3>
                {t(`shell.role.${name}`)}
                <span className={`pill-role role-${name}`}>
                  <span className="code" dir="ltr">
                    {name}
                  </span>
                </span>
              </h3>
              <p>{t(`users.matrix.${name}`)}</p>
            </div>
          ))}
        </div>
        <div className="notice" style={{ marginBlockStart: 12 }}>
          {t('users.matrix.note')}
        </div>
      </div>
    </>
  )
}

function UserForm({
  user,
  chambers,
  busy,
  onSubmit,
  onCancel,
}: {
  user: UserRow | null
  chambers: Chamber[]
  busy: boolean
  onSubmit: (input: { fullName: string; username: string; role: Role; warehouseIds: string[] }) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [fullName, setFullName] = useState(user?.fullName ?? '')
  const [username, setUsername] = useState(user?.username ?? '')
  const [role, setRole] = useState<Role>(user?.role ?? 'storekeeper')
  const [warehouseIds, setWarehouseIds] = useState<string[]>(user?.warehouses.map((chamber) => chamber.id) ?? [])

  const valid = fullName.trim().length > 0 && (user !== null || username.trim().length >= 3)

  return (
    <>
      <div className="panel-head">
        <span className="panel-title">{user ? t('users.form.editTitle') : t('users.form.addTitle')}</span>
      </div>
      <form
        className="panel-body"
        style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        onSubmit={(event) => {
          event.preventDefault()
          if (!valid) return
          onSubmit({ fullName: fullName.trim(), username: username.trim().toLowerCase(), role, warehouseIds })
        }}
      >
        <label className="field">
          <span>{t('users.form.fullName')}</span>
          <input value={fullName} onChange={(event) => setFullName(event.target.value)} required />
        </label>
        <label className="field">
          <span>{t('users.form.username')}</span>
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            dir="ltr"
            disabled={user !== null}
            required
          />
          <span className="inline-note">{t('users.form.usernameHint')}</span>
        </label>
        <label className="field">
          <span>{t('users.form.role')}</span>
          <select value={role} onChange={(event) => setRole(event.target.value as Role)}>
            {ROLES.map((name) => (
              <option key={name} value={name}>
                {t(`shell.role.${name}`)}
              </option>
            ))}
          </select>
        </label>

        {role === 'storekeeper' && (
          <div className="field">
            <span>{t('users.form.chambers')}</span>
            <div className="chips-inline" style={{ gap: 8, flexWrap: 'wrap' }}>
              {chambers.map((chamber) => {
                const checked = warehouseIds.includes(chamber.id)
                return (
                  <label
                    key={chamber.id}
                    className="chip"
                    style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer', padding: '4px 8px' }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setWarehouseIds((current) =>
                          checked ? current.filter((id) => id !== chamber.id) : [...current, chamber.id],
                        )
                      }
                    />
                    <span dir="ltr">{chamber.code}</span>
                  </label>
                )
              })}
            </div>
            <span className="inline-note">{t('users.form.chambersHint')}</span>
          </div>
        )}

        <div className="dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            {t('common.cancel')}
          </button>
          <button type="submit" className={busy ? 'btn btn-primary is-busy' : 'btn btn-primary'} disabled={busy || !valid}>
            {user ? t('users.form.save') : t('users.form.create')}
          </button>
        </div>
      </form>
    </>
  )
}
