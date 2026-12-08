/**
 * العنابر: every chamber, and what one chamber holds.
 *
 * The list is the list of chambers, not the list of chambers that happen to hold
 * stock: an empty chamber is a row with zeros and its detail says plainly that
 * there is nothing in it. That is the whole point of the screen, because the
 * stock table answers "what is where", and this one answers "what is in there".
 *
 * The drill-down is one chamber: its items with cartons, batch count and the
 * expiry band each quantity falls in, then the movements that touched it.
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  createChamber,
  fetchChamberContents,
  fetchChamberMovements,
  fetchChamberRows,
  updateChamber,
  type ChamberItem,
  type ChamberMovement,
  type ChamberRow,
} from './api'
import { EmptyState, ErrorState, ForbiddenNotice, PageHeader, Pill, Skeleton, formatDate, useAsync } from './ui'

type Row = ChamberRow & {
  totals?: { cartons: string; items: number; batches: number; bands: Record<string, string> }
}

/** Worst band that still carries cartons, so the row says what needs attention. */
const BAND_ORDER = ['expired', 'red', 'orange', 'yellow', 'ok'] as const

function worstBand(bands: Record<string, string> | undefined): string | null {
  if (!bands) return null
  for (const band of BAND_ORDER) {
    if (Number(bands[band] ?? 0) > 0) return band
  }
  return null
}

function bandTone(band: string | null): 'ok' | 'warn' | 'bad' | 'neutral' {
  if (band === 'expired' || band === 'red') return 'bad'
  if (band === 'orange' || band === 'yellow') return 'warn'
  if (band === 'ok') return 'ok'
  return 'neutral'
}

function cartons(value: string | number | undefined): string {
  const number = Number(value ?? 0)
  return Number.isFinite(number) ? String(Number(number.toFixed(3))) : '0'
}

type Mode = 'detail' | 'add' | 'rename' | 'stop'

