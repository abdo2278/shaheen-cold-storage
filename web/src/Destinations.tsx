/**
 * الوجهات: the list a dispatch picks from.
 *
 * A destination is a customer, a shop or a branch: the place the goods went. It
 * used to be free text on the paper and nothing at all in the ledger, so a report
 * could not say how much one customer took. Now it is a short list the admin
 * keeps here, the dispatch screen offers it, and the movement report groups by it.
 *
 * Nothing here deletes. A destination that is no longer used is retired: it
 * leaves the forms, and the movements that already name it keep pointing at it,
 * so a report over last year still says where the goods went.
 */
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  createDestination,
  fetchDestinations,
  updateDestination,
  type DestinationRecord,
} from './api'
import { EmptyState, ErrorState, PageHeader, Pill, Skeleton, useAsync } from './ui'
import { Button, DataTable, useToast } from './ui'
import { errorTextFor } from './error-messages'
import { invalidate, useQuery, afterWrite } from './query'
import { KEYS, keysFor } from './query-keys'

/** What the row's two name fields hold while it is being edited. */
type Draft = { nameAr: string; nameEn: string }

export function Destinations() {
  const { t, i18n } = useTranslation()
  const { show } = useToast()
  const arabic = i18n.language === 'ar'

  // The admin's list, retired rows included: a retired customer is exactly the
  // one he may want to bring back.
  const load = useCallback(() => fetchDestinations(), [])
  const list = useQuery(KEYS.destinations, load)

  const [newNameAr, setNewNameAr] = useState('')
  const [newNameEn, setNewNameEn] = useState('')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<{ id: string; draft: Draft } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  /** The row being renamed, and what has been typed into it. */
  const draftOf = (row: { id: string; nameAr: string; nameEn: string | null }) =>
    editing !== null && editing.id === row.id ? editing.draft : null
  const [problem, setProblem] = useState<string | null>(null)

  const rows = list.data ?? []

  function nameOf(row: DestinationRecord): string {
    return arabic ? row.nameAr : (row.nameEn ?? row.nameAr)
  }

  async function add() {
    const nameAr = newNameAr.trim()
    if (nameAr === '' || adding) return
    setAdding(true)
    setProblem(null)
    try {
      const nameEn = newNameEn.trim()
      await createDestination(nameEn === '' ? { nameAr } : { nameAr, nameEn })
      setNewNameAr('')
      setNewNameEn('')
      show(t('destinations.added', { name: nameAr }))
      afterWrite('destination.create', keysFor('destination.create'))
      list.reload()
    } catch (failure) {
      setProblem(errorTextFor(failure))
    } finally {
      setAdding(false)
    }
  }

  async function save(id: string) {
    if (editing === null) return
    const nameAr = editing.draft.nameAr.trim()
    if (nameAr === '') return
    setBusy(id)
    setProblem(null)
    try {
      const nameEn = editing.draft.nameEn.trim()
      await updateDestination(id, { nameAr, nameEn: nameEn === '' ? null : nameEn })
      setEditing(null)
      show(t('destinations.saved'))
      afterWrite('destination.update', keysFor('destination.update'))
      list.reload()
    } catch (failure) {
      setProblem(errorTextFor(failure))
    } finally {
      setBusy(null)
    }
  }

  async function setActive(row: DestinationRecord, isActive: boolean) {
    setBusy(row.id)
    setProblem(null)
    try {
      await updateDestination(row.id, { isActive })
      show(isActive ? t('destinations.restored', { name: nameOf(row) }) : t('destinations.retired', { name: nameOf(row) }))
      afterWrite('destination.update', keysFor('destination.update'))
      list.reload()
    } catch (failure) {
      setProblem(errorTextFor(failure))
    } finally {
      setBusy(null)
    }
  }

  if (list.forbidden) return <EmptyState title={t('admin.forbidden')} />

  return (
    <div className="page">
      <PageHeader title={t('destinations.title')} sub={t('destinations.sub', { count: rows.length })} />
      {problem !== null && <p className="form-error">{problem}</p>}

      <section className="panel">
        <div className="panel-head">
          <span className="panel-title">{t('destinations.addTitle')}</span>
          <span className="inline-note">{t('destinations.addHint')}</span>
        </div>
        <div className="panel-body">
          <div className="report-controls">
            <label className="field">
              <span className="label">{t('destinations.nameAr')}</span>
              <input
                value={newNameAr}
                onChange={(event) => setNewNameAr(event.target.value)}
                placeholder={t('destinations.nameArHint')}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    void add()
                  }
                }}
              />
            </label>
            <label className="field">
              <span className="label">{t('destinations.nameEn')}</span>
              <input
                dir="ltr"
                value={newNameEn}
                onChange={(event) => setNewNameEn(event.target.value)}
                placeholder={t('destinations.nameEnHint')}
              />
            </label>
            <button
              type="button"
              className={adding ? 'btn btn-primary is-busy' : 'btn btn-primary'}
              disabled={adding || newNameAr.trim() === ''}
              onClick={() => void add()}
            >
              {t('destinations.add')}
            </button>
          </div>
        </div>
      </section>

      {list.loading && <Skeleton rows={3} />}
      {list.error !== null && <ErrorState title={t('destinations.error')} body={list.error} onRetry={list.reload} />}

      {!list.loading && list.error === null && rows.length === 0 && (
        <EmptyState title={t('destinations.empty')} body={t('destinations.emptyHint')} />
      )}

      {rows.length > 0 && (
        <section className="panel">
          {/* The table is wider than a phone. It scrolls inside the panel rather
              than stretching the page, which used to push the whole screen to
              523px on a 360px phone. */}
          <DataTable
            caption={t('destinations.title')}
            rows={rows}
            rowKey={(row) => row.id}
            columns={[
              {
                key: 'nameAr',
                label: t('destinations.nameAr'),
                priority: 'primary',
                render: (row) => {
                  const draft = draftOf(row)
                  return draft === null ? (
                    row.nameAr
                  ) : (
                    <input
                      value={draft.nameAr}
                      aria-label={t('destinations.nameAr')}
                      onChange={(event) =>
                        setEditing({ id: row.id, draft: { ...draft, nameAr: event.target.value } })
                      }
                    />
                  )
                },
              },
              {
                key: 'nameEn',
                label: t('destinations.nameEn'),
                priority: 'secondary',
                render: (row) => {
                  const draft = draftOf(row)
                  return draft === null ? (
                    <span dir="ltr">{row.nameEn ?? '—'}</span>
                  ) : (
                    <input
                      dir="ltr"
                      aria-label={t('destinations.nameEn')}
                      value={draft.nameEn}
                      onChange={(event) =>
                        setEditing({ id: row.id, draft: { ...draft, nameEn: event.target.value } })
                      }
                    />
                  )
                },
              },
              {
                key: 'used',
                label: t('destinations.used'),
                priority: 'secondary',
                numeric: true,
                render: (row) => <span dir="ltr">{row.movementCount}</span>,
              },
              {
                key: 'state',
                label: t('destinations.state'),
                priority: 'secondary',
                render: (row) =>
                  row.isActive ? (
                    <Pill tone="ok">{t('destinations.active')}</Pill>
                  ) : (
                    <Pill>{t('destinations.inactive')}</Pill>
                  ),
              },
            ]}
            rowActions={(row) => {
              const draft = draftOf(row)
              if (draft !== null) {
                return (
                  <>
                    <Button
                      variant="primary"
                      size="sm"
                      loading={busy === row.id}
                      disabled={draft.nameAr.trim() === ''}
                      onClick={() => void save(row.id)}
                    >
                      {t('destinations.save')}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setEditing(null)}>
                      {t('common.cancel')}
                    </Button>
                  </>
                )
              }
              return (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setEditing({ id: row.id, draft: { nameAr: row.nameAr, nameEn: row.nameEn ?? '' } })
                    }
                  >
                    {t('destinations.rename')}
                  </Button>
                  {row.isActive ? (
                    <Button variant="ghost" size="sm" disabled={busy === row.id} onClick={() => void setActive(row, false)}>
                      {t('destinations.retire')}
                    </Button>
                  ) : (
                    <Button variant="ghost" size="sm" disabled={busy === row.id} onClick={() => void setActive(row, true)}>
                      {t('destinations.restore')}
                    </Button>
                  )}
                </>
              )
            }}
          />
        </section>
      )}

      <p className="inline-note">{t('destinations.retireHint')}</p>
    </div>
  )
}
