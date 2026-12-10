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
  createBatch,
  createChamber,
  createItem,
  fetchCategories,
  fetchBatchesFor,
  fetchChamberContents,
  fetchChamberMovements,
  fetchChamberRows,
  fetchItemOptions,
  postAdjustment,
  reverseMovement,
  updateChamber,
  type BatchView,
  type ChamberItem,
  type ChamberMovement,
  type ChamberRow,
} from './api'
import { CategoryAdd } from './CategoryAdd'
import { DateField, EmptyState, ErrorState, ForbiddenNotice, PageHeader, Pill, Qty, Skeleton, formatDate, useAsync } from './ui'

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

/** Today in the local calendar, which is the date a paper record carries. */
function todayIso(): string {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

type Mode = 'detail' | 'add' | 'addItem' | 'rename' | 'stop' | 'adjust' | 'reverse'

export function Chambers({
  canManage,
  canAdjust = false,
  canReverse = false,
  onEditItem,
}: {
  canManage: boolean
  canAdjust?: boolean
  canReverse?: boolean
  /** Hand one item to the items screen, where its name, category and shelf life live. */
  onEditItem?: (itemId: string) => void
}) {
  const { t } = useTranslation()
  const list = useAsync(useCallback(() => fetchChamberRows() as Promise<Row[]>, []))
  const [openId, setOpenId] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>('detail')
  const [addCode, setAddCode] = useState('')
  const [addName, setAddName] = useState('')
  const [addCategory, setAddCategory] = useState('')
  const [addExisting, setAddExisting] = useState('')
  const [itemSearch, setItemSearch] = useState('')
  const [addMonths, setAddMonths] = useState('12')
  const [addProduction, setAddProduction] = useState(todayIso())
  const [addCartons, setAddCartons] = useState('')
  const [addProblem, setAddProblem] = useState<string | null>(null)
  const categories = useAsync(useCallback(() => fetchCategories(), []))
  const [adjustItem, setAdjustItem] = useState<ChamberItem | null>(null)
  const [adjustBatches, setAdjustBatches] = useState<BatchView[]>([])
  const [adjustBatchId, setAdjustBatchId] = useState('')
  const [adjustDelta, setAdjustDelta] = useState('')
  const [adjustReason, setAdjustReason] = useState('')
  const [reverseTarget, setReverseTarget] = useState<ChamberMovement | null>(null)
  const [reverseReason, setReverseReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const [draftCode, setDraftCode] = useState('')
  const [draftName, setDraftName] = useState('')

  const rows = list.data ?? []
  const open = rows.find((row) => row.id === openId) ?? null

  const itemOptions = useAsync(useCallback(() => fetchItemOptions(), []))
  /* The list he picks from: every item the warehouse already knows, narrowed by
     what he types, so adding a second batch to an existing item is one choice. */
  const itemChoices = (itemOptions.data ?? []).filter((option) => {
    const needle = itemSearch.trim().toLowerCase()
    if (needle === '') return true
    return option.nameAr.toLowerCase().includes(needle) || option.code.toLowerCase().includes(needle)
  })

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

  function openAddItem() {
    setAddCode('')
    setAddName('')
    setAddCategory('')
    setAddMonths('12')
    setAddProduction(todayIso())
    setAddCartons('')
    setAddExisting('')
    setItemSearch('')
    setAddProblem(null)
    setMode('addItem')
  }

  /**
   * A new item and its first cartons in one go: the item through POST /items,
   * then a batch here with an opening quantity, which is the one path that
   * writes a real inbound movement. Nothing is ever written straight into a
   * balance, so the ledger stays the only place stock comes from.
   */
  async function submitAddItem() {
    if (open === null) return
    // An existing item needs only its batch: the item record already carries the
    // shelf life the expiry is computed from.
    const existing = addExisting !== ''
    if (existing) {
      if (addCartons.trim() === '') {
        setAddProblem(t('chambers.addItem.existingMissing'))
        return
      }
    } else if (addCode.trim() === '' || addName.trim() === '' || addCategory === '' || addCartons.trim() === '') {
      setAddProblem(t('chambers.addItem.missing'))
      return
    }
    setBusy(true)
    setAddProblem(null)
    let createdCode = ''
    try {
      let itemId = addExisting
      if (!existing) {
        const created = await createItem({
          code: addCode.trim().toUpperCase(),
          nameAr: addName.trim(),
          categoryId: addCategory,
          shelfLifeMonths: Number(addMonths),
          effectiveFrom: addProduction,
        })
        createdCode = created.item.code
        itemId = created.item.id
      }
      await createBatch({
        warehouseId: open.id,
        itemId,
        productionDate: addProduction,
        openingQty: Number(addCartons),
      })
      setMode('detail')
      detail.reload()
      list.reload()
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      setAddProblem(
        createdCode === '' ? message : t('chambers.addItem.itemOnly', { code: createdCode, error: message }),
      )
    } finally {
      setBusy(false)
    }
  }

  async function startAdjust(item: ChamberItem) {
    setAdjustItem(item)
    setAdjustBatchId('')
    setAdjustDelta('')
    setAdjustReason('')
    setProblem(null)
    setMode('adjust')
    if (open === null) return
    try {
      setAdjustBatches(await fetchBatchesFor(item.itemId, open.id))
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
    }
  }

  async function submitAdjust() {
    if (adjustBatchId === '' || adjustDelta === '' || adjustReason.trim().length < 3) {
      setProblem(t('chambers.adjust.missing'))
      return
    }
    setBusy(true)
    setProblem(null)
    try {
      await postAdjustment({
        batchId: adjustBatchId,
        qtyDelta: Number(adjustDelta),
        reason: adjustReason.trim(),
        movementDate: todayIso(),
      })
      setMode('detail')
      detail.reload()
      list.reload()
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(false)
    }
  }

  async function submitReverse() {
    if (reverseTarget === null || reverseReason.trim().length < 3) {
      setProblem(t('chambers.adjust.missing'))
      return
    }
    setBusy(true)
    setProblem(null)
    try {
      await reverseMovement(reverseTarget.id, reverseReason.trim())
      setMode('detail')
      setReverseReason('')
      detail.reload()
      list.reload()
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(false)
    }
  }

  if (list.forbidden) return <ForbiddenNotice />

  const addForm = (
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
  )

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

      {!list.loading && !list.error && rows.length === 0 && (
        <div className="split split-chambers">
          <section className="panel">
            <div className="panel-body">
              <EmptyState title={t('chambers.none.title')} body={t('chambers.none.body')} />
            </div>
          </section>
          <aside className="panel split-aside">
            {mode === 'add' ? (
              addForm
            ) : (
              <div className="panel-body">
                <EmptyState title={t('chambers.pick')} />
              </div>
            )}
          </aside>
        </div>
      )}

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
                      <td className="num">{empty ? '—' : <Qty value={row.totals?.cartons ?? 0} />}</td>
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
            {mode === 'add' && addForm}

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

                  {mode === 'addItem' && (
                    <>
                      {/* An item the warehouse already holds needs only a new
                          batch: he picks it here, and the code, name and
                          category fields go away. */}
                      <label className="field">
                        <span>{t('chambers.addItem.searchItems')}</span>
                        <input
                          value={itemSearch}
                          onChange={(event) => setItemSearch(event.target.value)}
                          placeholder={t('chambers.addItem.searchItems')}
                        />
                      </label>
                      <label className="field">
                        <span>{t('chambers.addItem.pickItem')}</span>
                        <select value={addExisting} onChange={(event) => setAddExisting(event.target.value)}>
                          <option value="">{t('chambers.addItem.newItem')}</option>
                          {itemChoices.map((option) => (
                            <option key={option.id} value={option.id}>
                              {option.nameAr} — {option.code}
                            </option>
                          ))}
                        </select>
                      </label>

                      {addExisting === '' ? (
                        <>
                          <p className="muted">{t('chambers.addItem.note')}</p>
                          <label className="field">
                            <span>{t('items.form.code')}</span>
                            <input dir="ltr" value={addCode} onChange={(event) => setAddCode(event.target.value)} />
                          </label>
                          <label className="field">
                            <span>{t('items.form.nameAr')}</span>
                            <input value={addName} onChange={(event) => setAddName(event.target.value)} />
                          </label>
                          <label className="field">
                            <span>{t('items.form.category')}</span>
                            <select value={addCategory} onChange={(event) => setAddCategory(event.target.value)}>
                              <option value="">—</option>
                              {(categories.data ?? []).map((category) => (
                                <option key={category.id} value={category.id}>
                                  {category.nameAr}
                                </option>
                              ))}
                            </select>
                          </label>
                          {(categories.data ?? []).length === 0 && (
                            <p className="inline-note">{t('categoryAdd.none')}</p>
                          )}
                          <CategoryAdd
                            onCreated={async (name) => {
                              const fresh = await fetchCategories()
                              categories.reload()
                              const made = fresh.find((entry) => entry.nameAr === name)
                              if (made) setAddCategory(made.id)
                            }}
                          />
                        </>
                      ) : (
                        <p className="inline-note">{t('chambers.addItem.existingNote')}</p>
                      )}

                      <div className="field-row">
                        <label className="field">
                          <span>{t('chambers.addItem.production')}</span>
                          <DateField value={addProduction} onChange={setAddProduction} />
                        </label>
                        {addExisting === '' && (
                          <label className="field">
                            <span>{t('items.shelf.months')}</span>
                            <input
                              dir="ltr"
                              type="number"
                              min={1}
                              max={60}
                              value={addMonths}
                              onChange={(event) => setAddMonths(event.target.value)}
                            />
                          </label>
                        )}
                      </div>
                      <label className="field">
                        <span>{t('chambers.addItem.cartons')}</span>
                        <input
                          dir="ltr"
                          inputMode="decimal"
                          value={addCartons}
                          onChange={(event) => setAddCartons(event.target.value)}
                        />
                      </label>
                      {addProblem !== null && <p className="form-error">{addProblem}</p>}
                      <div className="row-actions">
                        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void submitAddItem()}>
                          {addExisting === ''
                            ? t('chambers.addItem.submit')
                            : t('chambers.addItem.submitBatch')}
                        </button>
                        <button type="button" className="btn btn-ghost" onClick={() => setMode('detail')}>
                          {t('common.cancel')}
                        </button>
                      </div>
                    </>
                  )}

                  {mode === 'adjust' && (
                    <>
                      <p className="muted">{t('chambers.adjust.help')}</p>
                      <p className="sub-title">{adjustItem?.itemNameAr}</p>
                      {adjustBatches.length === 0 ? (
                        <div className="notice">{t('chambers.adjust.noBatch')}</div>
                      ) : (
                        <label className="field">
                          <span>{t('chambers.adjust.batch')}</span>
                          <select value={adjustBatchId} onChange={(event) => setAdjustBatchId(event.target.value)}>
                            <option value="">—</option>
                            {adjustBatches.map((batch) => (
                              <option key={batch.batchId} value={batch.batchId}>
                                {formatDate(batch.productionDate)} · {formatDate(batch.expiryDate)} ·{' '}
                                <Qty value={batch.availableQty} />
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      <label className="field">
                        <span>{t('chambers.adjust.delta')}</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.001"
                          dir="ltr"
                          value={adjustDelta}
                          onChange={(event) => setAdjustDelta(event.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span>{t('chambers.adjust.reason')}</span>
                        <input value={adjustReason} onChange={(event) => setAdjustReason(event.target.value)} />
                      </label>
                      {problem && <p className="form-error">{problem}</p>}
                      <div className="row-actions">
                        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void submitAdjust()}>
                          {t('chambers.adjust.submit')}
                        </button>
                        <button type="button" className="btn btn-ghost" onClick={() => setMode('detail')}>
                          {t('common.cancel')}
                        </button>
                      </div>
                    </>
                  )}

                  {mode === 'reverse' && (
                    <>
                      <p className="muted">{t('chambers.reverseHelp')}</p>
                      {reverseTarget && (
                        <dl className="kv">
                          <div>
                            <dt>{t('chambers.col.nearest')}</dt>
                            <dd dir="ltr">{formatDate(reverseTarget.movementDate)}</dd>
                          </div>
                          <div>
                            <dt>{t('chambers.col.cartons')}</dt>
                            <dd className="num">{cartons(reverseTarget.qtyDelta)}</dd>
                          </div>
                          <div>
                            <dt>{t('chambers.col.item')}</dt>
                            <dd>{reverseTarget.itemNameAr}</dd>
                          </div>
                        </dl>
                      )}
                      <label className="field">
                        <span>{t('chambers.reverseReason')}</span>
                        <input value={reverseReason} onChange={(event) => setReverseReason(event.target.value)} />
                      </label>
                      {problem && <p className="form-error">{problem}</p>}
                      <div className="row-actions">
                        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void submitReverse()}>
                          {t('chambers.reverseSubmit')}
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

                          {canManage && (
                            <div className="row-actions" style={{ marginBlockStart: 12 }}>
                              <button type="button" className="btn btn-primary" onClick={openAddItem}>
                                {t('chambers.addItem.open')}
                              </button>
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
                                  {/* The actions come first so a narrow drawer shows them
                                      without a sideways scroll: he acts on the row he is
                                      looking at, not on one he has to go find. */}
                                  <th className="no-print">{t('chambers.col.actions')}</th>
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
                                      {/* The two actions get their own cell: inside the
                                          item cell they stacked under the name and ran
                                          into the cartons column. */}
                                      <td className="no-print">
                                        {canManage && (
                                          <div className="chamber-item-actions">
                                            <button
                                              type="button"
                                              className="btn btn-ghost btn-sm"
                                              onClick={() => void startAdjust(item)}
                                            >
                                              {t('chambers.adjust.action')}
                                            </button>
                                            {onEditItem !== undefined && (
                                              <button
                                                type="button"
                                                className="btn btn-ghost btn-sm"
                                                onClick={() => onEditItem(item.itemId)}
                                              >
                                                {t('chambers.itemEdit.action')}
                                              </button>
                                            )}
                                          </div>
                                        )}
                                      </td>
                                      <td style={{ minWidth: 160, whiteSpace: 'normal' }}>
                                        <div>{item.itemNameAr}</div>
                                        <div className="inline-note" dir="ltr">
                                          {item.itemCode}
                                        </div>
                                      </td>
                                      <td className="num">
                                        <Qty value={item.cartons} />
                                      </td>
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
                                      <span className="num">
                                        <Qty value={item.cartons} />
                                      </span>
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
                                    {canManage && (
                                      <div className="row-actions">
                                        <button
                                          type="button"
                                          className="btn btn-ghost btn-sm"
                                          onClick={() => void startAdjust(item)}
                                        >
                                          {t('chambers.adjust.action')}
                                        </button>
                                        {onEditItem !== undefined && (
                                          <button
                                            type="button"
                                            className="btn btn-ghost btn-sm"
                                            onClick={() => onEditItem(item.itemId)}
                                          >
                                            {t('chambers.itemEdit.action')}
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </li>
                                )
                              })}
                            </ul>
                            </>
                          )}

                          <h4 className="sub-title">{t('chambers.movements')}</h4>
                          {(detail.data[1]?.length ?? 0) === 0 ? (
                            <p className="muted">{t('chambers.movementsEmpty')}</p>
                          ) : (
                            <ul className="list-plain">
                              {detail.data[1]?.map((movement: ChamberMovement) => (
                                <li key={movement.id} className={canReverse ? 'list-with-action' : undefined}>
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
                                  {canReverse && (
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-sm"
                                      onClick={() => {
                                        setReverseTarget(movement)
                                        setReverseReason('')
                                        setProblem(null)
                                        setMode('reverse')
                                      }}
                                    >
                                      {t('chambers.reverseAction')}
                                    </button>
                                  )}
                                </li>
                              ))}
                            </ul>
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
