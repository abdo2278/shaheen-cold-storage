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
 * The screen is the list panel, the matrix, the account panel and the form; the
 * state behind them is this component's own.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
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
  type Role,
  type UserActivity,
  type UserRow,
} from '../api'
import { Button, CopyButton, ErrorState, ForbiddenNotice, PageHeader, PasswordField, formatDateTime, useToast } from '../ui'
import { errorTextFor } from '../error-messages'
import { useQuery, afterWrite } from '../query'
import { LOOKUP, keysFor } from '../query-keys'
import { clearDraft } from '../use-draft'
import { useUnsavedGuard } from '../history-guards'
import { RoleMatrix } from './RoleMatrix'
import { UserForm } from './UserForm'
import { UsersListPanel } from './UsersListPanel'
import { ROLES, USERS_PAGE, seenAt, type Mode, type Row } from './helpers'
import { useListAddress, useOpeningListState } from '../use-list-address'
import type { ListSpec } from '../list-state'

/** What the accounts list keeps in the address: the search and the role. */
const USER_SPEC: ListSpec = { filters: ['q', 'role'], sortable: [] }

export function Users() {
  const { t } = useTranslation()
  const { show } = useToast()
  const opened = useOpeningListState('users', USER_SPEC)
  const [searchInput, setSearchInput] = useState(() => opened.filters.q ?? '')
  const [search, setSearch] = useState(() => opened.filters.q ?? '')
  const [role, setRole] = useState<'' | Role>(() => (opened.filters.role ?? '') as '' | Role)

  // One search per pause in typing, not one per keystroke.
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const [page, setPage] = useState(() => opened.page)
  useListAddress('users', USER_SPEC, {
    filters: {
      ...(search === '' ? {} : { q: search }),
      ...(role === '' ? {} : { role }),
    },
    sort: null,
    page,
  })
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
      else setLoadProblem(errorTextFor(failure))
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
  const chambers = useQuery(LOOKUP.chambers, loadChambers)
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
      setProblem(errorTextFor(error))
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
          className="tap-input users-search"
          placeholder={t('users.search')}
          aria-label={t('users.search')}
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
        />
        <select
          className="tap-input users-role-filter"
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
        <Button variant="primary" type="button"
          onClick={() => {
            setMode('create')
            setSelectedId(null)
            setTemporary(null)
            setProblem(null)
          }}>
          {t('users.add')}
        </Button>
      </PageHeader>

      {problem && <ErrorState title={t('users.error')} body={problem} />}

      <div className="split split-wide">        <UsersListPanel
          rows={rows}
          total={total}
          loading={loading}
          loadProblem={loadProblem}
          selectedId={selectedId}
          page={page}
          pageCount={pageCount}
          onPage={(next) => setPage(next)}
          onReload={() => void load()}
          onPick={pick}
          onReset={openReset}
          onDeactivate={() => setConfirmOff(true)}
          onReactivate={(id) =>
            void run(async () => {
              await reactivateUser(id)
              void load()
            })
          }
        />

        <aside className="panel">
          {mode === 'matrix' && <RoleMatrix />}

          {mode === 'detail' && selected && (
            <>
              <div className="panel-head">
                <span className="panel-title">{selected.row.fullName}</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm push-end"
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
                  <Button variant="ghost" size="sm" type="button"
                    onClick={() => openReset(selected.row)}>
                    {t('users.reset')}
                  </Button>
                  {selected.row.isActive ? (
                    <Button variant="danger" size="sm" type="button" onClick={() => setConfirmOff(true)}>
                      {t('users.deactivate')}
                    </Button>
                  ) : (
                    <Button variant="primary" size="sm" type="button"
                      onClick={() =>
                        void run(async () => {
                          await reactivateUser(selected.row.id)
                          void load()
                        })
                      }>
                      {t('users.reactivate')}
                    </Button>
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
                    show(t('users.saved', { name: input.fullName }))
                    afterWrite('user.update', keysFor('user.update'))
                    setMode('detail')
                  } else {
                    clearDraft('users.new')
                    const result = await createUser(input)
                    show(t('users.created', { name: result.user.fullName }))
                    afterWrite('user.create', keysFor('user.create'))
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
            <div className="panel-body panel-body-divided">
              <div className="notice notice-stack">
                <strong>{t('users.temp.title')}</strong>
                <span>{t('users.temp.body')}</span>
                <code className="temp-password" dir="ltr">
                  {temporary.password}
                </code>
                <div className="row">
                  <CopyButton value={temporary.password} />
                  <Button variant="ghost" size="sm" type="button" onClick={() => setTemporary(null)}>
                    {t('users.temp.dismiss')}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>

      {resetFor && (
        <div className="dialog" role="dialog" aria-modal="true">
          <div className="panel panel-confirm">
            <div className="panel-head">
              <span className="panel-title">{t('users.resetDialog.title', { username: resetFor.username })}</span>
            </div>
            <div className="panel-body stack-12">
              <p className="muted flush">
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
                <Button variant="ghost" type="button"
                  onClick={() => {
                    setResetFor(null)
                    setResetTyped('')
                  }}>
                  {t('common.cancel')}
                </Button>
                <Button variant="primary" type="button"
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
                  }>
                  {t('users.resetDialog.confirm')}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {confirmOff && selected && (
        <div className="dialog" role="dialog" aria-modal="true">
          <div className="panel panel-narrow">
            <div className="panel-head">
              <span className="panel-title">{t('users.off.title')}</span>
            </div>
            <div className="panel-body stack-12">
              <p className="muted flush">
                {t('users.off.body')}
              </p>
              <label className="field">
                <span>{t('users.off.reason')}</span>
                <input value={reason} onChange={(event) => setReason(event.target.value)} />
              </label>
              <div className="dialog-actions">
                <Button variant="ghost" type="button"
                  onClick={() => {
                    setConfirmOff(false)
                    setReason('')
                  }}>
                  {t('common.cancel')}
                </Button>
                <Button variant="danger" type="button"
                  disabled={busy || reason.trim().length < 3}
                  onClick={() =>
                    void run(async () => {
                      await deactivateUser(selected.row.id, reason.trim())
                      setConfirmOff(false)
                      setReason('')
                      void load()
                    })
                  }>
                  {t('users.off.confirm')}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
