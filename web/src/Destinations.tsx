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

/** What the row's two name fields hold while it is being edited. */
type Draft = { nameAr: string; nameEn: string }

export function Destinations() {
  const { t, i18n } = useTranslation()
  const arabic = i18n.language === 'ar'

  // The admin's list, retired rows included: a retired customer is exactly the
  // one he may want to bring back.
  const load = useCallback(() => fetchDestinations(), [])
  const list = useAsync(load)

  const [newNameAr, setNewNameAr] = useState('')
  const [newNameEn, setNewNameEn] = useState('')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<{ id: string; draft: Draft } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const rows = list.data ?? []

  function nameOf(row: DestinationRecord): string {
    return arabic ? row.nameAr : (row.nameEn ?? row.nameAr)
  }

  async function add() {
    const nameAr = newNameAr.trim()
    if (nameAr === '' || adding) return
    setAdding(true)
    setProblem(null)
    setNotice(null)
    try {
      const nameEn = newNameEn.trim()
      await createDestination(nameEn === '' ? { nameAr } : { nameAr, nameEn })
      setNewNameAr('')
      setNewNameEn('')
      setNotice(t('destinations.added', { name: nameAr }))
      list.reload()
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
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
    setNotice(null)
    try {
      const nameEn = editing.draft.nameEn.trim()
      await updateDestination(id, { nameAr, nameEn: nameEn === '' ? null : nameEn })
      setEditing(null)
      setNotice(t('destinations.saved'))
      list.reload()
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(null)
    }
  }

  async function setActive(row: DestinationRecord, isActive: boolean) {
    setBusy(row.id)
    setProblem(null)
    setNotice(null)
    try {
      await updateDestination(row.id, { isActive })
      setNotice(isActive ? t('destinations.restored', { name: nameOf(row) }) : t('destinations.retired', { name: nameOf(row) }))
      list.reload()
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(null)
    }
  }

  if (list.forbidden) return <EmptyState title={t('admin.forbidden')} />

  return (
    <div className="page">
      <PageHeader title={t('destinations.title')} sub={t('destinations.sub', { count: rows.length })} />

      {notice !== null && <div className="notice notice-ok">{notice}</div>}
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
          <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('destinations.nameAr')}</th>
                <th>{t('destinations.nameEn')}</th>
                <th className="num">{t('destinations.used')}</th>
                <th>{t('destinations.state')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const draft = editing !== null && editing.id === row.id ? editing.draft : null
                return (
                  <tr key={row.id} style={{ cursor: 'default' }}>
                    <td>
                      {draft === null ? (
                        row.nameAr
                      ) : (
                        <input
                          value={draft.nameAr}
                          onChange={(event) =>
                            setEditing({ id: row.id, draft: { ...draft, nameAr: event.target.value } })
                          }
                        />
                      )}
                    </td>
                    <td dir="ltr">
                      {draft === null ? (
                        (row.nameEn ?? '—')
                      ) : (
                        <input
                          dir="ltr"
                          value={draft.nameEn}
                          onChange={(event) =>
                            setEditing({ id: row.id, draft: { ...draft, nameEn: event.target.value } })
                          }
                        />
                      )}
                    </td>
                    <td className="num" dir="ltr">
                      {row.movementCount}
                    </td>
                    <td>
                      {row.isActive ? (
                        <Pill tone="ok">{t('destinations.active')}</Pill>
                      ) : (
                        <Pill>{t('destinations.inactive')}</Pill>
                      )}
                    </td>
                    <td style={{ textAlign: 'end', whiteSpace: 'nowrap' }}>
                      {draft === null ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setEditing({ id: row.id, draft: { nameAr: row.nameAr, nameEn: row.nameEn ?? '' } })}
                          >
                            {t('destinations.rename')}
                          </button>{' '}
                          {row.isActive ? (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              disabled={busy === row.id}
                              onClick={() => void setActive(row, false)}
                            >
                              {t('destinations.retire')}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              disabled={busy === row.id}
                              onClick={() => void setActive(row, true)}
                            >
                              {t('destinations.restore')}
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className={busy === row.id ? 'btn btn-primary btn-sm is-busy' : 'btn btn-primary btn-sm'}
                            disabled={busy === row.id || draft.nameAr.trim() === ''}
                            onClick={() => void save(row.id)}
                          >
                            {t('destinations.save')}
                          </button>{' '}
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>
                            {t('common.cancel')}
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          </div>
        </section>
      )}

      <p className="inline-note">{t('destinations.retireHint')}</p>
    </div>
  )
}