export function Chambers({ canManage }: { canManage: boolean }) {
  const { t } = useTranslation()
  const list = useAsync(useCallback(() => fetchChamberRows() as Promise<Row[]>, []))
  const [openId, setOpenId] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>('detail')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const [draftCode, setDraftCode] = useState('')
  const [draftName, setDraftName] = useState('')

  const rows = list.data ?? []
  const open = rows.find((row) => row.id === openId) ?? null

  const detail = useAsync(
    useCallback(() => {
      if (openId === null) return Promise.resolve(null)
      return Promise.all([fetchChamberContents(openId), fetchChamberMovements(openId, 8)])
    }, [openId]),
  )

  useEffect(() => {
    setMode('detail')
    setProblem(null)
  }, [openId])

  function startAdd() {
    setOpenId(null)
    setMode('add')
    setDraftCode('')
    setDraftName('')
    setProblem(null)
  }

  function startRename(row: Row) {
    setMode('rename')
    setDraftName(row.nameAr)
    setProblem(null)
  }

  async function submitAdd() {
    setBusy(true)
    setProblem(null)
    try {
      await createChamber({ code: draftCode.trim().toUpperCase(), nameAr: draftName.trim(), sortOrder: rows.length + 1 })
      setMode('detail')
      list.reload()
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(false)
    }
  }

  async function submitRename() {
    if (open === null) return
    setBusy(true)
    setProblem(null)
    try {
      await updateChamber(open.id, { nameAr: draftName.trim() })
      setMode('detail')
      list.reload()
      detail.reload()
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(false)
    }
  }

  async function submitToggle() {
    if (open === null) return
    setBusy(true)
    setProblem(null)
    try {
      await updateChamber(open.id, { isActive: !open.isActive })
      setMode('detail')
      list.reload()
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(false)
    }
  }

  if (list.forbidden) return <ForbiddenNotice />

  const holding = rows.filter((row) => Number(row.totals?.cartons ?? 0) > 0).length

  return (
    <div className="page">
      <PageHeader
        title={t('chambers.title')}
        sub={t('chambers.sub', { count: rows.length, holding })}
      >
        {canManage && (
          <button type="button" className="btn btn-primary" onClick={startAdd}>
            {t('chambers.add')}
          </button>
        )}
      </PageHeader>

      {list.loading && <Skeleton rows={5} />}
      {list.error && <ErrorState title={t('chambers.error')} body={list.error} onRetry={list.reload} />}

      {!list.loading && rows.length > 0 && (
        <div className="split split-chambers">
          <section className="panel">
            <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t('chambers.col.code')}</th>
                  <th>{t('chambers.col.name')}</th>
                  <th className="num">{t('chambers.col.items')}</th>
                  <th className="num">{t('chambers.col.cartons')}</th>
                  <th className="num">{t('chambers.col.batches')}</th>
                  <th>{t('chambers.col.freshness')}</th>
                  <th>{t('chambers.col.state')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const band = worstBand(row.totals?.bands)
                  const empty = Number(row.totals?.cartons ?? 0) === 0
                  return (
                    <tr
                      key={row.id}
                      aria-selected={row.id === openId}
                      onClick={() => setOpenId(row.id)}
                    >
                      <td dir="ltr" style={{ fontWeight: 600 }}>
                        {row.code}
                      </td>
                      <td>{row.nameAr}</td>
                      <td className="num">{empty ? '—' : row.totals?.items}</td>
                      <td className="num">{empty ? '—' : cartons(row.totals?.cartons)}</td>
                      <td className="num">{empty ? '—' : row.totals?.batches}</td>
                      <td>
                        {empty ? (
                          <span className="inline-note">{t('chambers.empty.short')}</span>
                        ) : (
                          <Pill tone={bandTone(band)}>
                            {t(`bandValue.${band}`, { defaultValue: band ?? '' })}
                          </Pill>
                        )}
                      </td>
                      <td>
                        {row.isActive ? (
                          <Pill tone="ok">{t('chambers.state.active')}</Pill>
                        ) : (
                          <Pill tone="bad">{t('chambers.state.stopped')}</Pill>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            </div>
          </section>

          <aside className="panel split-aside">
            {mode === 'add' && (
              <div className="panel-body">
                <h3 className="panel-title">{t('chambers.add')}</h3>
                <label className="field">
                  <span>{t('chambers.form.code')}</span>
                  <input
                    dir="ltr"
                    value={draftCode}
                    onChange={(event) => setDraftCode(event.target.value)}
                    placeholder="CH-11"
                  />
                </label>
                <label className="field">
                  <span>{t('chambers.form.name')}</span>
                  <input value={draftName} onChange={(event) => setDraftName(event.target.value)} />
                </label>
                {problem && <p className="form-error">{problem}</p>}
                <div className="row-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy || draftCode.trim().length < 2 || draftName.trim().length === 0}
                    onClick={() => void submitAdd()}
                  >
                    {t('chambers.form.save')}
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={() => setMode('detail')}>
                    {t('common.cancel')}
                  </button>
                </div>
              </div>
            )}

            {mode !== 'add' && open === null && (
              <div className="panel-body">
                <EmptyState title={t('chambers.pick')} />
              </div>
            )}

            {mode !== 'add' && open !== null && (
              <>
                <div className="panel-head">
                  <span className="panel-title" dir="ltr">
                    {open.code}
                  </span>
                  <span className="inline-note">{open.nameAr}</span>
                </div>
                <div className="panel-body">
                  {mode === 'rename' && (
                    <>
                      <label className="field">
                        <span>{t('chambers.form.name')}</span>
                        <input value={draftName} onChange={(event) => setDraftName(event.target.value)} />
                      </label>
                      {problem && <p className="form-error">{problem}</p>}
                      <div className="row-actions">
                        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void submitRename()}>
                          {t('chambers.form.save')}
                        </button>
                        <button type="button" className="btn btn-ghost" onClick={() => setMode('detail')}>
                          {t('common.cancel')}
                        </button>
                      </div>
                    </>
                  )}

                  {mode === 'stop' && (
                    <>
                      <p className="muted">
                        {open.isActive ? t('chambers.stop.body') : t('chambers.start.body')}
                      </p>
                      {problem && <p className="form-error">{problem}</p>}
                      <div className="row-actions">
                        <button
                          type="button"
                          className={`btn ${open.isActive ? 'btn-danger' : 'btn-primary'}`}
                          disabled={busy}
                          onClick={() => void submitToggle()}
                        >
                          {open.isActive ? t('chambers.stop.action') : t('chambers.start.action')}
                        </button>
                        <button type="button" className="btn btn-ghost" onClick={() => setMode('detail')}>
                          {t('common.cancel')}
                        </button>
                      </div>
                    </>
                  )}

                  {mode === 'detail' && (
                    <>
                      {detail.loading && <Skeleton rows={3} />}
                      {detail.error && (
                        <ErrorState title={t('chambers.error')} body={detail.error} onRetry={detail.reload} />
                      )}
                      {detail.data && (
                        <>
                          <div className="kv">
                            <div>
                              <dt>{t('chambers.col.cartons')}</dt>
                              <dd className="num">{cartons(detail.data[0]?.totals.cartons)}</dd>
                            </div>
                            <div>
                              <dt>{t('chambers.col.items')}</dt>
                              <dd className="num">{detail.data[0]?.totals.items ?? 0}</dd>
                            </div>
                            <div>
                              <dt>{t('chambers.col.batches')}</dt>
                              <dd className="num">{detail.data[0]?.totals.batches ?? 0}</dd>
                            </div>
                          </div>

                          {(detail.data[0]?.items.length ?? 0) === 0 ? (
                            <div className="notice" style={{ marginBlock: 12 }}>
                              {t('chambers.empty.body')}
                            </div>
                          ) : (
                            <>
                            <div className="desk-only table-scroll">
                            <table className="data-table" style={{ marginBlock: 12 }}>
                              <thead>
                                <tr>
                                  <th>{t('chambers.col.item')}</th>
                                  <th className="num">{t('chambers.col.cartons')}</th>
                                  <th className="num">{t('chambers.col.batches')}</th>
                                  <th>{t('chambers.col.freshness')}</th>
                                  <th>{t('chambers.col.nearest')}</th>
                                </tr>
                              </thead>
                              <tbody>
                                {detail.data[0]?.items.map((item: ChamberItem) => {
                                  const band = worstBand(item.bands)
                                  return (
                                    <tr key={item.itemId} style={{ cursor: 'default' }}>
                                      <td>
                                        <div>{item.itemNameAr}</div>
                                        <div className="inline-note" dir="ltr">
                                          {item.itemCode}
                                        </div>
                                      </td>
                                      <td className="num">{cartons(item.cartons)}</td>
                                      <td className="num">{item.batches}</td>
                                      <td>
                                        <Pill tone={bandTone(band)}>
                                          {t(`bandValue.${band}`, { defaultValue: band ?? '' })}
                                        </Pill>
                                      </td>
                                      <td className="num" dir="ltr">
                                        {item.nearestExpiry ? formatDate(item.nearestExpiry) : '—'}
                                      </td>
                                    </tr>
                                  )
                                })}
                              </tbody>
                            </table>
                            </div>
                            <ul className="list-plain chamber-items-phone" style={{ marginBlock: 12 }}>
                              {detail.data[0]?.items.map((item: ChamberItem) => {
                                const band = worstBand(item.bands)
                                return (
                                  <li key={item.itemId}>
                                    <div className="ci-main">
                                      <span>{item.itemNameAr}</span>
                                      <span className="num">{cartons(item.cartons)}</span>
                                    </div>
                                    <div className="ci-sub">
                                      <span dir="ltr" className="inline-note">
                                        {item.itemCode}
                                      </span>
                                      <span>
                                        {t('chambers.col.batches')} {item.batches}
                                      </span>
                                      <Pill tone={bandTone(band)}>
                                        {t(`bandValue.${band}`, { defaultValue: band ?? '' })}
                                      </Pill>
                                      <span dir="ltr">{item.nearestExpiry ? formatDate(item.nearestExpiry) : '—'}</span>
                                    </div>
                                  </li>
                                )
                              })}
                            </ul>
                            </>
                          )}

                          <h4 className="sub-title">{t('chambers.movements')}</h4>
                          {(detail.data[1]?.length ?? 0) === 0 ? (
                            <p className="muted">{t('chambers.movements.empty')}</p>
                          ) : (
                            <ul className="list-plain">
                              {detail.data[1]?.map((movement: ChamberMovement) => (
                                <li key={movement.id}>
                                  <span className="num" dir="ltr">
                                    {formatDate(movement.movementDate)}
                                  </span>
                                  <span>{movement.itemNameAr}</span>
                                  <span className="num" dir="ltr">
                                    {cartons(movement.qtyDelta)}
                                  </span>
                                  <span className="inline-note">
                                    {movement.permitNo
                                      ? t('chambers.permit', { no: movement.permitNo })
                                      : t('chambers.noPermit')}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}

                          {canManage && (
                            <div className="row-actions">
                              <button type="button" className="btn btn-ghost" onClick={() => startRename(open)}>
                                {t('chambers.rename')}
                              </button>
                              <button
                                type="button"
                                className={`btn ${open.isActive ? 'btn-ghost btn-danger-text' : 'btn-ghost'}`}
                                onClick={() => setMode('stop')}
                              >
                                {open.isActive ? t('chambers.stop.action') : t('chambers.start.action')}
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </>
                  )}
                </div>
              </>
            )}
          </aside>
        </div>
      )}
    </div>
  )
}
